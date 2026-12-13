import type { InspectionLimits, PdfApiErrorPayload } from '../types/document';

export const MAX_PDF_UPLOAD_MB = 100;
export const MAX_PDF_UPLOAD_BYTES = MAX_PDF_UPLOAD_MB * 1024 * 1024;
export const DEFAULT_MAX_PDF_PAGES = 500;

export function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validatePdfFileBeforeUpload(
  file: Pick<File, 'name' | 'size' | 'type'>,
  limits: InspectionLimits = {
    max_file_size_bytes: MAX_PDF_UPLOAD_BYTES,
    max_file_size_mb: MAX_PDF_UPLOAD_MB,
    max_pages: DEFAULT_MAX_PDF_PAGES,
  }
): { ok: true } | { ok: false; code: PdfApiErrorPayload['code']; message: string } {
  const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
  const isPdfMime =
    !file.type ||
    file.type === 'application/pdf' ||
    file.type === 'application/x-pdf' ||
    file.type === 'application/octet-stream';

  if (!isPdfExt && !isPdfMime) {
    return {
      ok: false,
      code: 'INVALID_FILE_TYPE',
      message: 'Only PDF (.pdf) documents are supported. Please choose a valid PDF file.',
    };
  }

  if (file.size === 0) {
    return {
      ok: false,
      code: 'EMPTY_FILE',
      message: 'The selected file is empty (0 bytes). Please choose a valid PDF document.',
    };
  }

  if (file.size > limits.max_file_size_bytes) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: `This file is ${formatMb(file.size)}, which exceeds the ${limits.max_file_size_mb} MB upload limit. Please compress or split your PDF and try again.`,
    };
  }

  return { ok: true };
}
