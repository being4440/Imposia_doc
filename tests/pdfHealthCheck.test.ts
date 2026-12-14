import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  DEFAULT_ADVANCED_CONFIG,
  MM_TO_PT,
  generateImposedPdfWithPlan,
} from '../src/utils/impositionEngine';
import { validateImposedPdf } from '../src/utils/pdfValidation';
import { runPdfHealthCheck } from '../src/utils/pdfHealthCheck';
import { inspectPdfBuffer } from '../server/pdfInspector';
import type { SimpleConfig } from '../src/types/imposition';

const A5_CONFIG: SimpleConfig = {
  finalPageSize: 'A5',
  customPageSizeMm: { width: 148, height: 210 },
  printingPaper: 'A4',
  customPaperSizeMm: { width: 210, height: 297 },
  sidedness: 'double',
  applyFinishedSizeToAllPages: true,
  applyPaperSizeToAllSheets: true,
  applyOrientationToAllSheets: true,
};

test('Phase 3A: Healthy uniform A5 PDF passes Smart PDF Health Check with zero errors or warnings', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= 4; i++) {
    const w = 148 * MM_TO_PT;
    const h = 210 * MM_TO_PT;
    const p = doc.addPage([w, h]);
    p.drawText(`Chapter ${i} content safely inside margins`, {
      x: 42,
      y: h - 60,
      size: 12,
      font,
      color: rgb(0.06, 0.14, 0.22),
    });
  }
  const bytes = await doc.save();

  const report = await runPdfHealthCheck({
    pdfBytes: bytes,
    simpleConfig: A5_CONFIG,
    fileName: 'healthy-a5.pdf',
  });

  assert.equal(report.totalPagesInspected, 4);
  assert.equal(report.errorCount, 0);
  assert.equal(report.warningCount, 0);
  assert.equal(report.overallStatus, 'healthy');
  assert.deepEqual(report.blankPages, []);
  assert.deepEqual(report.mixedDimensionPages, []);
});

test('Phase 3B/C/E: Detects mixed dimensions, orientation inconsistencies, /Rotate metadata, blank pages, boundary clipping, scaling, and uncertainty notes', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Standard A4 portrait with normal margins
  const a4W = 210 * MM_TO_PT;
  const a4H = 297 * MM_TO_PT;
  const p1 = doc.addPage([a4W, a4H]);
  p1.drawText('Page 1 Normal Portrait A4', { x: 45, y: a4H - 60, size: 12, font });

  // Page 2: Standard A4 portrait with /Rotate 90 metadata (visual landscape vs raw portrait box)
  const p2 = doc.addPage([a4W, a4H]);
  p2.setRotation(degrees(90));
  p2.drawText('Page 2 Rotated 90 deg', { x: 60, y: 150, size: 12, font });

  // Page 3: Completely blank page
  doc.addPage([a4W, a4H]);

  // Page 4: Different dimensions (A5) + text very close to left/top boundary (2pt ~ 0.7mm)
  const a5W = 148 * MM_TO_PT;
  const a5H = 210 * MM_TO_PT;
  const p4 = doc.addPage([a5W, a5H]);
  p4.drawText('EDGE CLIPPING RISK', { x: 2, y: a5H - 8, size: 11, font });

  // Page 5: CropBox significantly smaller than MediaBox (visible trimmed size matches A4)
  const p5 = doc.addPage([a4W + 48, a4H + 48]);
  p5.setCropBox(24, 24, a4W, a4H);
  p5.drawText('Page 5 Cropped MediaBox', { x: 74, y: a4H - 46, size: 12, font });

  const pdfBytes = await doc.save();

  // Target A7 (74x105mm) forces heavy downscaling of A4 (~35%)
  const a7Config: SimpleConfig = {
    ...A5_CONFIG,
    finalPageSize: 'A7',
    customPageSizeMm: { width: 74, height: 105 },
  };

  const report = await runPdfHealthCheck({
    pdfBytes,
    simpleConfig: a7Config,
    fileName: 'complex-preflight.pdf',
  });

  assert.equal(report.totalPagesInspected, 5);
  assert.equal(report.overallStatus, 'warning');
  assert.deepEqual(report.blankPages, [3]);
  assert.deepEqual(report.mixedDimensionPages, [2, 4]);
  assert.deepEqual(report.orientationInconsistencyPages, [2]);
  assert.equal(report.rotatedPages.length, 1);
  assert.equal(report.rotatedPages[0].pageNumber, 2);
  assert.equal(report.rotatedPages[0].rotationDeg, 90);
  assert.equal(report.rotatedPages[0].rawOrientation, 'portrait');
  assert.equal(report.rotatedPages[0].effectiveOrientation, 'landscape');

  const categories = new Set(report.issues.map((i) => i.category));
  assert.ok(categories.has('mixed-dimensions'));
  assert.ok(categories.has('orientation-inconsistency'));
  assert.ok(categories.has('rotation-metadata'));
  assert.ok(categories.has('blank-pages'));
  assert.ok(categories.has('margins-boundary'));
  assert.ok(categories.has('potential-clipping'));
  assert.ok(categories.has('scaling-required'));
  assert.ok(report.uncertaintyNotes.length >= 1);

  // Verify backend inspectPdfBuffer also reports blank_pages & rotated_pages_detail cleanly
  const backendRes = await inspectPdfBuffer(pdfBytes, 'complex-preflight.pdf');
  assert.deepEqual(backendRes.blank_pages, [3]);
  assert.equal(backendRes.rotated_pages_detail?.length, 1);
  assert.equal(backendRes.rotated_pages_detail?.[0].raw_orientation, 'portrait');
  assert.equal(backendRes.rotated_pages_detail?.[0].effective_orientation, 'landscape');
});

test('Phase 3A.9: Detects low-resolution raster PNG image when printed DPI drops below 150 DPI', async () => {
  // Build a tiny valid 40x40 PNG (RGB) so PDF-lib embeds a real raster Image XObject
  const w = 40;
  const h = 40;
  const rawScanlines = Buffer.alloc((w * 3 + 1) * h, 180);
  for (let y = 0; y < h; y++) rawScanlines[y * (w * 3 + 1)] = 0; // filter type 0
  const idatData = zlib.deflateSync(rawScanlines);

  function crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const pngBytes = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idatData),
    chunk('IEND', Buffer.alloc(0)),
  ]);

  const doc = await PDFDocument.create();
  const img = await doc.embedPng(pngBytes);
  const pageW = 148 * MM_TO_PT;
  const pageH = 210 * MM_TO_PT;
  const page = doc.addPage([pageW, pageH]);
  // Stretch 40x40 px image across ~3 inches (216 pt -> ~13 DPI!)
  page.drawImage(img, { x: 40, y: 120, width: 216, height: 216 });
  const bytes = await doc.save();

  const report = await runPdfHealthCheck({
    pdfBytes: bytes,
    simpleConfig: A5_CONFIG,
    fileName: 'low-res.pdf',
  });

  const lowResIssue = report.issues.find((i) => i.category === 'low-res-images');
  assert.ok(lowResIssue, 'Should warn about low-resolution raster image (<150 DPI)');
  assert.equal(lowResIssue.severity, 'warning');
  assert.deepEqual(lowResIssue.affectedPages, [1]);
  assert.ok(lowResIssue.uncertaintyNote);
});

test('Phase 3D: Encrypted or malformed PDFs return error severity without password prompt, and blank page removal preserves original bytes', async () => {
  // Corrupt bytes
  const corruptReport = await runPdfHealthCheck({
    pdfBytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x00]),
    simpleConfig: A5_CONFIG,
  });
  assert.equal(corruptReport.overallStatus, 'error');
  assert.equal(corruptReport.errorCount, 1);

  // Encrypted PDF dictionary simulation
  const baseDoc = await PDFDocument.create();
  const font = await baseDoc.embedFont(StandardFonts.Helvetica);
  baseDoc.addPage([148 * MM_TO_PT, 210 * MM_TO_PT]).drawText('Secret', { x: 30, y: 300, size: 12, font });
  const raw = Buffer.from(await baseDoc.save({ useObjectStreams: false })).toString('latin1');
  const xrefIdx = raw.indexOf('xref');
  const obj99 =
    '99 0 obj\n<< /Filter /Standard /V 2 /R 3 /O (0123456789abcdef0123456789abcdef) /U (0123456789abcdef0123456789abcdef) /P -4 >>\nendobj\n\n';
  const encPdfStr = (raw.slice(0, xrefIdx) + obj99 + raw.slice(xrefIdx))
    .replace(
      /trailer\s*<<([\s\S]*?)>>/,
      (_match, inner: string) => `trailer\n<<${inner}/Encrypt 99 0 R\n>>`
    )
    .replace(
      /startxref\s*(\d+)/,
      (_match, offset: string) => `startxref\n${Number(offset) + obj99.length}`
    );
  const encReport = await runPdfHealthCheck({
    pdfBytes: new Uint8Array(Buffer.from(encPdfStr, 'latin1')),
    simpleConfig: A5_CONFIG,
  });
  assert.equal(encReport.overallStatus, 'error');
  assert.match(encReport.issues[0].message, /password|encrypted/i);

  // User-approved blank page exclusion excludes blank page cleanly & preserves original PDF
  const docWithBlank = await PDFDocument.create();
  const f = await docWithBlank.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= 5; i++) {
    const pg = docWithBlank.addPage([148 * MM_TO_PT, 210 * MM_TO_PT]);
    if (i !== 3) {
      pg.drawText(`PAGE ${i}`, { x: 50, y: 300, size: 14, font: f });
    }
  }
  const origBytes = await docWithBlank.save();
  const origSnapshot = new Uint8Array(origBytes);

  const health = await runPdfHealthCheck({ pdfBytes: origBytes, simpleConfig: A5_CONFIG });
  assert.deepEqual(health.blankPages, [3]);

  const { pdfBytes: outBytes, plan } = await generateImposedPdfWithPlan(
    origBytes,
    A5_CONFIG,
    DEFAULT_ADVANCED_CONFIG,
    { excludedPages: [3] }
  );
  assert.equal(plan.finalPageCount, 4);
  assert.deepEqual(plan.activeSourcePages, [1, 2, 4, 5]);
  assert.deepEqual(plan.excludedSourcePages, [3]);

  const val = await validateImposedPdf(outBytes, plan);
  assert.equal(val.overallStatus, 'ready');
  assert.deepEqual(origBytes, origSnapshot, 'Original PDF bytes must remain untouched');
});
