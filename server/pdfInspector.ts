import { PDFDocument } from 'pdf-lib';
import type {
  DistinctPageSizeSummary,
  DocumentInspectionResponse,
  DominantOrientation,
  InspectedPageInfo,
  InspectionLimits,
  PageOrientation,
  PdfApiErrorPayload,
  PdfBoxInfo,
} from '../src/types/document';

export const PT_TO_MM = 25.4 / 72;

export const DEFAULT_MAX_FILE_SIZE_MB = 100;

export function getConfiguredLimits(): InspectionLimits {
  const maxMb = Math.max(
    1,
    Number(process.env.IMPOSIA_MAX_FILE_SIZE_MB) || DEFAULT_MAX_FILE_SIZE_MB
  );
  const maxPages = Math.max(1, Number(process.env.IMPOSIA_MAX_PAGES) || 500);
  return {
    max_file_size_bytes: maxMb * 1024 * 1024,
    max_file_size_mb: maxMb,
    max_pages: maxPages,
  };
}

export class PdfInspectionError extends Error {
  public readonly statusCode: number;
  public readonly code: PdfApiErrorPayload['code'];
  public readonly detail?: string;

  constructor(
    statusCode: number,
    code: PdfApiErrorPayload['code'],
    message: string,
    detail?: string
  ) {
    super(message);
    this.name = 'PdfInspectionError';
    this.statusCode = statusCode;
    this.code = code;
    this.detail = detail;
  }
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function makeBox(x: number, y: number, width: number, height: number): PdfBoxInfo {
  const safeW = Math.max(0, width);
  const safeH = Math.max(0, height);
  return {
    x0_pt: round2(x),
    y0_pt: round2(y),
    x1_pt: round2(x + safeW),
    y1_pt: round2(y + safeH),
    width_pt: round2(safeW),
    height_pt: round2(safeH),
    width_mm: round1(safeW * PT_TO_MM),
    height_mm: round1(safeH * PT_TO_MM),
  };
}

function classifyOrientation(widthPt: number, heightPt: number): PageOrientation {
  const diff = Math.abs(widthPt - heightPt);
  if (diff <= 1.5) return 'square';
  return widthPt > heightPt ? 'landscape' : 'portrait';
}

function normalizeRotation(deg: number): number {
  const mod = ((Math.round(deg) % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

function hasPdfHeaderSignature(bytes: Uint8Array): boolean {
  // PDF spec allows %PDF- within the first 1024 bytes
  const scanLimit = Math.min(bytes.length, 1024);
  const headerStr = Buffer.from(bytes.subarray(0, scanLimit)).toString('latin1');
  return headerStr.includes('%PDF-');
}

function buildSummaryResponse(
  fileName: string,
  fileSizeBytes: number,
  isEncrypted: boolean,
  pages: InspectedPageInfo[],
  limits: InspectionLimits
): DocumentInspectionResponse {
  let portraitCount = 0;
  let landscapeCount = 0;
  let squareCount = 0;
  let hasRotatedPages = false;

  const sizeMap = new Map<
    string,
    {
      width_mm: number;
      height_mm: number;
      orientation: PageOrientation;
      pages: number[];
    }
  >();

  for (const p of pages) {
    if (p.orientation === 'portrait') portraitCount++;
    else if (p.orientation === 'landscape') landscapeCount++;
    else squareCount++;

    if (p.rotation !== 0) {
      hasRotatedPages = true;
    }

    const key = `${Math.round(p.width_mm)} × ${Math.round(p.height_mm)} mm`;
    const existing = sizeMap.get(key);
    if (existing) {
      existing.pages.push(p.page_number);
    } else {
      sizeMap.set(key, {
        width_mm: round1(p.width_mm),
        height_mm: round1(p.height_mm),
        orientation: p.orientation,
        pages: [p.page_number],
      });
    }
  }

  const distinctSizes: DistinctPageSizeSummary[] = Array.from(sizeMap.entries())
    .map(([label, info]) => ({
      label_mm: label,
      width_mm: info.width_mm,
      height_mm: info.height_mm,
      orientation: info.orientation,
      page_count: info.pages.length,
      example_pages: info.pages.slice(0, 6),
    }))
    .sort((a, b) => b.page_count - a.page_count);

  const hasMixedDimensions = distinctSizes.length > 1;

  let dominantOrientation: DominantOrientation = 'portrait';
  const nonZeroTypes = [
    portraitCount > 0 ? 'portrait' : null,
    landscapeCount > 0 ? 'landscape' : null,
    squareCount > 0 ? 'square' : null,
  ].filter(Boolean);

  if (nonZeroTypes.length > 1) {
    dominantOrientation = 'mixed';
  } else if (landscapeCount > 0) {
    dominantOrientation = 'landscape';
  } else if (squareCount > 0) {
    dominantOrientation = 'square';
  }

  const first = pages[0];
  let mixedSizeWarning: string | null = null;
  if (hasMixedDimensions) {
    const summaryText = distinctSizes
      .slice(0, 3)
      .map((s) => `${s.label_mm} (${s.page_count} ${s.page_count === 1 ? 'page' : 'pages'})`)
      .join(', ');
    mixedSizeWarning = `This document mixes ${distinctSizes.length} different page sizes: ${summaryText}. Smaller or larger pages will be scaled to fit uniformly in the next phase.`;
  }

  const blankPages = pages.filter((p) => p.appears_blank).map((p) => p.page_number);
  const rotatedPagesDetail = pages
    .filter((p) => p.rotation !== 0)
    .map((p) => ({
      page_number: p.page_number,
      rotation: p.rotation,
      raw_orientation: p.raw_orientation ?? p.orientation,
      effective_orientation: p.orientation,
    }));

  return {
    file_name: fileName,
    file_size_bytes: fileSizeBytes,
    page_count: pages.length,
    is_encrypted: isEncrypted,
    has_mixed_dimensions: hasMixedDimensions,
    has_rotated_pages: hasRotatedPages,
    dominant_orientation: dominantOrientation,
    portrait_count: portraitCount,
    landscape_count: landscapeCount,
    square_count: squareCount,
    primary_width_pt: first.width_pt,
    primary_height_pt: first.height_pt,
    primary_width_mm: first.width_mm,
    primary_height_mm: first.height_mm,
    distinct_sizes: distinctSizes,
    mixed_size_warning: mixedSizeWarning,
    blank_pages: blankPages,
    rotated_pages_detail: rotatedPagesDetail,
    pages,
    limits,
  };
}

export async function inspectPdfBuffer(
  bytes: Uint8Array,
  fileName: string,
  options?: { limits?: InspectionLimits }
): Promise<DocumentInspectionResponse> {
  const limits = options?.limits ?? getConfiguredLimits();

  if (!bytes || bytes.byteLength === 0) {
    throw new PdfInspectionError(
      400,
      'EMPTY_FILE',
      'The uploaded file is empty. Please choose a valid PDF document.'
    );
  }

  if (bytes.byteLength > limits.max_file_size_bytes) {
    throw new PdfInspectionError(
      413,
      'FILE_TOO_LARGE',
      `This file exceeds the ${limits.max_file_size_mb} MB upload limit. Please upload a smaller PDF.`
    );
  }

  if (!hasPdfHeaderSignature(bytes)) {
    throw new PdfInspectionError(
      400,
      'INVALID_FILE_TYPE',
      'This file does not appear to be a valid PDF document.'
    );
  }

  let doc: PDFDocument;
  let pageCount: number;
  let pages: InspectedPageInfo[];

  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
    if (doc.isEncrypted) {
      throw new PdfInspectionError(
        422,
        'PDF_ENCRYPTED',
        'Password-protected or encrypted PDFs are not supported. Please upload a normal, unencrypted PDF.'
      );
    }

    pageCount = doc.getPageCount();
    if (pageCount < 1) {
      throw new PdfInspectionError(
        422,
        'PDF_CORRUPTED',
        'This PDF contains zero pages.'
      );
    }

    if (pageCount > limits.max_pages) {
      throw new PdfInspectionError(
        413,
        'TOO_MANY_PAGES',
        `This PDF has ${pageCount} pages, which exceeds the ${limits.max_pages}-page limit.`
      );
    }

    const rawPages = doc.getPages();
    pages = rawPages.map((page, idx) => {
      const rawMedia = page.getMediaBox();
      const rawCrop = page.getCropBox();
      const rotation = normalizeRotation(page.getRotation().angle);

      const baseW = rawCrop.width > 0 ? rawCrop.width : rawMedia.width;
      const baseH = rawCrop.height > 0 ? rawCrop.height : rawMedia.height;
      if (!Number.isFinite(baseW) || !Number.isFinite(baseH) || baseW <= 0 || baseH <= 0) {
        throw new PdfInspectionError(
          422,
          'PDF_CORRUPTED',
          `Page ${idx + 1} has invalid or missing dimensions.`
        );
      }

      const swapped = rotation === 90 || rotation === 270;
      const effW = swapped ? baseH : baseW;
      const effH = swapped ? baseW : baseH;
      const rawOrient = classifyOrientation(baseW, baseH);
      const appearsBlank = !page.node.Contents();
      const cropSmallerThanMedia =
        rawMedia.width - rawCrop.width > 6 || rawMedia.height - rawCrop.height > 6;

      return {
        page_number: idx + 1,
        width_pt: round2(effW),
        height_pt: round2(effH),
        width_mm: round1(effW * PT_TO_MM),
        height_mm: round1(effH * PT_TO_MM),
        orientation: classifyOrientation(effW, effH),
        raw_orientation: rawOrient,
        rotation,
        appears_blank: appearsBlank,
        crop_smaller_than_media: cropSmallerThanMedia,
        media_box: makeBox(rawMedia.x, rawMedia.y, rawMedia.width, rawMedia.height),
        crop_box: makeBox(rawCrop.x, rawCrop.y, rawCrop.width, rawCrop.height),
      };
    });
  } catch (err: unknown) {
    if (err instanceof PdfInspectionError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (lower.includes('encrypted') || lower.includes('password')) {
      throw new PdfInspectionError(
        422,
        'PDF_ENCRYPTED',
        'Password-protected or encrypted PDFs are not supported. Please upload a normal, unencrypted PDF.'
      );
    }
    throw new PdfInspectionError(
      422,
      'PDF_CORRUPTED',
      'We could not read this PDF. It may be damaged or use an unsupported format.',
      msg
    );
  }

  return buildSummaryResponse(fileName, bytes.byteLength, false, pages, limits);
}
