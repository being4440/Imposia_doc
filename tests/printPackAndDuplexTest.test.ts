import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  DEFAULT_ADVANCED_CONFIG,
  MM_TO_PT,
  PT_TO_MM,
  detectSourceDimensionSummary,
  extractSourcePageMetrics,
  generateImposedPdfWithPlan,
} from '../src/utils/impositionEngine';
import {
  PRINT_INSTRUCTIONS_FILENAME,
  buildPrintPackZipFilename,
  createJobReferenceId,
  generateCompletePrintPackZip,
  generatePrintInstructionsPdf,
  toWinAnsiSafe,
} from '../src/utils/printPackGenerator';
import {
  buildDuplexTestFilename,
  createDuplexTestOptionsFromPlan,
  generateDuplexTestSheetPdf,
} from '../src/utils/duplexTestGenerator';
import { buildDownloadFilename } from '../src/utils/pdfValidation';
import type { AdvancedConfig, SimpleConfig } from '../src/types/imposition';

async function createSamplePdf(
  pages: Array<{ widthMm: number; heightMm: number }>
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  pages.forEach((spec, idx) => {
    const w = spec.widthMm * MM_TO_PT;
    const h = spec.heightMm * MM_TO_PT;
    const page = doc.addPage([w, h]);
    page.drawRectangle({
      x: 6,
      y: 6,
      width: w - 12,
      height: h - 12,
      borderColor: rgb(0.05, 0.45, 0.72),
      borderWidth: 2,
    });
    page.drawText(`SRC-${idx + 1}`, {
      x: Math.max(12, w / 2 - 24),
      y: h / 2 - 6,
      size: 14,
      font,
      color: rgb(0.06, 0.14, 0.22),
    });
  });

  return await doc.save();
}

interface ExtractedPageText {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  fullText: string;
  items: Array<{ str: string; xPt: number; yPt: number; angleDeg: number }>;
}

async function extractPdfInfo(pdfBytes: Uint8Array): Promise<{
  numPages: number;
  pages: ExtractedPageText[];
}> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const pages: ExtractedPageText[] = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const vp = p.getViewport({ scale: 1 });
    const content = await p.getTextContent();
    const items: Array<{ str: string; xPt: number; yPt: number; angleDeg: number }> = [];

    for (const raw of content.items) {
      if (!('str' in raw) || !raw.str.trim()) continue;
      const tr = raw.transform;
      const angleRad = Math.atan2(tr[1], tr[0]);
      const angleDeg = ((Math.round((angleRad * 180) / Math.PI) % 360) + 360) % 360;
      items.push({
        str: raw.str.trim(),
        xPt: tr[4],
        yPt: tr[5],
        angleDeg,
      });
    }

    pages.push({
      pageNumber: i,
      widthPt: vp.width,
      heightPt: vp.height,
      fullText: items.map((it) => it.str).join(' '),
      items,
    });
  }

  await doc.cleanup();
  await loadingTask.destroy();
  return { numPages: doc.numPages, pages };
}

test('Phase 1A: Manual Portrait/Landscape paper orientation is strictly respected and mixed dimensions are detected', async () => {
  const mixedSrc = await createSamplePdf([
    { widthMm: 148, heightMm: 210 },
    { widthMm: 105, heightMm: 148 },
    { widthMm: 210, heightMm: 297 },
    { widthMm: 148, heightMm: 210 },
  ]);

  const metrics = await extractSourcePageMetrics(mixedSrc);
  const summary = detectSourceDimensionSummary(metrics);
  assert.ok(summary);
  assert.equal(summary.hasMixedDimensions, true);
  assert.equal(summary.distinctSizesMm.length, 3);

  // Manual Portrait on A5 + A4 MUST stay portrait (must NOT silently override to landscape)
  const simplePortrait: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
    applyFinishedSizeToAllPages: true,
    applyPaperSizeToAllSheets: true,
    applyOrientationToAllSheets: true,
  };
  const advPortrait: AdvancedConfig = {
    ...DEFAULT_ADVANCED_CONFIG,
    orientation: 'portrait',
  };
  const portraitRes = await generateImposedPdfWithPlan(mixedSrc, simplePortrait, advPortrait);
  assert.equal(portraitRes.plan.sheetOrientation, 'portrait');
  assert.equal(portraitRes.plan.paperOrientationSetting, 'portrait');
  assert.equal(portraitRes.plan.hasMixedSourceDimensions, true);
  assert.equal(portraitRes.plan.applyFinishedSizeToAllPages, true);

  // Manual Landscape on A6 + A4 MUST stay landscape
  const simpleLandscape: SimpleConfig = {
    ...simplePortrait,
    finalPageSize: 'A6',
    customPageSizeMm: { width: 105, height: 148 },
  };
  const advLandscape: AdvancedConfig = {
    ...DEFAULT_ADVANCED_CONFIG,
    orientation: 'landscape',
  };
  const landscapeRes = await generateImposedPdfWithPlan(mixedSrc, simpleLandscape, advLandscape);
  assert.equal(landscapeRes.plan.sheetOrientation, 'landscape');
  assert.equal(landscapeRes.plan.paperOrientationSetting, 'landscape');

  // Verify applyFinishedSizeToAllPages = false keeps smaller A6 page (page 2) at physical 105x148mm inside A5 cell instead of upscaling to fill A5
  const noNormSimple: SimpleConfig = {
    ...simplePortrait,
    applyFinishedSizeToAllPages: false,
  };
  const normOn = await generateImposedPdfWithPlan(mixedSrc, simplePortrait, DEFAULT_ADVANCED_CONFIG);
  const normOff = await generateImposedPdfWithPlan(mixedSrc, noNormSimple, DEFAULT_ADVANCED_CONFIG);
  const page2On = normOn.plan.sheets[0].backCells?.find((c) => c.sourcePageNumber === 2);
  const page2Off = normOff.plan.sheets[0].backCells?.find((c) => c.sourcePageNumber === 2);
  assert.ok(page2On && page2Off);
  assert.ok(
    page2On.placementPt.width > page2Off.placementPt.width + 20,
    `Normalized width (${page2On.placementPt.width}) should upscale A6->A5 while unnormalized (${page2Off.placementPt.width}) retains physical scale`
  );
});

test('Phase 1B/C/D: Print_Instructions.pdf and Complete Print Pack ZIP derive strictly from ComputedPlan across A5, A6, Single-Sided, Custom, and Odd Pages', async () => {
  const unicodeName = 'My — Journal × 2026 🚀.pdf';
  assert.equal(toWinAnsiSafe(unicodeName), 'My - Journal x 2026 ?.pdf');

  const scenarios: Array<{
    name: string;
    fileName: string;
    pages: Array<{ widthMm: number; heightMm: number }>;
    simple: SimpleConfig;
    advanced: AdvancedConfig;
    expectedFlipText: string;
  }> = [
    {
      name: 'A5 on A4 Landscape 2-up Double-Sided',
      fileName: unicodeName,
      pages: Array.from({ length: 8 }, () => ({ widthMm: 148, heightMm: 210 })),
      simple: {
        finalPageSize: 'A5',
        customPageSizeMm: { width: 148, height: 210 },
        printingPaper: 'A4',
        customPaperSizeMm: { width: 210, height: 297 },
        sidedness: 'double',
        applyFinishedSizeToAllPages: true,
        applyPaperSizeToAllSheets: true,
        applyOrientationToAllSheets: true,
      },
      advanced: DEFAULT_ADVANCED_CONFIG,
      expectedFlipText: 'FLIP ON SHORT EDGE',
    },
    {
      name: 'A6 on A4 Portrait 4-up Double-Sided (Odd 7 pages)',
      fileName: 'Planner_A6_7p.pdf',
      pages: Array.from({ length: 7 }, () => ({ widthMm: 105, heightMm: 148 })),
      simple: {
        finalPageSize: 'A6',
        customPageSizeMm: { width: 105, height: 148 },
        printingPaper: 'A4',
        customPaperSizeMm: { width: 210, height: 297 },
        sidedness: 'double',
        applyFinishedSizeToAllPages: true,
        applyPaperSizeToAllSheets: true,
        applyOrientationToAllSheets: true,
      },
      advanced: DEFAULT_ADVANCED_CONFIG,
      expectedFlipText: 'FLIP ON LONG EDGE',
    },
    {
      name: 'Single-sided Custom 85x98mm on US Letter',
      fileName: 'MiniCards_Single.pdf',
      pages: Array.from({ length: 9 }, () => ({ widthMm: 85, heightMm: 98 })),
      simple: {
        finalPageSize: 'custom',
        customPageSizeMm: { width: 85, height: 98 },
        printingPaper: 'custom',
        customPaperSizeMm: { width: 216, height: 279 },
        sidedness: 'single',
        applyFinishedSizeToAllPages: true,
        applyPaperSizeToAllSheets: true,
        applyOrientationToAllSheets: true,
      },
      advanced: DEFAULT_ADVANCED_CONFIG,
      expectedFlipText: 'SINGLE-SIDED PRINT ONLY',
    },
  ];

  for (const sc of scenarios) {
    const srcBytes = await createSamplePdf(sc.pages);
    const originalCopy = new Uint8Array(srcBytes);

    const { pdfBytes, plan } = await generateImposedPdfWithPlan(
      srcBytes,
      sc.simple,
      sc.advanced
    );
    const jobRefId = createJobReferenceId(sc.fileName, plan);
    assert.match(jobRefId, /^IMP-\d{8}-[A-Z0-9]{4}$/);

    const instructionsBytes = await generatePrintInstructionsPdf({
      fileName: sc.fileName,
      simpleConfig: sc.simple,
      plan,
      jobRefId,
      paperOrientationSetting: sc.advanced.orientation,
    });

    const parsedTicket = await extractPdfInfo(instructionsBytes);
    assert.equal(parsedTicket.numPages, 1, `${sc.name}: Print_Instructions.pdf must be exactly 1 page`);
    const page1 = parsedTicket.pages[0];
    // Ticket is always A4 Portrait
    assert.ok(Math.abs(page1.widthPt * PT_TO_MM - 210) <= 0.5);
    assert.ok(Math.abs(page1.heightPt * PT_TO_MM - 297) <= 0.5);

    const text = page1.fullText;
    assert.ok(text.includes(jobRefId), `${sc.name}: ticket includes Job Reference ID`);
    assert.ok(text.includes(`${plan.sourcePageCount} pages`), `${sc.name}: ticket includes source page count`);
    assert.ok(text.includes(`${plan.pdfSides} PDF sides`), `${sc.name}: ticket includes output PDF sides`);
    assert.ok(text.includes(`${plan.physicalSheets} sheet`), `${sc.name}: ticket includes physical sheet count`);
    assert.ok(text.includes(sc.expectedFlipText), `${sc.name}: ticket includes ${sc.expectedFlipText}`);
    assert.ok(text.includes('100% / Actual Size'), `${sc.name}: ticket specifies 100% scale`);
    assert.ok(text.includes('Disable Booklet Mode'), `${sc.name}: ticket warns to disable Booklet Mode`);
    assert.ok(
      text.includes(`${plan.stackPiles.length} ${plan.stackPiles.length === 1 ? 'stack' : 'stacks'}`),
      `${sc.name}: ticket includes exact stack count`
    );

    // Ensure no QR code matrix squares were drawn in the header band (total path ops remain small)
    const ticketDoc = await PDFDocument.load(instructionsBytes);
    const ticketStreamLen = ticketDoc.getPage(0).node.Contents()?.toString().length ?? 0;
    assert.ok(ticketStreamLen >= 0);
    // Count small rectangular path constructs in raw uncompressed stream via pdfjs operator list
    const pdfjsMod = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const opTask = pdfjsMod.getDocument({ data: new Uint8Array(instructionsBytes), verbosity: 0 });
    const opDoc = await opTask.promise;
    const opPage = await opDoc.getPage(1);
    const opList = await opPage.getOperatorList();
    let headerQrRectCount = 0;
    for (let k = 0; k < opList.fnArray.length; k++) {
      if (opList.fnArray[k] === pdfjsMod.OPS.constructPath) {
        const args = opList.argsArray[k];
        const coords = args?.[1];
        // Small QR module rectangles inside top header right quadrant (x > 480, y > 740, w < 5)
        if (coords && coords.length >= 4 && coords[0] > 480 && coords[1] > 740 && coords[2] < 5 && coords[3] < 5) {
          headerQrRectCount++;
        }
      }
    }
    await opDoc.cleanup();
    await opTask.destroy();
    assert.equal(headerQrRectCount, 0, `${sc.name}: header must contain zero QR module rectangles`);

    // Sheet 1 cell numbers in diagram must match plan.sheets[0]
    for (const cell of plan.sheets[0].frontCells) {
      if (cell.sourcePageNumber !== null) {
        assert.ok(text.includes(`p.${cell.sourcePageNumber}`), `${sc.name}: ticket diagram shows front p.${cell.sourcePageNumber}`);
      }
    }
    if (plan.sheets[0].backCells) {
      for (const cell of plan.sheets[0].backCells) {
        if (cell.sourcePageNumber !== null) {
          assert.ok(text.includes(`p.${cell.sourcePageNumber}`), `${sc.name}: ticket diagram shows back p.${cell.sourcePageNumber}`);
        }
      }
    }

    // Complete Print Pack ZIP contains exact imposed PDF + Print_Instructions.pdf
    const imposedFilename = buildDownloadFilename(sc.simple, plan);
    const zipBytes = await generateCompletePrintPackZip({
      imposedPdfBytes: pdfBytes,
      imposedFilename,
      instructionsPdfBytes: instructionsBytes,
      jobRefId,
    });
    assert.match(buildPrintPackZipFilename(jobRefId), /^ImposiaDoc_PrintShop_Pack_IMP-/);

    const loadedZip = await JSZip.loadAsync(zipBytes);
    const zipImposed = await loadedZip.file(imposedFilename)?.async('uint8array');
    const zipInstructions = await loadedZip.file(PRINT_INSTRUCTIONS_FILENAME)?.async('uint8array');
    assert.ok(zipImposed, `${sc.name}: ZIP must include ${imposedFilename}`);
    assert.ok(zipInstructions, `${sc.name}: ZIP must include ${PRINT_INSTRUCTIONS_FILENAME}`);
    assert.deepEqual(zipImposed, pdfBytes);
    assert.deepEqual(zipInstructions, instructionsBytes);

    // Original source PDF bytes remain completely unmodified
    assert.deepEqual(srcBytes, originalCopy);
  }
});

test('Phase 2: Duplex Test Sheet generator creates calibration PDFs with exact paper size, orientation, markers, and tumble rotation', async () => {
  const cases: Array<{
    label: string;
    paperWidthMm: number;
    paperHeightMm: number;
    sheetOrientation: 'portrait' | 'landscape';
    sidedness: 'double' | 'single';
    flipEdge: 'long-edge' | 'short-edge';
    expectedPages: number;
    expectedBackAngleDeg?: number;
  }> = [
    {
      label: 'A4 Portrait Long-Edge (Book turn, 0 deg back)',
      paperWidthMm: 210,
      paperHeightMm: 297,
      sheetOrientation: 'portrait',
      sidedness: 'double',
      flipEdge: 'long-edge',
      expectedPages: 2,
      expectedBackAngleDeg: 0,
    },
    {
      label: 'A4 Portrait Short-Edge (Tumble, 180 deg back)',
      paperWidthMm: 210,
      paperHeightMm: 297,
      sheetOrientation: 'portrait',
      sidedness: 'double',
      flipEdge: 'short-edge',
      expectedPages: 2,
      expectedBackAngleDeg: 180,
    },
    {
      label: 'A4 Landscape Short-Edge (Book turn, 0 deg back)',
      paperWidthMm: 297,
      paperHeightMm: 210,
      sheetOrientation: 'landscape',
      sidedness: 'double',
      flipEdge: 'short-edge',
      expectedPages: 2,
      expectedBackAngleDeg: 0,
    },
    {
      label: 'A4 Landscape Long-Edge (Tumble, 180 deg back)',
      paperWidthMm: 297,
      paperHeightMm: 210,
      sheetOrientation: 'landscape',
      sidedness: 'double',
      flipEdge: 'long-edge',
      expectedPages: 2,
      expectedBackAngleDeg: 180,
    },
    {
      label: 'Custom Paper Single-Sided (1 page alignment)',
      paperWidthMm: 216,
      paperHeightMm: 279,
      sheetOrientation: 'portrait',
      sidedness: 'single',
      flipEdge: 'long-edge',
      expectedPages: 1,
    },
  ];

  for (const c of cases) {
    const testBytes = await generateDuplexTestSheetPdf({
      paperWidthMm: c.paperWidthMm,
      paperHeightMm: c.paperHeightMm,
      sheetOrientation: c.sheetOrientation,
      sidedness: c.sidedness,
      flipEdge: c.flipEdge,
      paperLabel: c.label.includes('Custom') ? 'Custom' : 'A4',
      referenceNumber: '01',
    });

    const parsed = await extractPdfInfo(testBytes);
    assert.equal(parsed.numPages, c.expectedPages, `${c.label}: unexpected page count`);

    const front = parsed.pages[0];
    assert.ok(Math.abs(front.widthPt * PT_TO_MM - c.paperWidthMm) <= 0.5);
    assert.ok(Math.abs(front.heightPt * PT_TO_MM - c.paperHeightMm) <= 0.5);
    assert.ok(front.fullText.includes('FRONT'));
    assert.ok(front.fullText.includes('TOP'));
    assert.ok(front.fullText.includes('BOTTOM'));
    assert.ok(front.fullText.includes('LEFT'));
    assert.ok(front.fullText.includes('RIGHT'));
    assert.ok(front.fullText.includes('CENTER'));
    assert.ok(front.fullText.includes('01'));

    if (c.expectedPages === 2) {
      const back = parsed.pages[1];
      assert.ok(back.fullText.includes('BACK'));
      assert.ok(back.fullText.includes('01B'));
      assert.ok(back.fullText.includes('TOP'));
      const topItem = back.items.find((it) => it.str === 'TOP');
      assert.ok(topItem, `${c.label}: BACK must render TOP label`);
      assert.equal(
        topItem.angleDeg,
        c.expectedBackAngleDeg,
        `${c.label}: BACK TOP angle (${topItem.angleDeg}) should be ${c.expectedBackAngleDeg}`
      );
    }
  }

  // Verify createDuplexTestOptionsFromPlan syncs cleanly with ComputedPlan & filename helper
  const srcBytes = await createSamplePdf(
    Array.from({ length: 4 }, () => ({ widthMm: 148, heightMm: 210 }))
  );
  const simple: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
    applyFinishedSizeToAllPages: true,
    applyPaperSizeToAllSheets: true,
    applyOrientationToAllSheets: true,
  };
  const { plan } = await generateImposedPdfWithPlan(srcBytes, simple, DEFAULT_ADVANCED_CONFIG);
  const opts = createDuplexTestOptionsFromPlan(simple, plan);
  assert.equal(opts.sheetOrientation, 'landscape');
  assert.equal(opts.flipEdge, 'short-edge');
  assert.equal(opts.sidedness, 'double');
  assert.equal(
    buildDuplexTestFilename(opts),
    'ImposiaDoc_DuplexTest_A4_Landscape_ShortEdge.pdf'
  );
});
