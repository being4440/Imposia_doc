import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  DEFAULT_ADVANCED_CONFIG,
  MM_TO_PT,
  PT_TO_MM,
  generateImposedPdfWithPlan,
} from '../src/utils/impositionEngine';
import type { AdvancedConfig, ComputedPlan, SimpleConfig } from '../src/types/imposition';

const PALETTE = [
  rgb(0.85, 0.2, 0.2),
  rgb(0.1, 0.55, 0.85),
  rgb(0.12, 0.65, 0.35),
  rgb(0.78, 0.45, 0.08),
  rgb(0.52, 0.25, 0.78),
  rgb(0.05, 0.58, 0.62),
  rgb(0.75, 0.18, 0.52),
  rgb(0.22, 0.32, 0.58),
];

async function createDiagnosticTestPdf(
  specs: Array<{
    widthMm: number;
    heightMm: number;
    rotateCW?: number;
    blank?: boolean;
    cropInsetMm?: number;
  }>
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  specs.forEach((spec, idx) => {
    const w = spec.widthMm * MM_TO_PT;
    const h = spec.heightMm * MM_TO_PT;
    const page = doc.addPage([w, h]);

    if (spec.rotateCW) {
      page.setRotation(degrees(spec.rotateCW));
    }

    if (spec.cropInsetMm) {
      const inset = spec.cropInsetMm * MM_TO_PT;
      page.setCropBox(inset, inset, w - inset * 2, h - inset * 2);
    }

    if (spec.blank) {
      return;
    }

    const pageNum = idx + 1;
    const color = PALETTE[idx % PALETTE.length];

    // Colored border & corner markers
    page.drawRectangle({
      x: 6,
      y: 6,
      width: w - 12,
      height: h - 12,
      borderColor: color,
      borderWidth: 3,
    });

    page.drawText('TL', { x: 12, y: h - 22, size: 10, font: fontBold, color });
    page.drawText('TR', { x: w - 28, y: h - 22, size: 10, font: fontBold, color });
    page.drawText('BL', { x: 12, y: 12, size: 10, font: fontBold, color });
    page.drawText('BR', { x: w - 28, y: 12, size: 10, font: fontBold, color });

    // Large centered page number identifier
    page.drawText(`PAGE ${pageNum}`, {
      x: Math.max(16, w / 2 - 36),
      y: h / 2 - 8,
      size: 18,
      font: fontBold,
      color,
    });
  });

  return await doc.save();
}

interface ExtractedTextBox {
  text: string;
  xPt: number;
  yPt: number;
  angleDeg: number;
}

async function extractGeneratedPdfPagesText(pdfBytes: Uint8Array): Promise<
  Array<{
    pageIndex: number;
    widthPt: number;
    heightPt: number;
    items: ExtractedTextBox[];
  }>
> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(pdfBytes), verbosity: 0 });
  const doc = await loadingTask.promise;

  const pagesOut: Array<{
    pageIndex: number;
    widthPt: number;
    heightPt: number;
    items: ExtractedTextBox[];
  }> = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const pageRotateCW = ((Math.round(page.rotate ?? 0) % 360) + 360) % 360;
    const textContent = await page.getTextContent();
    const items: ExtractedTextBox[] = [];

    for (const rawItem of textContent.items) {
      if (!('str' in rawItem) || !rawItem.str.trim()) continue;
      const tr = rawItem.transform; // [a, b, c, d, tx, ty]
      const rawAngleRad = Math.atan2(tr[1], tr[0]);
      const rawAngleDeg = ((Math.round((rawAngleRad * 180) / Math.PI) % 360) + 360) % 360;
      const visualAngleDeg = ((rawAngleDeg - pageRotateCW) % 360 + 360) % 360;
      items.push({
        text: rawItem.str.trim(),
        xPt: tr[4],
        yPt: tr[5],
        angleDeg: visualAngleDeg,
      });
    }

    pagesOut.push({
      pageIndex: i,
      widthPt: vp.width,
      heightPt: vp.height,
      items,
    });
  }

  await doc.cleanup();
  await loadingTask.destroy();
  return pagesOut;
}

function assertCellGeometryInsideSheet(plan: ComputedPlan) {
  const allCells = plan.sheets.flatMap((s) => [
    ...s.frontCells,
    ...(s.backCells ?? []),
  ]);

  for (const cell of allCells) {
    if (cell.sourcePageNumber === null) continue;
    assert.ok(cell.placementPt.x >= -0.5, `X below 0: ${cell.placementPt.x}`);
    assert.ok(cell.placementPt.y >= -0.5, `Y below 0: ${cell.placementPt.y}`);
    assert.ok(
      cell.placementPt.x + cell.placementPt.width <= plan.sheetWidthPt + 0.5,
      `Right edge exceeds sheet: ${cell.placementPt.x + cell.placementPt.width} > ${plan.sheetWidthPt}`
    );
    assert.ok(
      cell.placementPt.y + cell.placementPt.height <= plan.sheetHeightPt + 0.5,
      `Top edge exceeds sheet: ${cell.placementPt.y + cell.placementPt.height} > ${plan.sheetHeightPt}`
    );
  }

  // Verify no two cells on the same side overlap
  for (const sheet of plan.sheets) {
    for (const sideCells of [sheet.frontCells, sheet.backCells ?? []]) {
      for (let i = 0; i < sideCells.length; i++) {
        for (let j = i + 1; j < sideCells.length; j++) {
          const a = sideCells[i].placementPt;
          const b = sideCells[j].placementPt;
          if (sideCells[i].sourcePageNumber === null || sideCells[j].sourcePageNumber === null) {
            continue;
          }
          const overlapX = a.x < b.x + b.width - 0.5 && a.x + a.width > b.x + 0.5;
          const overlapY = a.y < b.y + b.height - 0.5 && a.y + a.height > b.y + 0.5;
          assert.equal(overlapX && overlapY, false, 'Cells must not overlap');
        }
      }
    }
  }
}

function findPageLabelsInSide(
  items: ExtractedTextBox[],
  sheetWidthPt: number,
  sheetHeightPt: number,
  cols: number,
  rows: number
): Map<string, number> {
  const map = new Map<string, number>();
  const colW = sheetWidthPt / cols;
  const rowH = sheetHeightPt / rows;

  for (const item of items) {
    const match = /^PAGE (\d+)$/.exec(item.text);
    if (!match) continue;
    const pageNum = Number(match[1]);
    const col = Math.min(cols - 1, Math.max(0, Math.floor(item.xPt / colW)));
    // PDF y origin is bottom-left, row 0 is top
    const row = Math.min(rows - 1, Math.max(0, rows - 1 - Math.floor(item.yPt / rowH)));
    map.set(`${row}-${col}`, pageNum);
  }
  return map;
}

test('1. Test A: A5 on A4, 2-up duplex (8 pages -> exact front/back positions and 1..8 pairing)', async () => {
  const srcBytes = await createDiagnosticTestPdf(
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

  assert.equal(plan.sheetOrientation, 'landscape');
  assert.equal(plan.cols, 2);
  assert.equal(plan.rows, 1);
  assert.equal(plan.duplexFlip, 'short-edge');
  assert.equal(plan.physicalSheets, 2);
  assert.equal(plan.pdfSides, 4);
  assertCellGeometryInsideSheet(plan);

  const outDoc = await PDFDocument.load(pdfBytes);
  assert.equal(outDoc.getPageCount(), 4);

  const extracted = await extractGeneratedPdfPagesText(pdfBytes);
  assert.equal(extracted.length, 4);
  assert.ok(Math.abs(extracted[0].widthPt * PT_TO_MM - 297) <= 0.5);
  assert.ok(Math.abs(extracted[0].heightPt * PT_TO_MM - 210) <= 0.5);

  // Sheet 1 Front: Left=1, Right=3
  const s1Front = findPageLabelsInSide(extracted[0].items, extracted[0].widthPt, extracted[0].heightPt, 2, 1);
  assert.equal(s1Front.get('0-0'), 1);
  assert.equal(s1Front.get('0-1'), 3);

  // Sheet 1 Back: Left=4, Right=2
  const s1Back = findPageLabelsInSide(extracted[1].items, extracted[1].widthPt, extracted[1].heightPt, 2, 1);
  assert.equal(s1Back.get('0-0'), 4);
  assert.equal(s1Back.get('0-1'), 2);

  // Sheet 2 Front: Left=5, Right=7
  const s2Front = findPageLabelsInSide(extracted[2].items, extracted[2].widthPt, extracted[2].heightPt, 2, 1);
  assert.equal(s2Front.get('0-0'), 5);
  assert.equal(s2Front.get('0-1'), 7);

  // Sheet 2 Back: Left=8, Right=6
  const s2Back = findPageLabelsInSide(extracted[3].items, extracted[3].widthPt, extracted[3].heightPt, 2, 1);
  assert.equal(s2Back.get('0-0'), 8);
  assert.equal(s2Back.get('0-1'), 6);
});

test('2. Test B: A6 on A4, 4-up duplex (8 pages -> exact 2x2 front/back positions and 1/2, 3/4, 5/6, 7/8 pairing)', async () => {
  const srcBytes = await createDiagnosticTestPdf(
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

  assert.equal(plan.sheetOrientation, 'portrait');
  assert.equal(plan.cols, 2);
  assert.equal(plan.rows, 2);
  assert.equal(plan.duplexFlip, 'long-edge');
  assert.equal(plan.physicalSheets, 1);
  assert.equal(plan.pdfSides, 2);
  assertCellGeometryInsideSheet(plan);

  const extracted = await extractGeneratedPdfPagesText(pdfBytes);
  assert.equal(extracted.length, 2);
  assert.ok(Math.abs(extracted[0].widthPt * PT_TO_MM - 210) <= 0.5);
  assert.ok(Math.abs(extracted[0].heightPt * PT_TO_MM - 297) <= 0.5);

  // Front: TL=1, TR=3, BL=5, BR=7
  const front = findPageLabelsInSide(extracted[0].items, extracted[0].widthPt, extracted[0].heightPt, 2, 2);
  assert.equal(front.get('0-0'), 1);
  assert.equal(front.get('0-1'), 3);
  assert.equal(front.get('1-0'), 5);
  assert.equal(front.get('1-1'), 7);

  // Back: TL=4, TR=2, BL=8, BR=6
  const back = findPageLabelsInSide(extracted[1].items, extracted[1].widthPt, extracted[1].heightPt, 2, 2);
  assert.equal(back.get('0-0'), 4);
  assert.equal(back.get('0-1'), 2);
  assert.equal(back.get('1-0'), 8);
  assert.equal(back.get('1-1'), 6);
});

test('3. A5 on A4, single-sided (8 pages -> 4 sheets [1,2], [3,4], [5,6], [7,8])', async () => {
  const srcBytes = await createDiagnosticTestPdf(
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

  assert.equal(plan.physicalSheets, 4);
  assert.equal(plan.pdfSides, 4);
  assert.equal(plan.duplexFlip, 'none');

  const extracted = await extractGeneratedPdfPagesText(pdfBytes);
  assert.equal(extracted.length, 4);

  for (let s = 0; s < 4; s++) {
    const map = findPageLabelsInSide(extracted[s].items, extracted[s].widthPt, extracted[s].heightPt, 2, 1);
    assert.equal(map.get('0-0'), s * 2 + 1);
    assert.equal(map.get('0-1'), s * 2 + 2);
  }
});

test('4. A6 on A4, single-sided (8 pages -> 2 sheets [1,2,3,4], [5,6,7,8])', async () => {
  const srcBytes = await createDiagnosticTestPdf(
    Array.from({ length: 8 }, () => ({ widthMm: 105, heightMm: 148 }))
  );

  const simple: SimpleConfig = {
    finalPageSize: 'A6',
    customPageSizeMm: { width: 105, height: 148 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'single',
  };

  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    simple,
    DEFAULT_ADVANCED_CONFIG
  );

  assert.equal(plan.physicalSheets, 2);
  const extracted = await extractGeneratedPdfPagesText(pdfBytes);
  assert.equal(extracted.length, 2);

  const s1 = findPageLabelsInSide(extracted[0].items, extracted[0].widthPt, extracted[0].heightPt, 2, 2);
  assert.deepEqual([s1.get('0-0'), s1.get('0-1'), s1.get('1-0'), s1.get('1-1')], [1, 2, 3, 4]);

  const s2 = findPageLabelsInSide(extracted[1].items, extracted[1].widthPt, extracted[1].heightPt, 2, 2);
  assert.deepEqual([s2.get('0-0'), s2.get('0-1'), s2.get('1-0'), s2.get('1-1')], [5, 6, 7, 8]);
});

test('5 & 6. Non-divisible, odd, and even source page counts handle blanks with zero missing/duplicate pages', async () => {
  for (const count of [1, 3, 5, 6, 7, 13]) {
    const srcBytes = await createDiagnosticTestPdf(
      Array.from({ length: count }, () => ({ widthMm: 105, heightMm: 148 }))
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
    assertCellGeometryInsideSheet(plan);

    const extracted = await extractGeneratedPdfPagesText(pdfBytes);
    const seen = new Set<number>();
    const allOccurrences: number[] = [];

    for (const page of extracted) {
      for (const item of page.items) {
        const m = /^PAGE (\d+)$/.exec(item.text);
        if (m) {
          const num = Number(m[1]);
          seen.add(num);
          allOccurrences.push(num);
        }
      }
    }

    assert.equal(allOccurrences.length, count, `Count ${count}: no duplicates or missing pages`);
    assert.equal(seen.size, count);
    for (let p = 1; p <= count; p++) {
      assert.ok(seen.has(p), `Missing page ${p} for count=${count}`);
    }
  }
});

test('7. Portrait, landscape, and /Rotate 90/180/270 source pages + blank source pages embed with exact visual orientation and zero clipping', async () => {
  // Build source PDF including a scanned-style page (raw text rotated 90° CCW + /Rotate 90° CW -> visually upright 0°)
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const addPageWithText = (
    wMm: number,
    hMm: number,
    pageNum: number,
    rotateCW = 0,
    textRotateCCW = 0,
    cropInsetMm = 0,
    blank = false
  ) => {
    const w = wMm * MM_TO_PT;
    const h = hMm * MM_TO_PT;
    const page = doc.addPage([w, h]);
    if (rotateCW) page.setRotation(degrees(rotateCW));
    if (cropInsetMm) {
      const inset = cropInsetMm * MM_TO_PT;
      page.setCropBox(inset, inset, w - inset * 2, h - inset * 2);
    }
    if (!blank) {
      page.drawText(`PAGE ${pageNum}`, {
        x: w / 2,
        y: h / 2,
        size: 16,
        font: fontBold,
        rotate: degrees(textRotateCCW),
      });
    }
  };

  addPageWithText(148, 210, 1, 0, 0); // 1: standard portrait upright (0°)
  addPageWithText(210, 148, 2, 90, 90); // 2: scanned landscape + /Rotate 90° CW -> visually upright (0°)
  addPageWithText(148, 210, 3, 180, 180); // 3: upside-down + /Rotate 180° -> visually upright (0°)
  addPageWithText(210, 148, 4, 270, 270); // 4: /Rotate 270° -> visually upright (0°)
  addPageWithText(210, 148, 5, 0, 0); // 5: true landscape (0°)
  addPageWithText(148, 210, 6, 0, 0, 0, true); // 6: blank page (no /Contents)
  addPageWithText(168, 230, 7, 0, 0, 10); // 7: trimmed via CropBox (0°)
  addPageWithText(148, 210, 8, 90, 0); // 8: raw 0° + /Rotate 90° CW -> visually 270° in viewer

  const srcBytes = await doc.save();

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

  assertCellGeometryInsideSheet(plan);
  const srcExtracted = await extractGeneratedPdfPagesText(srcBytes);
  const outExtracted = await extractGeneratedPdfPagesText(pdfBytes);

  const srcAngles = new Map<number, number>();
  srcExtracted.forEach((p) =>
    p.items.forEach((it) => {
      const m = /^PAGE (\d+)$/.exec(it.text);
      if (m) srcAngles.set(Number(m[1]), it.angleDeg);
    })
  );

  const outAngles = new Map<number, number>();
  outExtracted.forEach((p) =>
    p.items.forEach((it) => {
      const m = /^PAGE (\d+)$/.exec(it.text);
      if (m) outAngles.set(Number(m[1]), it.angleDeg);
    })
  );

  for (const num of [1, 2, 3, 4, 5, 7, 8]) {
    assert.equal(
      outAngles.get(num),
      srcAngles.get(num),
      `PAGE ${num} output visual angle (${outAngles.get(num)}°) must match source viewer angle (${srcAngles.get(num)}°)`
    );
  }
  assert.equal(outAngles.get(2), 0);
  assert.equal(outAngles.get(3), 0);
  assert.equal(outAngles.get(4), 0);
});

test('8. Custom page dimensions (100x130mm on US Letter 216x279mm)', async () => {
  const srcBytes = await createDiagnosticTestPdf(
    Array.from({ length: 8 }, () => ({ widthMm: 100, heightMm: 130 }))
  );

  const simple: SimpleConfig = {
    finalPageSize: 'custom',
    customPageSizeMm: { width: 100, height: 130 },
    printingPaper: 'custom',
    customPaperSizeMm: { width: 216, height: 279 },
    sidedness: 'double',
  };

  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    simple,
    DEFAULT_ADVANCED_CONFIG
  );

  assert.equal(plan.cols, 2);
  assert.equal(plan.rows, 2);
  assertCellGeometryInsideSheet(plan);

  const extracted = await extractGeneratedPdfPagesText(pdfBytes);
  assert.equal(extracted.length, 2);
  assert.ok(Math.abs(extracted[0].widthPt * PT_TO_MM - 216) <= 0.5);
  assert.ok(Math.abs(extracted[0].heightPt * PT_TO_MM - 279) <= 0.5);
});

test('9. Different / mixed source page sizes scale cleanly inside their cells', async () => {
  const srcBytes = await createDiagnosticTestPdf([
    { widthMm: 105, heightMm: 148 },
    { widthMm: 210, heightMm: 297 },
    { widthMm: 297, heightMm: 210 },
    { widthMm: 148, heightMm: 210 },
  ]);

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

  assertCellGeometryInsideSheet(plan);
  const extracted = await extractGeneratedPdfPagesText(pdfBytes);
  assert.equal(extracted.length, 2);
  const found = new Set<number>();
  extracted.forEach((p) =>
    p.items.forEach((it) => {
      const m = /^PAGE (\d+)$/.exec(it.text);
      if (m) found.add(Number(m[1]));
    })
  );
  assert.deepEqual([...found].sort((a, b) => a - b), [1, 2, 3, 4]);
});

test('10. Long-edge vs short-edge duplex settings apply mirror vs 180-degree tumble transformation accurately', async () => {
  const srcBytes = await createDiagnosticTestPdf(
    Array.from({ length: 4 }, () => ({ widthMm: 148, heightMm: 210 }))
  );

  const simple: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };

  // Landscape A4 + Short Edge (book turn): Back Left = 4 (0°), Back Right = 2 (0°)
  const shortEdgeCfg: AdvancedConfig = {
    ...DEFAULT_ADVANCED_CONFIG,
    flipEdge: 'short-edge',
  };
  const shortRes = await generateImposedPdfWithPlan(srcBytes, simple, shortEdgeCfg);
  assert.equal(shortRes.plan.isTumbleFlip, false);
  const shortExt = await extractGeneratedPdfPagesText(shortRes.pdfBytes);
  const shortBack = findPageLabelsInSide(shortExt[1].items, shortExt[1].widthPt, shortExt[1].heightPt, 2, 1);
  assert.equal(shortBack.get('0-0'), 4);
  assert.equal(shortBack.get('0-1'), 2);
  const shortBackAngle = shortExt[1].items.find((i) => i.text === 'PAGE 2')?.angleDeg;
  assert.equal(shortBackAngle, 0);

  // Landscape A4 + Long Edge (tumble vertical): Back Left = 2 (180°), Back Right = 4 (180°)
  const longEdgeCfg: AdvancedConfig = {
    ...DEFAULT_ADVANCED_CONFIG,
    flipEdge: 'long-edge',
  };
  const longRes = await generateImposedPdfWithPlan(srcBytes, simple, longEdgeCfg);
  assert.equal(longRes.plan.isTumbleFlip, true);
  const longExt = await extractGeneratedPdfPagesText(longRes.pdfBytes);
  const longBack = findPageLabelsInSide(longExt[1].items, longExt[1].widthPt, longExt[1].heightPt, 2, 1);
  assert.equal(longBack.get('0-0'), 2);
  assert.equal(longBack.get('0-1'), 4);
  const longBackAngle = longExt[1].items.find((i) => i.text === 'PAGE 2')?.angleDeg;
  assert.equal(longBackAngle, 180);
});
