import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  DocumentInspectionResponse,
  InspectionLimits,
  PdfApiErrorPayload,
} from '../types/document';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export class PdfUploadServiceError extends Error {
  public readonly code: PdfApiErrorPayload['code'];
  public readonly statusCode: number;

  constructor(
    code: PdfApiErrorPayload['code'],
    message: string,
    statusCode = 400
  ) {
    super(message);
    this.name = 'PdfUploadServiceError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export async function fetchInspectionLimits(): Promise<InspectionLimits> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) {
      throw new Error('Failed to fetch limits');
    }
    const data = (await res.json()) as { limits?: InspectionLimits };
    if (data.limits) return data.limits;
  } catch {
    // Fall back to defaults if server check fails
  }
  return {
    max_file_size_bytes: 50 * 1024 * 1024,
    max_file_size_mb: 50,
    max_pages: 500,
  };
}

export function uploadAndInspectPdf(
  file: File,
  options?: {
    password?: string;
    onProgress?: (percent: number) => void;
    onAnalyzing?: () => void;
  }
): Promise<DocumentInspectionResponse> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);
    if (options?.password) {
      formData.append('password', options.password);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/inspect', true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options?.onProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        options.onProgress(pct);
      }
    };

    xhr.upload.onloadend = () => {
      options?.onProgress?.(100);
      options?.onAnalyzing?.();
    };

    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(xhr.responseText);
      } catch {
        // Non-JSON response
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed) {
        resolve(parsed as DocumentInspectionResponse);
        return;
      }

      const errObj =
        (parsed as { detail?: PdfApiErrorPayload } & PdfApiErrorPayload) || {};
      const payload = errObj.detail && typeof errObj.detail === 'object'
        ? errObj.detail
        : errObj;

      reject(
        new PdfUploadServiceError(
          payload.code || 'INSPECTION_FAILED',
          payload.message || 'We could not inspect this PDF file.',
          xhr.status
        )
      );
    };

    xhr.onerror = () => {
      reject(
        new PdfUploadServiceError(
          'INSPECTION_FAILED',
          'Network connection error while uploading your PDF. Please try again.',
          0
        )
      );
    };

    xhr.send(formData);
  });
}

export interface PdfPreviewSession {
  pageCount: number;
  renderPageToDataUrl: (pageNumber: number, targetWidth?: number) => Promise<string>;
  destroy: () => Promise<void>;
}

export async function createPdfPreviewSession(
  bytes: Uint8Array,
  password?: string
): Promise<PdfPreviewSession> {
  const dataCopy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({
    data: dataCopy,
    password: password || undefined,
  });
  const pdf = await loadingTask.promise;
  const cache = new Map<string, string>();

  const renderPageToDataUrl = async (
    pageNumber: number,
    targetWidth = 360
  ): Promise<string> => {
    const key = `${pageNumber}-${targetWidth}`;
    const existing = cache.get(key);
    if (existing) return existing;

    const safePage = Math.max(1, Math.min(pdf.numPages, pageNumber));
    const page = await pdf.getPage(safePage);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = targetWidth / baseVp.width;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    const url = canvas.toDataURL('image/jpeg', 0.86);
    cache.set(key, url);
    return url;
  };

  const destroy = async () => {
    cache.clear();
    await pdf.cleanup();
    await loadingTask.destroy();
  };

  return {
    pageCount: pdf.numPages,
    renderPageToDataUrl,
    destroy,
  };
}
