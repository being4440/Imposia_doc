import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ADVANCED_CONFIG,
  generateImposedPdfWithPlan,
} from '../src/utils/impositionEngine';
import {
  createEducationalDemoPdf,
  getStackIdentityStyle,
} from '../src/utils/demoSamplePdf';
import { buildPlaybookSequence } from '../src/utils/playbookSteps';
import type { SimpleConfig } from '../src/types/imposition';

async function extractTextItems(pdfBytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const pages: Array<{ pageIndex: number; text: string[] }> = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const strings: string[] = [];
    for (const it of tc.items) {
      if ('str' in it && it.str.trim()) {
        strings.push(it.str.trim());
      }
    }
    pages.push({ pageIndex: i, text: strings });
  }
  await doc.cleanup();
  await loadingTask.destroy();
  return pages;
}

test('Educational 16-page sample PDF contains ORIGINAL PAGE 01..16 labels and TOP UP orientation indicators', async () => {
  const bytes = await createEducationalDemoPdf({ widthMm: 105, heightMm: 148, pageCount: 16 });
  const pages = await extractTextItems(bytes);
  assert.equal(pages.length, 16);

  for (let i = 1; i <= 16; i++) {
    const padded = String(i).padStart(2, '0');
    const joined = pages[i - 1].text.join(' ');
    assert.ok(joined.includes(`ORIGINAL PAGE ${padded}`), `Missing ORIGINAL PAGE ${padded}`);
    assert.ok(joined.includes('TOP UP'), `Missing TOP UP orientation indicator on page ${i}`);
    assert.ok(joined.includes(padded), `Missing large numeral ${padded}`);
  }
});

test('Stack identity styles assign distinct border styles and colors for A, B, C, D', () => {
  const a = getStackIdentityStyle(0);
  const b = getStackIdentityStyle(1);
  const c = getStackIdentityStyle(2);
  const d = getStackIdentityStyle(3);

  assert.equal(a.label, 'Stack A');
  assert.equal(a.borderStyle, 'solid');
  assert.equal(b.label, 'Stack B');
  assert.equal(b.borderStyle, 'dashed');
  assert.equal(c.label, 'Stack C');
  assert.equal(c.borderStyle, 'dotted');
  assert.equal(d.label, 'Stack D');
  assert.equal(d.borderStyle, 'double');
  assert.equal(
    new Set([a.borderColorHex, b.borderColorHex, c.borderColorHex, d.borderColorHex]).size,
    4
  );
});

test('A6 on A4 4-up duplex 16-page demo derives 4 stacks, exact pick sequence, and 1..16 reading order', async () => {
  const srcBytes = await createEducationalDemoPdf({ widthMm: 105, heightMm: 148, pageCount: 16 });
  const a6Simple: SimpleConfig = {
    finalPageSize: 'A6',
    customPageSizeMm: { width: 105, height: 148 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };

  const { plan } = await generateImposedPdfWithPlan(
    srcBytes,
    a6Simple,
    DEFAULT_ADVANCED_CONFIG
  );

  assert.equal(plan.physicalSheets, 2);
  assert.equal(plan.pdfSides, 4);
  assert.equal(plan.cols, 2);
  assert.equal(plan.rows, 2);

  const playbook = buildPlaybookSequence(plan);
  assert.equal(playbook.stackCount, 4);
  assert.equal(playbook.pickCount, 8); // 8 duplex physical cut pieces
  assert.deepEqual(
    playbook.finalReadingOrder,
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]
  );

  // Verify pick steps alternate Stack A, B, C, D for Sheet 1 (1..8) then Sheet 2 (9..16)
  const pickSteps = playbook.steps.filter((s) => s.kind === 'pick');
  assert.deepEqual(
    pickSteps.map((s) => s.activePiece?.stackStyle.letter),
    ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D']
  );
  assert.deepEqual(
    pickSteps.map((s) => [s.activePiece?.frontPage, s.activePiece?.backPage]),
    [
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
      [9, 10],
      [11, 12],
      [13, 14],
      [15, 16],
    ]
  );
});

test('A5 on A4 2-up duplex 16-page demo dynamically adapts Paper Playbook to 2 stacks', async () => {
  const srcBytes = await createEducationalDemoPdf({ widthMm: 148, heightMm: 210, pageCount: 16 });
  const a5Simple: SimpleConfig = {
    finalPageSize: 'A5',
    customPageSizeMm: { width: 148, height: 210 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };

  const { plan } = await generateImposedPdfWithPlan(
    srcBytes,
    a5Simple,
    DEFAULT_ADVANCED_CONFIG
  );

  assert.equal(plan.physicalSheets, 4);
  const playbook = buildPlaybookSequence(plan);
  assert.equal(playbook.stackCount, 2);
  assert.equal(playbook.pickCount, 8);
  assert.deepEqual(
    playbook.steps.filter((s) => s.kind === 'pick').map((s) => s.activePiece?.stackStyle.letter),
    ['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B']
  );
  assert.deepEqual(
    playbook.finalReadingOrder,
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]
  );
});

test('Custom 6-up layout (85x98mm on A4) dynamically adapts Paper Playbook to 6 stacks with intentional blanks', async () => {
  const srcBytes = await createEducationalDemoPdf({ widthMm: 85, heightMm: 98, pageCount: 16 });
  const customSimple: SimpleConfig = {
    finalPageSize: 'custom',
    customPageSizeMm: { width: 85, height: 98 },
    printingPaper: 'A4',
    customPaperSizeMm: { width: 210, height: 297 },
    sidedness: 'double',
  };

  const { plan } = await generateImposedPdfWithPlan(
    srcBytes,
    customSimple,
    DEFAULT_ADVANCED_CONFIG
  );

  assert.equal(plan.pagesPerSide, 6);
  const playbook = buildPlaybookSequence(plan);
  assert.equal(playbook.stackCount, 6);
  assert.equal(playbook.pickCount, 8); // 6 pieces from Sheet 1 (1..12) + 2 pieces from Sheet 2 (13..16)
  assert.deepEqual(
    playbook.finalReadingOrder,
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]
  );
});
