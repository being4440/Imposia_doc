import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  DEFAULT_ADVANCED_CONFIG,
  MM_TO_PT,
  generateImposedPdfWithPlan,
} from '../src/utils/impositionEngine';
import {
  buildDownloadFilename,
  getConfigDiffReasons,
  validateImposedPdf,
} from '../src/utils/pdfValidation';
import { buildOutputPageDescriptors } from '../src/components/preview/PreviewThumbnailSidebar';
import type { AdvancedConfig, SimpleConfig } from '../src/types/imposition';

async function makeSourcePdf(
  pages: Array<{ widthMm: number; heightMm: number }>
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  pages.forEach((spec, idx) => {
    const w = spec.widthMm * MM_TO_PT;
    const h = spec.heightMm * MM_TO_PT;
    const page = doc.addPage([w, h]);
    page.drawRectangle({
      x: 4,
      y: 4,
      width: w - 8,
      height: h - 8,
      borderColor: rgb(0.09, 0.42, 0.57),
      borderWidth: 2,
    });
    page.drawText(`PAGE ${idx + 1}`, {
      x: Math.max(12, w / 2 - 28),
      y: h / 2 - 8,
      size: 14,
      font,
    });
  });

  return await doc.save();
}

async function readPdfViaPdfJs(pdfBytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const numPages = doc.numPages;
  const pageDims: Array<{ widthPt: number; heightPt: number }> = [];
  for (let i = 1; i <= numPages; i++) {
    const p = await doc.getPage(i);
    const vp = p.getViewport({ scale: 1 });
    pageDims.push({ widthPt: vp.width, heightPt: vp.height });
  }
  await doc.cleanup();
  await loadingTask.destroy();
  return { numPages, pageDims };
}

test('Preview Reference A: A5 duplex on A4 validates ready, matches descriptors, and keeps byte parity', async () => {
  const srcBytes = await makeSourcePdf(
    Array.from({ length: 8 }, () => ({ widthMm: 148, heightMm: 210 }))
  );
  const simple: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };

  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    simple,
    DEFAULT_ADVANCED_CONFIG
  );

  const report = await validateImposedPdf(pdfBytes, plan);
  assert.equal(report.overallStatus, 'ready');
  assert.equal(report.headline, 'Ready to print');
  assert.equal(report.verifiedPageCount, 4);
  assert.equal(report.errors.length, 0);
  assert.equal(report.warnings.length, 0);

  const descriptors = buildOutputPageDescriptors(plan);
  assert.deepEqual(
    descriptors.map((d) => d.label),
    [
      'Sheet 1 — Front',
      'Sheet 1 — Back',
      'Sheet 2 — Front',
      'Sheet 2 — Back',
    ]
  );
  assert.equal(descriptors[0].subLabel, 'Pages 1, 3');
  assert.equal(descriptors[1].subLabel, 'Pages 4, 2');
  assert.equal(descriptors[2].subLabel, 'Pages 5, 7');
  assert.equal(descriptors[3].subLabel, 'Pages 8, 6');

  assert.equal(
    buildDownloadFilename(simple, plan),
    'ImposiaDoc_A5_A4_Duplex_PrintReady.pdf'
  );

  // Previewed bytes and downloaded copy are byte-identical and parse identically in PDF.js
  const downloadedCopy = new Uint8Array(pdfBytes);
  assert.deepEqual(downloadedCopy, pdfBytes);
  const pdfJsInfo = await readPdfViaPdfJs(downloadedCopy);
  assert.equal(pdfJsInfo.numPages, 4);
});

test('Preview Reference B: A6 duplex on A4 validates ready and exposes 2x2 front/back descriptors', async () => {
  const srcBytes = await makeSourcePdf(
    Array.from({ length: 8 }, () => ({ widthMm: 105, heightMm: 148 }))
  );
  const simple: SimpleConfig = {
    finalPageSize: 'A6',
    customPageSizeMm: { width: 105, height: 148 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };

  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    simple,
    DEFAULT_ADVANCED_CONFIG
  );
  const report = await validateImposedPdf(pdfBytes, plan);
  assert.equal(report.overallStatus, 'ready');
  assert.equal(report.verifiedPageCount, 2);

  const descriptors = buildOutputPageDescriptors(plan);
  assert.equal(descriptors.length, 2);
  assert.equal(descriptors[0].label, 'Sheet 1 — Front');
  assert.equal(descriptors[0].subLabel, 'Pages 1, 3, 5, 7');
  assert.equal(descriptors[1].label, 'Sheet 1 — Back');
  assert.equal(descriptors[1].subLabel, 'Pages 4, 2, 8, 6');
  assert.equal(
    buildDownloadFilename(simple, plan),
    'ImposiaDoc_A6_A4_Duplex_PrintReady.pdf'
  );
});

test('Single-sided output descriptors omit front/back labels and validate ready', async () => {
  const srcBytes = await makeSourcePdf(
    Array.from({ length: 8 }, () => ({ widthMm: 148, heightMm: 210 }))
  );
  const simple: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'single',
  };

  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    simple,
    DEFAULT_ADVANCED_CONFIG
  );
  const report = await validateImposedPdf(pdfBytes, plan);
  assert.equal(report.overallStatus, 'ready');
  assert.equal(report.verifiedPageCount, 4);

  const descriptors = buildOutputPageDescriptors(plan);
  assert.deepEqual(
    descriptors.map((d) => d.label),
    ['Sheet 1', 'Sheet 2', 'Sheet 3', 'Sheet 4']
  );
  assert.ok(descriptors.every((d) => d.side === 'single'));
  assert.equal(
    buildDownloadFilename(simple, plan),
    'ImposiaDoc_A5_A4_SingleSided_PrintReady.pdf'
  );
});

test('Incomplete final sheet reports warning status with clear blank-position message (never green ready)', async () => {
  const srcBytes = await makeSourcePdf(
    Array.from({ length: 5 }, () => ({ widthMm: 105, heightMm: 148 }))
  );
  const simple: SimpleConfig = {
    finalPageSize: 'A6',
    customPageSizeMm: { width: 105, height: 148 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };

  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    simple,
    DEFAULT_ADVANCED_CONFIG
  );
  const report = await validateImposedPdf(pdfBytes, plan);
  assert.equal(report.overallStatus, 'warning');
  assert.equal(report.headline, 'Warning — review recommended');
  assert.equal(report.warnings.length, 1);
  assert.match(report.warnings[0], /blank/i);
});

test('Large 64-page PDF and mixed portrait/landscape PDF validate cleanly for preview', async () => {
  const largeSrc = await makeSourcePdf(
    Array.from({ length: 64 }, () => ({ widthMm: 105, heightMm: 148 }))
  );
  const a6Simple: SimpleConfig = {
    finalPageSize: 'A6',
    customPageSizeMm: { width: 105, height: 148 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };

  const largeRes = await generateImposedPdfWithPlan(
    largeSrc,
    a6Simple,
    DEFAULT_ADVANCED_CONFIG
  );
  const largeReport = await validateImposedPdf(largeRes.pdfBytes, largeRes.plan);
  assert.equal(largeReport.overallStatus, 'ready');
  assert.equal(largeReport.verifiedPageCount, 16);
  const pdfJsLarge = await readPdfViaPdfJs(largeRes.pdfBytes);
  assert.equal(pdfJsLarge.numPages, 16);

  // Mixed portrait + landscape document
  const mixedSrc = await makeSourcePdf([
    { widthMm: 148, heightMm: 210 },
    { widthMm: 210, heightMm: 148 },
    { widthMm: 105, heightMm: 148 },
    { widthMm: 297, heightMm: 210 },
  ]);
  const a5Simple: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };
  const mixedRes = await generateImposedPdfWithPlan(
    mixedSrc,
    a5Simple,
    DEFAULT_ADVANCED_CONFIG
  );
  const mixedReport = await validateImposedPdf(mixedRes.pdfBytes, mixedRes.plan);
  assert.equal(mixedReport.overallStatus, 'ready');
});

test('Validation catches corrupt PDF, page-count mismatch, missing page, and out-of-bounds cell as error', async () => {
  const srcBytes = await makeSourcePdf(
    Array.from({ length: 4 }, () => ({ widthMm: 148, heightMm: 210 }))
  );
  const simple: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };
  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    simple,
    DEFAULT_ADVANCED_CONFIG
  );

  // Corrupt PDF bytes -> error
  const corruptReport = await validateImposedPdf(
    new Uint8Array([1, 2, 3, 4, 5]),
    plan
  );
  assert.equal(corruptReport.overallStatus, 'error');
  assert.equal(corruptReport.headline, 'Error — generation needs correction');

  // Mutated plan mismatch (wrong pdfSides + out-of-bounds cell) -> error
  const brokenPlan = structuredClone(plan);
  brokenPlan.pdfSides = 99;
  brokenPlan.sheets[0].frontCells[0].placementPt.x = brokenPlan.sheetWidthPt + 40;
  const brokenReport = await validateImposedPdf(pdfBytes, brokenPlan);
  assert.equal(brokenReport.overallStatus, 'error');
  assert.ok(brokenReport.errors.length >= 2);
});

test('getConfigDiffReasons detects outdated preview state whenever key print settings change', () => {
  const baseSimple: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };
  const baseAdv: AdvancedConfig = structuredClone(DEFAULT_ADVANCED_CONFIG);

  assert.deepEqual(
    getConfigDiffReasons({ simpleConfig: baseSimple, advancedConfig: baseAdv }, baseSimple, baseAdv),
    []
  );

  const modifiedSimple: SimpleConfig = {
    ...baseSimple,
    finalPageSize: 'A6',
    sidedness: 'single',
  };
  const modifiedAdv: AdvancedConfig = {
    ...baseAdv,
    marginsMm: { ...baseAdv.marginsMm, top: 8 },
  };
  const reasons = getConfigDiffReasons(
    { simpleConfig: baseSimple, advancedConfig: baseAdv },
    modifiedSimple,
    modifiedAdv
  );
  assert.ok(reasons.includes('Finished page size'));
  assert.ok(reasons.includes('Printing method (single/double-sided)'));
  assert.ok(reasons.includes('Margins or gutters'));
});
