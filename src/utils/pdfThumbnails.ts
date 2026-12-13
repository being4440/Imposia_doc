import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const PT_TO_MM = 25.4 / 72;

export interface ParsedPdfMetadata {
  pageCount: number;
  firstPageWidthMm: number;
  firstPageHeightMm: number;
  thumbnails: string[];
}

export class LocalPdfValidationError extends Error {
  public readonly code:
    | 'INVALID_FILE_TYPE'
    | 'EMPTY_FILE'
    | 'FILE_TOO_LARGE'
    | 'PDF_ENCRYPTED'
    | 'PDF_CORRUPTED';

  constructor(
    code:
      | 'INVALID_FILE_TYPE'
      | 'EMPTY_FILE'
      | 'FILE_TOO_LARGE'
      | 'PDF_ENCRYPTED'
      | 'PDF_CORRUPTED',
    message: string
  ) {
    super(message);
    this.name = 'LocalPdfValidationError';
    this.code = code;
  }
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 1024);
  let header = '';
  for (let i = 0; i < limit; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header.includes('%PDF-');
}

/**
 * Inspects PDF metadata, validates it is an unencrypted normal PDF,
 * and skips eager thumbnail rendering so large uploads stay instant on mobile.
 */
export async function inspectPdfMetadataFast(
  pdfBytes: Uint8Array
): Promise<ParsedPdfMetadata> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new LocalPdfValidationError(
      'EMPTY_FILE',
      'The selected file is empty (0 bytes). Please choose a valid PDF.'
    );
  }

  if (!hasPdfHeader(pdfBytes)) {
    throw new LocalPdfValidationError(
      'INVALID_FILE_TYPE',
      'This file does not appear to be a valid PDF document.'
    );
  }

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (lower.includes('encrypted') || lower.includes('password')) {
      throw new LocalPdfValidationError(
        'PDF_ENCRYPTED',
        'Password-protected or encrypted PDFs are not supported. Please upload a normal, unencrypted PDF.'
      );
    }
    throw new LocalPdfValidationError(
      'PDF_CORRUPTED',
      'Could not open this file as a valid PDF. It may be corrupted or use an unsupported format.'
    );
  }

  if (doc.isEncrypted) {
    throw new LocalPdfValidationError(
      'PDF_ENCRYPTED',
      'Password-protected or encrypted PDFs are not supported. Please upload a normal, unencrypted PDF.'
    );
  }

  const pageCount = doc.getPageCount();
  if (pageCount < 1) {
    throw new LocalPdfValidationError(
      'PDF_CORRUPTED',
      'This PDF contains zero readable pages.'
    );
  }

  // Also validate readability with pdf.js without rendering thumbnails eagerly
  const dataCopy = new Uint8Array(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy, verbosity: 0 });
  try {
    const pdf = await loadingTask.promise;
    const firstPage = await pdf.getPage(1);
    const firstViewport = firstPage.getViewport({ scale: 1 });
    const firstPageWidthMm = Math.round(firstViewport.width * PT_TO_MM);
    const firstPageHeightMm = Math.round(firstViewport.height * PT_TO_MM);
    const verifiedCount = pdf.numPages;

    await pdf.cleanup();
    await loadingTask.destroy();

    return {
      pageCount: verifiedCount,
      firstPageWidthMm,
      firstPageHeightMm,
      thumbnails: [],
    };
  } catch (err: unknown) {
    await loadingTask.destroy().catch(() => undefined);
    const e = err as { name?: string };
    if (e?.name === 'PasswordException') {
      throw new LocalPdfValidationError(
        'PDF_ENCRYPTED',
        'Password-protected or encrypted PDFs are not supported. Please upload a normal, unencrypted PDF.'
      );
    }
    throw new LocalPdfValidationError(
      'PDF_CORRUPTED',
      'Could not open this file as a valid PDF. It may be corrupted or use an unsupported format.'
    );
  }
}

export async function inspectAndRenderThumbnails(
  pdfBytes: Uint8Array,
  maxThumbnails = 24
): Promise<ParsedPdfMetadata> {
  // Pass a copy because pdfjs transfers/detaches the underlying ArrayBuffer
  const dataCopy = new Uint8Array(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch (err: unknown) {
    await loadingTask.destroy().catch(() => undefined);
    const e = err as { name?: string };
    if (e?.name === 'PasswordException') {
      throw new LocalPdfValidationError(
        'PDF_ENCRYPTED',
        'Password-protected or encrypted PDFs are not supported. Please upload a normal, unencrypted PDF.'
      );
    }
    throw err;
  }

  const pageCount = pdf.numPages;
  const firstPage = await pdf.getPage(1);
  const firstViewport = firstPage.getViewport({ scale: 1 });
  const firstPageWidthMm = Math.round(firstViewport.width * PT_TO_MM);
  const firstPageHeightMm = Math.round(firstViewport.height * PT_TO_MM);

  const countToRender = Math.min(pageCount, maxThumbnails);
  const thumbnails: string[] = [];

  for (let i = 1; i <= countToRender; i++) {
    const page = i === 1 ? firstPage : await pdf.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const targetWidth = 220;
    const scale = targetWidth / baseVp.width;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      thumbnails.push(canvas.toDataURL('image/jpeg', 0.82));
    }
  }

  await pdf.cleanup();
  await loadingTask.destroy();

  return {
    pageCount,
    firstPageWidthMm,
    firstPageHeightMm,
    thumbnails,
  };
}
