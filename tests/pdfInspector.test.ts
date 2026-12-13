import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import express from 'express';
import { PDFDocument, degrees } from 'pdf-lib';
import {
  PdfInspectionError,
  getConfiguredLimits,
  inspectPdfBuffer,
} from '../server/pdfInspector';
import pdfRoutes, { createPdfRouter } from '../server/routes/pdfRoutes';
import {
  MAX_PDF_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_MB,
  validatePdfFileBeforeUpload,
} from '../src/utils/uploadValidation';

const MM_TO_PT = 72 / 25.4;

async function makeSinglePagePdf(widthMm: number, heightMm: number, rotateDeg = 0) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([widthMm * MM_TO_PT, heightMm * MM_TO_PT]);
  if (rotateDeg !== 0) {
    page.setRotation(degrees(rotateDeg));
  }
  return await doc.save();
}

async function makeSyntheticEncryptedPdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([148 * MM_TO_PT, 210 * MM_TO_PT]);
  const baseBytes = await doc.save({ useObjectStreams: false });
  const text = Buffer.from(baseBytes).toString('latin1');
  const xrefIdx = text.indexOf('xref');
  assert.ok(xrefIdx > 0, 'Expected xref section');
  const obj99 =
    '99 0 obj\n<< /Filter /Standard /V 2 /R 3 /O (0123456789abcdef0123456789abcdef) /U (0123456789abcdef0123456789abcdef) /P -4 >>\nendobj\n\n';
  const patched = (text.slice(0, xrefIdx) + obj99 + text.slice(xrefIdx))
    .replace(
      /trailer\s*<<([\s\S]*?)>>/,
      (_match, inner: string) => `trailer\n<<${inner}/Encrypt 99 0 R\n>>`
    )
    .replace(
      /startxref\s*(\d+)/,
      (_match, offset: string) => `startxref\n${Number(offset) + obj99.length}`
    );
  assert.ok(patched.includes('/Encrypt 99 0 R'), 'Expected /Encrypt trailer entry');
  return new Uint8Array(Buffer.from(patched, 'latin1'));
}

test('inspects a portrait A4 PDF accurately in points and millimetres', async () => {
  const bytes = await makeSinglePagePdf(210, 297);
  const result = await inspectPdfBuffer(bytes, 'portrait-a4.pdf');

  assert.equal(result.file_name, 'portrait-a4.pdf');
  assert.equal(result.page_count, 1);
  assert.equal(result.dominant_orientation, 'portrait');
  assert.equal(result.has_mixed_dimensions, false);
  assert.equal(result.has_rotated_pages, false);
  assert.ok(Math.abs(result.primary_width_mm - 210) <= 0.2);
  assert.ok(Math.abs(result.primary_height_mm - 297) <= 0.2);
  assert.ok(Math.abs(result.primary_width_pt - 595.28) <= 0.5);
  assert.equal(result.pages[0].media_box.width_pt, result.pages[0].crop_box.width_pt);
});

test('inspects a landscape PDF accurately', async () => {
  const bytes = await makeSinglePagePdf(297, 210);
  const result = await inspectPdfBuffer(bytes, 'landscape-a4.pdf');

  assert.equal(result.dominant_orientation, 'landscape');
  assert.equal(result.landscape_count, 1);
  assert.equal(result.portrait_count, 0);
  assert.ok(Math.abs(result.primary_width_mm - 297) <= 0.2);
  assert.ok(Math.abs(result.primary_height_mm - 210) <= 0.2);
});

test('detects rotated pages (90, 180, 270) and computes effective orientation', async () => {
  const doc = await PDFDocument.create();
  // Page 1: portrait dimensions rotated 90 deg -> visually landscape
  const p1 = doc.addPage([148 * MM_TO_PT, 210 * MM_TO_PT]);
  p1.setRotation(degrees(90));
  // Page 2: portrait rotated 180 deg -> visually portrait
  const p2 = doc.addPage([148 * MM_TO_PT, 210 * MM_TO_PT]);
  p2.setRotation(degrees(180));
  // Page 3: landscape rotated 270 deg -> visually portrait
  const p3 = doc.addPage([210 * MM_TO_PT, 148 * MM_TO_PT]);
  p3.setRotation(degrees(270));

  const bytes = await doc.save();
  const result = await inspectPdfBuffer(bytes, 'rotated.pdf');

  assert.equal(result.page_count, 3);
  assert.equal(result.has_rotated_pages, true);
  assert.equal(result.pages[0].rotation, 90);
  assert.equal(result.pages[0].orientation, 'landscape');
  assert.equal(result.pages[1].rotation, 180);
  assert.equal(result.pages[1].orientation, 'portrait');
  assert.equal(result.pages[2].rotation, 270);
  assert.equal(result.pages[2].orientation, 'portrait');
});

test('detects mixed-size multi-page PDF and builds warning', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([148 * MM_TO_PT, 210 * MM_TO_PT]); // A5 portrait
  doc.addPage([210 * MM_TO_PT, 297 * MM_TO_PT]); // A4 portrait
  doc.addPage([297 * MM_TO_PT, 210 * MM_TO_PT]); // A4 landscape
  const bytes = await doc.save();

  const result = await inspectPdfBuffer(bytes, 'mixed-multi.pdf');
  assert.equal(result.page_count, 3);
  assert.equal(result.has_mixed_dimensions, true);
  assert.equal(result.dominant_orientation, 'mixed');
  assert.equal(result.portrait_count, 2);
  assert.equal(result.landscape_count, 1);
  assert.equal(result.distinct_sizes.length, 3);
  assert.ok(result.mixed_size_warning?.includes('3 different page sizes'));
});

test('extracts distinct MediaBox and CropBox values', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([210 * MM_TO_PT, 297 * MM_TO_PT]);
  page.setCropBox(10 * MM_TO_PT, 10 * MM_TO_PT, 190 * MM_TO_PT, 277 * MM_TO_PT);
  const bytes = await doc.save();

  const result = await inspectPdfBuffer(bytes, 'cropped.pdf');
  assert.ok(Math.abs(result.pages[0].media_box.width_mm - 210) <= 0.2);
  assert.ok(Math.abs(result.pages[0].crop_box.width_mm - 190) <= 0.2);
  assert.ok(Math.abs(result.pages[0].width_mm - 190) <= 0.2);
});

test('enforces 100 MB default upload limit on backend and frontend validation', () => {
  const serverLimits = getConfiguredLimits();
  assert.equal(serverLimits.max_file_size_mb, 100);
  assert.equal(serverLimits.max_file_size_bytes, 100 * 1024 * 1024);
  assert.equal(MAX_PDF_UPLOAD_MB, 100);
  assert.equal(MAX_PDF_UPLOAD_BYTES, 100 * 1024 * 1024);

  const validCheck = validatePdfFileBeforeUpload({
    name: 'planner.pdf',
    size: 99 * 1024 * 1024,
    type: 'application/pdf',
  });
  assert.deepEqual(validCheck, { ok: true });

  const exactLimitCheck = validatePdfFileBeforeUpload({
    name: 'exact-100mb.pdf',
    size: MAX_PDF_UPLOAD_BYTES,
    type: 'application/pdf',
  });
  assert.deepEqual(exactLimitCheck, { ok: true });

  const oversizedCheck = validatePdfFileBeforeUpload({
    name: 'huge-manual.pdf',
    size: MAX_PDF_UPLOAD_BYTES + 1,
    type: 'application/pdf',
  });
  assert.equal(oversizedCheck.ok, false);
  if (oversizedCheck.ok === false) {
    assert.equal(oversizedCheck.code, 'FILE_TOO_LARGE');
    assert.match(oversizedCheck.message, /100 MB/);
  }

  const emptyCheck = validatePdfFileBeforeUpload({
    name: 'empty.pdf',
    size: 0,
    type: 'application/pdf',
  });
  assert.equal(emptyCheck.ok, false);
  if (emptyCheck.ok === false) {
    assert.equal(emptyCheck.code, 'EMPTY_FILE');
  }

  const nonPdfCheck = validatePdfFileBeforeUpload({
    name: 'image.png',
    size: 1024,
    type: 'image/png',
  });
  assert.equal(nonPdfCheck.ok, false);
  if (nonPdfCheck.ok === false) {
    assert.equal(nonPdfCheck.code, 'INVALID_FILE_TYPE');
  }
});

test('rejects empty, non-PDF, corrupted, oversized, encrypted, and over-page-limit PDFs without truncation', async () => {
  await assert.rejects(
    () => inspectPdfBuffer(new Uint8Array(0), 'empty.pdf'),
    (err: unknown) => err instanceof PdfInspectionError && err.code === 'EMPTY_FILE'
  );

  await assert.rejects(
    () => inspectPdfBuffer(new TextEncoder().encode('Not a PDF'), 'notes.txt'),
    (err: unknown) => err instanceof PdfInspectionError && err.code === 'INVALID_FILE_TYPE'
  );

  await assert.rejects(
    () => inspectPdfBuffer(new TextEncoder().encode('%PDF-1.7 corrupted body'), 'broken.pdf'),
    (err: unknown) => err instanceof PdfInspectionError && err.code === 'PDF_CORRUPTED'
  );

  const validBytes = await makeSinglePagePdf(148, 210);
  await assert.rejects(
    () =>
      inspectPdfBuffer(validBytes, 'over-size.pdf', {
        limits: {
          max_file_size_bytes: Math.max(10, validBytes.byteLength - 1),
          max_file_size_mb: 1,
          max_pages: 500,
        },
      }),
    (err: unknown) =>
      err instanceof PdfInspectionError &&
      err.code === 'FILE_TOO_LARGE' &&
      err.statusCode === 413
  );

  const encryptedBytes = await makeSyntheticEncryptedPdfBytes();
  await assert.rejects(
    () => inspectPdfBuffer(encryptedBytes, 'locked.pdf'),
    (err: unknown) =>
      err instanceof PdfInspectionError &&
      err.code === 'PDF_ENCRYPTED' &&
      err.statusCode === 422
  );

  const bigMultiDoc = await PDFDocument.create();
  for (let i = 0; i < 6; i++) bigMultiDoc.addPage([200, 300]);
  const multiBytes = await bigMultiDoc.save();

  await assert.rejects(
    () =>
      inspectPdfBuffer(multiBytes, 'too-many.pdf', {
        limits: {
          max_file_size_bytes: 100 * 1024 * 1024,
          max_file_size_mb: 100,
          max_pages: 4,
        },
      }),
    (err: unknown) => err instanceof PdfInspectionError && err.code === 'TOO_MANY_PAGES'
  );
});

test('Express /api/health reports 100 MB limit and /api/inspect enforces uploads cleanly', async () => {
  const app = express();
  app.use('/api', pdfRoutes);
  app.use(
    '/api-small',
    createPdfRouter({
      max_file_size_bytes: 256,
      max_file_size_mb: 1,
      max_pages: 500,
    })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      status: string;
      limits: { max_file_size_mb: number; max_file_size_bytes: number };
    };
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.limits.max_file_size_mb, 100);
    assert.equal(healthJson.limits.max_file_size_bytes, 100 * 1024 * 1024);

    const pdfBytes = await makeSinglePagePdf(148, 210);

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' }), 'journal.pdf');

    const res = await fetch(`http://127.0.0.1:${port}/api/inspect`, {
      method: 'POST',
      body: form,
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { page_count: number; primary_width_mm: number };
    assert.equal(body.page_count, 1);
    assert.ok(Math.abs(body.primary_width_mm - 148) <= 0.2);

    // Verify encrypted PDF is rejected immediately with 422 PDF_ENCRYPTED (no password prompt)
    const encryptedBytes = await makeSyntheticEncryptedPdfBytes();
    const encForm = new FormData();
    encForm.append(
      'file',
      new Blob([new Uint8Array(encryptedBytes)], { type: 'application/pdf' }),
      'locked.pdf'
    );
    const encRes = await fetch(`http://127.0.0.1:${port}/api/inspect`, {
      method: 'POST',
      body: encForm,
    });
    assert.equal(encRes.status, 422);
    const encBody = (await encRes.json()) as { code: string };
    assert.equal(encBody.code, 'PDF_ENCRYPTED');

    // Verify oversized PDF upload is rejected with 413 FILE_TOO_LARGE (no silent truncation)
    const largeForm = new FormData();
    largeForm.append(
      'file',
      new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' }),
      'too-big.pdf'
    );
    const largeRes = await fetch(`http://127.0.0.1:${port}/api-small/inspect`, {
      method: 'POST',
      body: largeForm,
    });
    assert.equal(largeRes.status, 413);
    const largeBody = (await largeRes.json()) as { code: string };
    assert.equal(largeBody.code, 'FILE_TOO_LARGE');

    // Verify invalid upload returns clean error
    const badForm = new FormData();
    badForm.append('file', new Blob(['hello world'], { type: 'text/plain' }), 'hello.txt');
    const badRes = await fetch(`http://127.0.0.1:${port}/api/inspect`, {
      method: 'POST',
      body: badForm,
    });
    assert.equal(badRes.status, 400);
    const badBody = (await badRes.json()) as { code: string };
    assert.equal(badBody.code, 'INVALID_FILE_TYPE');

    // Verify no leftover temp files remain
    const tmpDir = path.join(os.tmpdir(), 'imposia-doc-uploads');
    const files = await fs.readdir(tmpDir).catch(() => []);
    assert.equal(files.length, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
