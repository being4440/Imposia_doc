import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFStream } from 'pdf-lib';
import type {
  HealthIssue,
  PageHealthDetail,
  PdfHealthReport,
} from '../types/health';
import type { SimpleConfig } from '../types/imposition';
import { PT_TO_MM, MM_TO_PT, resolvePageSizeMm } from './impositionEngine';

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function normalizeDeg(deg: number): number {
  const m = ((Math.round(deg) % 360) + 360) % 360;
  return m === 90 || m === 180 || m === 270 ? m : 0;
}

function classifyOrient(w: number, h: number): 'portrait' | 'landscape' | 'square' {
  if (Math.abs(w - h) <= 1.5) return 'square';
  return w > h ? 'landscape' : 'portrait';
}

export function formatPageList(pages: number[], maxShown = 8): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  if (sorted.length === 0) return '';
  if (sorted.length === 1) return `page ${sorted[0]}`;
  if (sorted.length <= maxShown) {
    const head = sorted.slice(0, -1).join(', ');
    return `pages ${head} and ${sorted[sorted.length - 1]}`;
  }
  const shown = sorted.slice(0, maxShown).join(', ');
  return `pages ${shown}, and ${sorted.length - maxShown} more`;
}

function capitalizeSentence(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function multiplyMatrix(
  m1: number[],
  m2: number[]
): [number, number, number, number, number, number] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function transformPoint(m: number[], x: number, y: number): { x: number; y: number } {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

interface ImageXObjectMeta {
  pixelWidth: number;
  pixelHeight: number;
}

function extractPageImageXObjects(doc: PDFDocument, pageIndex0: number): Map<string, ImageXObjectMeta> {
  const result = new Map<string, ImageXObjectMeta>();
  const page = doc.getPages()[pageIndex0];
  if (!page) return result;

  try {
    const resources = page.node.Resources();
    if (!resources) return result;
    const xObjectDict = resources.lookup(PDFName.of('XObject'));
    if (!(xObjectDict instanceof PDFDict)) return result;

    for (const [keyName, refOrObj] of xObjectDict.entries()) {
      const obj = doc.context.lookup(refOrObj);
      if (!(obj instanceof PDFStream)) continue;
      const subtype = obj.dict.lookup(PDFName.of('Subtype'));
      if (subtype?.toString() !== '/Image') continue;

      const wObj = obj.dict.lookup(PDFName.of('Width'));
      const hObj = obj.dict.lookup(PDFName.of('Height'));
      const pw = wObj instanceof PDFNumber ? wObj.asNumber() : 0;
      const ph = hObj instanceof PDFNumber ? hObj.asNumber() : 0;
      if (pw > 0 && ph > 0) {
        const cleanName = keyName.asString().replace(/^\//, '');
        result.set(cleanName, { pixelWidth: pw, pixelHeight: ph });
      }
    }
  } catch {
    // Non-fatal if stream dictionary structure varies
  }

  return result;
}

function pageHasNestedFormXObjects(doc: PDFDocument, pageIndex0: number): boolean {
  const page = doc.getPages()[pageIndex0];
  if (!page) return false;
  try {
    const resources = page.node.Resources();
    if (!resources) return false;
    const xObjectDict = resources.lookup(PDFName.of('XObject'));
    if (!(xObjectDict instanceof PDFDict)) return false;

    for (const [, refOrObj] of xObjectDict.entries()) {
      const obj = doc.context.lookup(refOrObj);
      if (obj instanceof PDFStream) {
        const subtype = obj.dict.lookup(PDFName.of('Subtype'));
        if (subtype?.toString() === '/Form') return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

async function getPdfJsModule() {
  if (typeof window === 'undefined') {
    return await import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  const mod = await import('pdfjs-dist');
  const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  mod.GlobalWorkerOptions.workerSrc = workerMod.default;
  return mod;
}

export interface RunPdfHealthCheckOptions {
  pdfBytes: Uint8Array;
  simpleConfig: SimpleConfig;
  fileName?: string;
}

/**
 * Performs a comprehensive, honest preflight inspection across every page of an uploaded PDF.
 * Rejects encrypted / password-protected or malformed PDFs with clear plain-language explanations.
 */
export async function runPdfHealthCheck(
  options: RunPdfHealthCheckOptions
): Promise<PdfHealthReport> {
  const { pdfBytes, simpleConfig } = options;
  const issues: HealthIssue[] = [];
  const uncertaintyNotes: string[] = [];

  // 1. Validate PDF structure & reject encrypted/password-protected PDFs via pdf-lib
  let libDoc: PDFDocument;
  let totalPages = 0;
  try {
    libDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
    if (libDoc.isEncrypted) {
      return {
        totalPagesInspected: 0,
        overallStatus: 'error',
        errorCount: 1,
        warningCount: 0,
        infoCount: 0,
        issues: [
          {
            id: 'encrypted-pdf',
            category: 'structure',
            severity: 'error',
            title: 'Encrypted or password-protected PDF',
            message:
              'This PDF is password-protected or encrypted. Imposia Doc cannot process encrypted files or accept passwords.',
            affectedPages: [],
            suggestedAction:
              'Remove password protection in your PDF viewer or export an unencrypted copy, then upload it again.',
          },
        ],
        blankPages: [],
        rotatedPages: [],
        mixedDimensionPages: [],
        orientationInconsistencyPages: [],
        pageDetails: [],
        uncertaintyNotes: [],
        inspectedAtIso: new Date().toISOString(),
      };
    }
    totalPages = libDoc.getPageCount();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    const isEncrypted = msg.includes('encrypted') || msg.includes('password');
    return {
      totalPagesInspected: 0,
      overallStatus: 'error',
      errorCount: 1,
      warningCount: 0,
      infoCount: 0,
      issues: [
        {
          id: isEncrypted ? 'encrypted-pdf' : 'malformed-pdf',
          category: 'structure',
          severity: 'error',
          title: isEncrypted
            ? 'Encrypted or password-protected PDF'
            : 'Unsupported or damaged PDF structure',
          message: isEncrypted
            ? 'This PDF is password-protected or encrypted. Password entry and decryption are not supported.'
            : 'This file could not be read cleanly as a valid PDF document. It may be corrupted or use an unsupported structure.',
          affectedPages: [],
          suggestedAction: isEncrypted
            ? 'Save or print the file to a fresh unencrypted PDF and upload again.'
            : 'Re-export the PDF from its source app (or Print to PDF) before imposing.',
        },
      ],
      blankPages: [],
      rotatedPages: [],
      mixedDimensionPages: [],
      orientationInconsistencyPages: [],
      pageDetails: [],
      uncertaintyNotes: [],
      inspectedAtIso: new Date().toISOString(),
    };
  }

  if (totalPages < 1) {
    return {
      totalPagesInspected: 0,
      overallStatus: 'error',
      errorCount: 1,
      warningCount: 0,
      infoCount: 0,
      issues: [
        {
          id: 'empty-page-count',
          category: 'structure',
          severity: 'error',
          title: 'PDF has zero pages',
          message: 'This PDF file contains no pages to inspect or impose.',
          affectedPages: [],
          suggestedAction: 'Upload a PDF containing at least 1 page.',
        },
      ],
      blankPages: [],
      rotatedPages: [],
      mixedDimensionPages: [],
      orientationInconsistencyPages: [],
      pageDetails: [],
      uncertaintyNotes: [],
      inspectedAtIso: new Date().toISOString(),
    };
  }

  const targetMm = resolvePageSizeMm(simpleConfig);
  const targetWPt = targetMm.width * MM_TO_PT;
  const targetHPt = targetMm.height * MM_TO_PT;

  // Open with pdf.js for deep per-page text, bounding, and image analysis
  const pdfjs = await getPdfJsModule();
  const OPS = pdfjs.OPS;
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    verbosity: 0,
  });

  let jsDoc: Awaited<typeof loadingTask.promise> | null = null;
  let hadPartialParseWarning = false;
  let hadNestedForms = false;
  let hadUnmeasurableImages = false;

  const pageDetails: PageHealthDetail[] = [];

  try {
    jsDoc = await loadingTask.promise;
    const libPages = libDoc.getPages();

    for (let i = 0; i < totalPages; i++) {
      const pageNum = i + 1;
      const libPage = libPages[i];
      const media = libPage.getMediaBox();
      const crop = libPage.getCropBox();
      const rawW = crop.width > 0 ? crop.width : media.width;
      const rawH = crop.height > 0 ? crop.height : media.height;
      const rotDeg = normalizeDeg(libPage.getRotation().angle);
      const swapped = rotDeg === 90 || rotDeg === 270;
      const effW = swapped ? rawH : rawW;
      const effH = swapped ? rawW : rawH;

      const rawBoxOrientation = classifyOrient(rawW, rawH);
      const effectiveOrientation = classifyOrient(effW, effH);
      const cropSmallerThanMedia =
        media.width - crop.width > 6 || media.height - crop.height > 6;

      // Scaling comparison against target finished page size
      const fitScale = Math.min(targetWPt / Math.max(1, effW), targetHPt / Math.max(1, effH));
      const scaleToTargetPercent = Math.round(fitScale * 100);

      let hasTextOrVectorContent = Boolean(libPage.node.Contents());
      let rasterImageCount = 0;
      let lowestEstimatedImageDpi: number | null = null;
      let minContentMarginMm: number | null = null;
      let maxContentMarginMm: number | null = null;
      let hasContentNearEdge = false;
      let hasPotentialContentClipping = cropSmallerThanMedia;

      const xObjImages = extractPageImageXObjects(libDoc, i);
      if (pageHasNestedFormXObjects(libDoc, i)) {
        hadNestedForms = true;
      }

      if (jsDoc && pageNum <= jsDoc.numPages) {
        try {
          const jsPage = await jsDoc.getPage(pageNum);
          const vp = jsPage.getViewport({ scale: 1 });
          const textContent = await jsPage.getTextContent();
          const opList = await jsPage.getOperatorList();

          let contentMinX = Infinity;
          let contentMinY = Infinity;
          let contentMaxX = -Infinity;
          let contentMaxY = -Infinity;
          let textItemsCount = 0;

          for (const rawItem of textContent.items) {
            if (!('str' in rawItem) || !rawItem.str.trim()) continue;
            textItemsCount++;
            // Transform from PDF user space into upright viewport (top-left origin in px=pt at scale 1)
            const vt = pdfjs.Util.transform(vp.transform, rawItem.transform);
            const tx = vt[4];
            const ty = vt[5];
            const itemW = Math.max(1, Math.abs(rawItem.width || 6));
            const itemH = Math.max(
              2,
              Math.abs(rawItem.height || Math.hypot(vt[0], vt[1]) || 8)
            );
            // Viewport origin is top-left; baseline sits near ty so glyph box extends up by itemH
            const x0 = tx;
            const x1 = tx + itemW;
            const y0 = ty - itemH * 0.85;
            const y1 = ty + itemH * 0.2;

            contentMinX = Math.min(contentMinX, x0, x1);
            contentMaxX = Math.max(contentMaxX, x0, x1);
            contentMinY = Math.min(contentMinY, y0, y1);
            contentMaxY = Math.max(contentMaxY, y0, y1);
          }

          // Track CTM stack in operator list for raster images and paint ops
          const ctmStack: number[][] = [];
          let ctm: number[] = [...vp.transform];
          let paintOpsCount = 0;
          let inlineOrExternalImageCount = 0;

          for (let k = 0; k < opList.fnArray.length; k++) {
            const fn = opList.fnArray[k];
            const args = opList.argsArray[k];

            if (fn === OPS.save) {
              ctmStack.push([...ctm]);
            } else if (fn === OPS.restore) {
              ctm = ctmStack.pop() ?? [...vp.transform];
            } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
              ctm = multiplyMatrix(ctm, args as number[]);
            } else if (
              fn === OPS.stroke ||
              fn === OPS.closeStroke ||
              fn === OPS.fill ||
              fn === OPS.eoFill ||
              fn === OPS.fillStroke ||
              fn === OPS.eoFillStroke
            ) {
              paintOpsCount++;
            } else if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) {
              inlineOrExternalImageCount++;
              paintOpsCount++;
              const objId = typeof args?.[0] === 'string' ? args[0] : '';
              const drawnW = Math.hypot(ctm[0], ctm[1]);
              const drawnH = Math.hypot(ctm[2], ctm[3]);

              // Record image bounding corners in viewport space
              const corners = [
                transformPoint(ctm, 0, 0),
                transformPoint(ctm, 1, 0),
                transformPoint(ctm, 0, 1),
                transformPoint(ctm, 1, 1),
              ];
              for (const pt of corners) {
                contentMinX = Math.min(contentMinX, pt.x);
                contentMaxX = Math.max(contentMaxX, pt.x);
                contentMinY = Math.min(contentMinY, pt.y);
                contentMaxY = Math.max(contentMaxY, pt.y);
              }

              // Check image pixel dimensions from pdf.js object store or pdf-lib XObject dict
              let pxW = typeof args?.[1] === 'number' ? args[1] : 0;
              let pxH = typeof args?.[2] === 'number' ? args[2] : 0;
              if ((!pxW || !pxH) && objId) {
                const cleanKey = objId.replace(/^img_p\d+_/, '').replace(/^\//, '');
                const meta = xObjImages.get(objId) ?? xObjImages.get(cleanKey);
                if (meta) {
                  pxW = meta.pixelWidth;
                  pxH = meta.pixelHeight;
                } else if (xObjImages.size === 1) {
                  const single = Array.from(xObjImages.values())[0];
                  pxW = single.pixelWidth;
                  pxH = single.pixelHeight;
                }
              }

              if (pxW > 16 && pxH > 16 && drawnW > 4 && drawnH > 4) {
                const printedWidthInches = (drawnW * fitScale) / 72;
                const printedHeightInches = (drawnH * fitScale) / 72;
                const dpiX = pxW / Math.max(0.05, printedWidthInches);
                const dpiY = pxH / Math.max(0.05, printedHeightInches);
                const effectiveDpi = Math.round(Math.min(dpiX, dpiY));
                if (
                  lowestEstimatedImageDpi === null ||
                  effectiveDpi < lowestEstimatedImageDpi
                ) {
                  lowestEstimatedImageDpi = effectiveDpi;
                }
              } else if (pxW === 0 || pxH === 0) {
                hadUnmeasurableImages = true;
              }
            } else if (fn === OPS.paintInlineImageXObject) {
              inlineOrExternalImageCount++;
              paintOpsCount++;
              const imgObj = args?.[0] as { width?: number; height?: number } | undefined;
              const drawnW = Math.hypot(ctm[0], ctm[1]);
              const drawnH = Math.hypot(ctm[2], ctm[3]);
              if (
                imgObj &&
                imgObj.width &&
                imgObj.height &&
                imgObj.width > 16 &&
                imgObj.height > 16 &&
                drawnW > 4 &&
                drawnH > 4
              ) {
                const dpiX = imgObj.width / Math.max(0.05, (drawnW * fitScale) / 72);
                const dpiY = imgObj.height / Math.max(0.05, (drawnH * fitScale) / 72);
                const effectiveDpi = Math.round(Math.min(dpiX, dpiY));
                if (
                  lowestEstimatedImageDpi === null ||
                  effectiveDpi < lowestEstimatedImageDpi
                ) {
                  lowestEstimatedImageDpi = effectiveDpi;
                }
              }
            }
          }

          rasterImageCount = Math.max(inlineOrExternalImageCount, xObjImages.size);

          // Note: a blank template often emits 0 text & 0 images (or a single page-wide white background rectangle)
          const hasMeaningfulContent =
            textItemsCount > 0 || inlineOrExternalImageCount > 0 || xObjImages.size > 0;
          hasTextOrVectorContent =
            hasMeaningfulContent || (paintOpsCount > 1 && Boolean(libPage.node.Contents()));

          if (contentMinX < Infinity && contentMaxX > -Infinity) {
            const leftMarginMm = round1(contentMinX * PT_TO_MM);
            const rightMarginMm = round1((vp.width - contentMaxX) * PT_TO_MM);
            const topMarginMm = round1(contentMinY * PT_TO_MM);
            const bottomMarginMm = round1((vp.height - contentMaxY) * PT_TO_MM);

            const minM = Math.min(leftMarginMm, rightMarginMm, topMarginMm, bottomMarginMm);
            const maxM = Math.max(leftMarginMm, rightMarginMm, topMarginMm, bottomMarginMm);
            minContentMarginMm = minM;
            maxContentMarginMm = maxM;

            if (minM < -1.5) {
              hasPotentialContentClipping = true;
              hasContentNearEdge = true;
            } else if (minM < 4.5) {
              hasContentNearEdge = true;
            }
          }
        } catch {
          hadPartialParseWarning = true;
        }
      }

      const appearsBlank = !hasTextOrVectorContent;

      pageDetails.push({
        pageNumber: pageNum,
        rawBoxWidthMm: round1(rawW * PT_TO_MM),
        rawBoxHeightMm: round1(rawH * PT_TO_MM),
        rawBoxOrientation,
        rotationMetadataDeg: rotDeg,
        effectiveWidthMm: round1(effW * PT_TO_MM),
        effectiveHeightMm: round1(effH * PT_TO_MM),
        effectiveOrientation,
        appearsBlank,
        hasTextOrVectorContent,
        rasterImageCount,
        lowestEstimatedImageDpi,
        cropSmallerThanMedia,
        minContentMarginMm,
        maxContentMarginMm,
        hasContentNearEdge,
        hasPotentialContentClipping,
        scaleToTargetPercent,
      });
    }
  } finally {
    if (jsDoc) {
      await jsDoc.cleanup().catch(() => undefined);
    }
    await loadingTask.destroy().catch(() => undefined);
  }

  // --- Aggregate Findings into Plain-Language HealthIssues ---

  // 1. Mixed Page Dimensions
  const sizeGroups: Array<{
    wMm: number;
    hMm: number;
    label: string;
    pages: number[];
  }> = [];
  for (const p of pageDetails) {
    const match = sizeGroups.find(
      (g) => Math.abs(g.wMm - p.effectiveWidthMm) <= 1.5 && Math.abs(g.hMm - p.effectiveHeightMm) <= 1.5
    );
    if (match) {
      match.pages.push(p.pageNumber);
    } else {
      sizeGroups.push({
        wMm: p.effectiveWidthMm,
        hMm: p.effectiveHeightMm,
        label: `${Math.round(p.effectiveWidthMm)} × ${Math.round(p.effectiveHeightMm)} mm`,
        pages: [p.pageNumber],
      });
    }
  }
  sizeGroups.sort((a, b) => b.pages.length - a.pages.length);
  const mixedDimensionPages =
    sizeGroups.length > 1 ? sizeGroups.slice(1).flatMap((g) => g.pages) : [];

  if (mixedDimensionPages.length > 0) {
    const primary = sizeGroups[0];
    issues.push({
      id: 'mixed-page-dimensions',
      category: 'mixed-dimensions',
      severity: 'warning',
      title: 'Mixed page dimensions detected',
      message: `${capitalizeSentence(formatPageList(mixedDimensionPages))} ${
        mixedDimensionPages.length === 1 ? 'has' : 'have'
      } different dimensions from the rest of your document (${primary.label}).`,
      affectedPages: [...mixedDimensionPages].sort((a, b) => a - b),
      suggestedAction:
        'Choose below whether to normalize every page to your finished size or preserve original relative sizes.',
    });
  }

  // 2. Portrait & Landscape Inconsistencies
  const portraitPages = pageDetails
    .filter((p) => p.effectiveOrientation === 'portrait')
    .map((p) => p.pageNumber);
  const landscapePages = pageDetails
    .filter((p) => p.effectiveOrientation === 'landscape')
    .map((p) => p.pageNumber);

  const orientationInconsistencyPages =
    portraitPages.length > 0 && landscapePages.length > 0
      ? portraitPages.length >= landscapePages.length
        ? landscapePages
        : portraitPages
      : [];

  if (orientationInconsistencyPages.length > 0) {
    const majorityLabel =
      portraitPages.length >= landscapePages.length ? 'portrait' : 'landscape';
    const minorityLabel = majorityLabel === 'portrait' ? 'landscape' : 'portrait';
    issues.push({
      id: 'orientation-inconsistency',
      category: 'orientation-inconsistency',
      severity: 'warning',
      title: 'Mixed portrait & landscape orientations',
      message: `${capitalizeSentence(formatPageList(orientationInconsistencyPages))} ${
        orientationInconsistencyPages.length === 1 ? 'is' : 'are'
      } ${minorityLabel} while most pages are ${majorityLabel}.`,
      affectedPages: orientationInconsistencyPages,
      suggestedAction:
        'Check these pages before imposing, or rotate individual pages in Page Management if they are sideways.',
    });
  }

  // 3. Page Rotation Metadata (distinguishing raw page box vs /Rotate metadata)
  const rotatedPages = pageDetails
    .filter((p) => p.rotationMetadataDeg !== 0)
    .map((p) => ({
      pageNumber: p.pageNumber,
      rotationDeg: p.rotationMetadataDeg,
      rawOrientation: p.rawBoxOrientation,
      effectiveOrientation: p.effectiveOrientation,
    }));

  if (rotatedPages.length > 0) {
    const rotatedNums = rotatedPages.map((p) => p.pageNumber);
    const sameBoxFlip = rotatedPages.some(
      (p) => p.rawOrientation !== p.effectiveOrientation
    );
    issues.push({
      id: 'rotation-metadata',
      category: 'rotation-metadata',
      severity: 'info',
      title: 'PDF rotation metadata (/Rotate) found',
      message: sameBoxFlip
        ? `${capitalizeSentence(formatPageList(rotatedNums))} carry PDF rotation metadata (${rotatedPages[0].rotationDeg}°), making their visual orientation ${rotatedPages[0].effectiveOrientation} even though the raw page box is ${rotatedPages[0].rawOrientation}.`
        : `${capitalizeSentence(formatPageList(rotatedNums))} carry PDF rotation metadata (${rotatedPages[0].rotationDeg}°).`,
      affectedPages: rotatedNums,
      suggestedAction:
        'Imposia Doc compensates /Rotate metadata automatically so pages print upright, matching your PDF viewer.',
    });
  }

  // 4. Blank Pages
  const blankPages = pageDetails
    .filter((p) => p.appearsBlank)
    .map((p) => p.pageNumber);

  if (blankPages.length > 0) {
    issues.push({
      id: 'blank-pages',
      category: 'blank-pages',
      severity: 'warning',
      title: 'Blank page(s) detected',
      message: `${capitalizeSentence(formatPageList(blankPages))} ${
        blankPages.length === 1 ? 'appears' : 'appear'
      } to be blank.`,
      affectedPages: blankPages,
      suggestedAction:
        'Review these pages below — keep intentional dividers or remove unwanted blanks before imposing.',
    });
  }

  // 5 & 6. Content Close to Boundaries / Potential Clipping
  const nearEdgePages = pageDetails
    .filter((p) => !p.appearsBlank && p.hasContentNearEdge)
    .map((p) => p.pageNumber);
  const clippingPages = pageDetails
    .filter((p) => !p.appearsBlank && p.hasPotentialContentClipping)
    .map((p) => p.pageNumber);

  if (clippingPages.length > 0) {
    issues.push({
      id: 'potential-clipping',
      category: 'potential-clipping',
      severity: 'warning',
      title: 'Potential edge or CropBox clipping',
      message: `Content or page trim on ${formatPageList(clippingPages)} extends beyond or touches the visible CropBox boundary and may be clipped.`,
      affectedPages: clippingPages,
      suggestedAction:
        'Preview these pages carefully and add outer sheet margin or re-export with wider page margins if text looks cut off.',
      uncertaintyNote:
        'Exact clipping of complex nested vector paths cannot always be confirmed without visual inspection.',
    });
  }

  if (nearEdgePages.length > 0) {
    issues.push({
      id: 'content-near-boundary',
      category: 'margins-boundary',
      severity: 'warning',
      title: 'Content very close to page boundaries',
      message: `Some content on ${formatPageList(nearEdgePages)} is very close (< 4.5 mm) to the page edge and may be trimmed during cutting.`,
      affectedPages: nearEdgePages,
      suggestedAction:
        'Leave at least 5 mm inner margin or verify cutting lines in Print Preview Studio.',
    });
  }

  // Unusually large margins (info)
  const hugeMarginPages = pageDetails
    .filter(
      (p) =>
        !p.appearsBlank &&
        p.minContentMarginMm !== null &&
        p.minContentMarginMm > 32
    )
    .map((p) => p.pageNumber);
  if (hugeMarginPages.length > 0) {
    issues.push({
      id: 'unusually-large-margins',
      category: 'margins-boundary',
      severity: 'info',
      title: 'Unusually wide page margins',
      message: `${capitalizeSentence(formatPageList(hugeMarginPages))} ${
        hugeMarginPages.length === 1 ? 'has' : 'have'
      } over 32 mm of empty margin around detected content.`,
      affectedPages: hugeMarginPages,
      suggestedAction:
        'Verify whether this whitespace is intentional or if printing at a larger finished size would look sharper.',
    });
  }

  // 7. Pages Requiring Scaling
  const significantScalePages = pageDetails
    .filter(
      (p) =>
        p.scaleToTargetPercent !== null &&
        (p.scaleToTargetPercent < 72 || p.scaleToTargetPercent > 125)
    )
    .map((p) => p.pageNumber);
  const moderateScalePages = pageDetails
    .filter(
      (p) =>
        p.scaleToTargetPercent !== null &&
        p.scaleToTargetPercent >= 72 &&
        p.scaleToTargetPercent <= 125 &&
        Math.abs(p.scaleToTargetPercent - 100) >= 8
    )
    .map((p) => p.pageNumber);

  if (significantScalePages.length > 0) {
    const sampleScale =
      pageDetails.find((p) => p.pageNumber === significantScalePages[0])
        ?.scaleToTargetPercent ?? 100;
    issues.push({
      id: 'heavy-scaling-required',
      category: 'scaling-required',
      severity: 'warning',
      title: 'Significant page scaling required',
      message: `${capitalizeSentence(formatPageList(significantScalePages))} will be scaled to roughly ${sampleScale}% to fit your ${Math.round(targetMm.width)} × ${Math.round(targetMm.height)} mm finished page size.`,
      affectedPages: significantScalePages,
      suggestedAction:
        sampleScale < 72
          ? 'Verify small body text stays readable at this print scale, or pick a larger finished size (e.g. A5).'
          : 'Check image sharpness when enlarging smaller source pages.',
    });
  } else if (moderateScalePages.length > 0) {
    const sampleScale =
      pageDetails.find((p) => p.pageNumber === moderateScalePages[0])
        ?.scaleToTargetPercent ?? 100;
    issues.push({
      id: 'moderate-scaling-required',
      category: 'scaling-required',
      severity: 'info',
      title: 'Proportional scaling to finished size',
      message: `${capitalizeSentence(formatPageList(moderateScalePages))} will be proportionally scaled (~${sampleScale}%) to match your selected ${Math.round(targetMm.width)} × ${Math.round(targetMm.height)} mm finished size.`,
      affectedPages: moderateScalePages,
      suggestedAction: 'Normal behavior when converting A4 source pages down to A5/A6 booklets.',
    });
  }

  // 8. Low-Resolution Raster Images (only when detectable)
  const lowResPages = pageDetails
    .filter(
      (p) => p.lowestEstimatedImageDpi !== null && p.lowestEstimatedImageDpi < 150
    )
    .map((p) => p.pageNumber);

  if (lowResPages.length > 0) {
    const minDpi = Math.min(
      ...pageDetails
        .filter((p) => p.lowestEstimatedImageDpi !== null)
        .map((p) => p.lowestEstimatedImageDpi!)
    );
    issues.push({
      id: 'low-res-raster-images',
      category: 'low-res-images',
      severity: 'warning',
      title: 'Low-resolution raster images detected',
      message: `Some raster images on ${formatPageList(lowResPages)} may appear blurry when printed at the selected size (estimated ~${minDpi} DPI, below recommended 150–300 DPI).`,
      affectedPages: lowResPages,
      suggestedAction:
        'Replace low-DPI embedded graphics or choose a smaller finished page size for crisper print output.',
      uncertaintyNote:
        'Estimated DPI is calculated from image pixel width/height and PDF draw transforms; upscaled compressed JPEGs cannot be distinguished from crisp scans.',
    });
  }

  // Honest uncertainty disclosures when PDF structures limit complete certainty
  if (hadNestedForms) {
    uncertaintyNotes.push(
      'Some pages reference nested Form XObjects; exact image DPI and edge bounds inside nested forms cannot be measured with 100% certainty.'
    );
  }
  if (hadUnmeasurableImages) {
    uncertaintyNotes.push(
      'One or more raster images did not expose direct pixel dimensions in page resources, so image resolution could not be verified on those items.'
    );
  }
  if (hadPartialParseWarning) {
    uncertaintyNotes.push(
      'One or more pages returned partial operator metadata; inspect key pages in the Print Preview Studio.'
    );
  }
  uncertaintyNotes.push(
    'Margin & boundary detection checks text and raster image placements; decorative full-bleed vector strokes or masked paths may extend beyond detected text bounds.'
  );

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;

  const overallStatus: PdfHealthReport['overallStatus'] =
    errorCount > 0
      ? 'error'
      : warningCount > 0
      ? 'warning'
      : infoCount > 0
      ? 'info'
      : 'healthy';

  return {
    totalPagesInspected: totalPages,
    overallStatus,
    errorCount,
    warningCount,
    infoCount,
    issues,
    blankPages,
    rotatedPages,
    mixedDimensionPages,
    orientationInconsistencyPages,
    pageDetails,
    uncertaintyNotes,
    inspectedAtIso: new Date().toISOString(),
  };
}
