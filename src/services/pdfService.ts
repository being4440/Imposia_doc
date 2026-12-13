import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  DocumentInspectionResponse,
  InspectionLimits,
  PdfApiErrorPayload,
} from '../types/document';
import {
  DEFAULT_MAX_PDF_PAGES,
  MAX_PDF_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_MB,
  formatMb,
  validatePdfFileBeforeUpload,
} from '../utils/uploadValidation';

export {
  DEFAULT_MAX_PDF_PAGES,
  MAX_PDF_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_MB,
  formatMb,
  validatePdfFileBeforeUpload,
};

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
    max_file_size_bytes: MAX_PDF_UPLOAD_BYTES,
    max_file_size_mb: MAX_PDF_UPLOAD_MB,
    max_pages: DEFAULT_MAX_PDF_PAGES,
  };
}

export function uploadAndInspectPdf(
  file: File,
  options?: {
    limits?: InspectionLimits;
    onProgress?: (percent: number) => void;
    onAnalyzing?: () => void;
  }
): Promise<DocumentInspectionResponse> {
  const precheck = validatePdfFileBeforeUpload(file, options?.limits);
  if (precheck.ok === false) {
    return Promise.reject(
      new PdfUploadServiceError(precheck.code, precheck.message, precheck.code === 'FILE_TOO_LARGE' ? 413 : 400)
    );
  }

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);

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
      const payload =
        errObj.detail && typeof errObj.detail === 'object' ? errObj.detail : errObj;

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
  bytes: Uint8Array
): Promise<PdfPreviewSession> {
  const dataCopy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });

  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch (err: unknown) {
    await loadingTask.destroy().catch(() => undefined);
    const e = err as { name?: string };
    if (e?.name === 'PasswordException') {
      throw new PdfUploadServiceError(
        'PDF_ENCRYPTED',
        'Password-protected or encrypted PDFs are not supported. Please upload a normal, unencrypted PDF.',
        422
      );
    }
    throw new PdfUploadServiceError(
      'PDF_CORRUPTED',
      'This PDF could not be opened. It may be damaged or use an unsupported format.',
      422
    );
  }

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
    if (cache.size >= 48) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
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
