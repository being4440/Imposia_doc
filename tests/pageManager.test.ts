import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { SimpleConfig } from '../src/types/imposition';
import {
  DEFAULT_ADVANCED_CONFIG,
  generateImposedPdfWithPlan,
} from '../src/utils/impositionEngine';
import {
  getConfigDiffReasons,
  validateImposedPdf,
} from '../src/utils/pdfValidation';
import {
  calculatePrintCosts,
  createDefaultCostInputs,
} from '../src/utils/costCalculator';
import { evaluatePaperOptimisation } from '../src/utils/paperOptimiser';
import {
  applyPageRangeFilterToSequence,
  commitPageSequence,
  createInitialLogicalSequence,
  createPageSequenceHistory,
  insertBlankPageAt,
  parsePageRangeInput,
  redoPageSequence,
  removeLogicalPages,
  reorderLogicalPage,
  resetPageSequenceHistory,
  rotateLogicalPage,
  rotateSelectedLogicalPages,
  undoPageSequence,
} from '../src/utils/pageManager';

const A5_ON_A4_DUPLEX: SimpleConfig = {
  finalPageSize: 'A5',
  customPageSizeMm: { width: 148, height: 210 },
  printingPaper: 'A4',
  customPaperSizeMm: { width: 210, height: 297 },
  sidedness: 'double',
};

async function createNumberedPdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage([419.53, 595.28]); // A5 portrait
    page.drawText(`MARKER_P${i}`, {
      x: 40,
      y: 500,
      size: 24,
      font,
      color: rgb(0.05, 0.15, 0.25),
    });
  }
  return new Uint8Array(await doc.save());
}

async function extractPdfSideTexts(pdfBytes: Uint8Array): Promise<string[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBytes),
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    out.push(
      tc.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
    );
  }
  await doc.cleanup();
  await loadingTask.destroy();
  return out;
}

test('Phase 6: parsePageRangeInput handles ranges, en-dashes, commas, "all", and rejects invalid syntax', () => {
  const r1 = parsePageRangeInput('1–4, 6, 8-10', 12);
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.deepEqual(r1.pageNumbers, [1, 2, 3, 4, 6, 8, 9, 10]);
  }

  const r2 = parsePageRangeInput('1, 3, 5, 3, 7', 10);
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.deepEqual(r2.pageNumbers, [1, 3, 5, 7]);
  }

  const rAll = parsePageRangeInput('ALL', 5);
  assert.equal(rAll.ok, true);
  if (rAll.ok) assert.deepEqual(rAll.pageNumbers, [1, 2, 3, 4, 5]);

  // Invalid cases
  assert.equal(parsePageRangeInput('', 10).ok, false);
  assert.equal(parsePageRangeInput('10-5', 10).ok, false);
  assert.equal(parsePageRangeInput('1-15', 10).ok, false);
  assert.equal(parsePageRangeInput('1,,3', 10).ok, false);
  assert.equal(parsePageRangeInput('1-abc', 10).ok, false);
  assert.equal(parsePageRangeInput('0-3', 10).ok, false);
});

test('Phase 6: Reorder, rotate, insert blank, remove, undo/redo/reset preserve invariants with zero accidental duplicates', () => {
  let history = createPageSequenceHistory(6);
  assert.equal(history.present.length, 6);

  // Rotate page 2 twice (180° CW) and page 4 once (90° CW)
  let next = rotateLogicalPage(history.present, 'src-2', 90);
  next = rotateLogicalPage(next, 'src-2', 90);
  next = rotateSelectedLogicalPages(next, new Set(['src-4']), 90);
  history = commitPageSequence(history, next);
  assert.equal(history.present[1].extraRotationCW, 180);
  assert.equal(history.present[3].extraRotationCW, 90);

  // Drag reorder page 6 (index 5) -> index 0 (zero duplicates!)
  const reordered = reorderLogicalPage(history.present, 5, 0);
  assert.equal(reordered.length, 6);
  assert.deepEqual(
    reordered.map((e) => e.sourcePageNumber),
    [6, 1, 2, 3, 4, 5]
  );
  assert.equal(new Set(reordered.map((e) => e.id)).size, 6);
  history = commitPageSequence(history, reordered);

  // Insert blank page at index 2
  const inserted = insertBlankPageAt(history.present, 2);
  history = commitPageSequence(history, inserted.next);
  assert.equal(history.present.length, 7);
  assert.equal(history.present[2].kind, 'blank');
  assert.equal(history.present[2].sourcePageNumber, null);

  // Remove page 3, but block removing all remaining pages
  const remOk = removeLogicalPages(history.present, new Set(['src-3']));
  assert.equal(remOk.blockedReason, null);
  history = commitPageSequence(history, remOk.next);
  assert.equal(history.present.length, 6);

  const remAll = removeLogicalPages(
    history.present,
    new Set(history.present.map((e) => e.id))
  );
  assert.ok(remAll.blockedReason);
  assert.equal(remAll.next.length, 6);

  // Undo -> Redo -> Reset
  history = undoPageSequence(history); // restores src-3
  assert.equal(history.present.length, 7);
  history = redoPageSequence(history); // re-removes src-3
  assert.equal(history.present.length, 6);
  history = resetPageSequenceHistory(history, 6);
  assert.equal(history.present.length, 6);
  assert.deepEqual(
    history.present.map((e) => e.sourcePageNumber),
    [1, 2, 3, 4, 5, 6]
  );
  assert.ok(history.present.every((e) => e.extraRotationCW === 0));

  // Filter range preserves existing rotations for retained pages
  const rotBeforeFilter = rotateLogicalPage(createInitialLogicalSequence(6), 'src-5', 90);
  const filtered = applyPageRangeFilterToSequence(rotBeforeFilter, '2, 5-6', 6);
  assert.equal(filtered.ok, true);
  if (filtered.ok) {
    assert.deepEqual(
      filtered.next.map((e) => e.sourcePageNumber),
      [2, 5, 6]
    );
    assert.equal(filtered.next[1].extraRotationCW, 90);
  }
});

test('Phase 6: Reordered, rotated, filtered & blank-inserted sequence produces accurate imposed PDF and syncs Cost & Optimiser while source bytes stay untouched', async () => {
  const srcBytes = await createNumberedPdf(8);
  const srcSnapshotCopy = new Uint8Array(srcBytes);

  // Sequence: [8, 1(rot+90), 2, BLANK, 3, 4, 5, 6]  (page 7 excluded)
  let seq = createInitialLogicalSequence(8);
  const removed7 = removeLogicalPages(seq, new Set(['src-7']));
  seq = removed7.next; // [1,2,3,4,5,6,8]
  seq = reorderLogicalPage(seq, 6, 0); // [8,1,2,3,4,5,6]
  seq = rotateLogicalPage(seq, 'src-1', 90); // p.1 rotated +90° CW
  seq = insertBlankPageAt(seq, 3).next; // [8, 1(+90), 2, BLANK, 3, 4, 5, 6]

  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    A5_ON_A4_DUPLEX,
    DEFAULT_ADVANCED_CONFIG,
    { logicalSequence: seq }
  );

  // 1. Original uploaded PDF bytes remain 100% untouched
  assert.deepEqual(srcBytes, srcSnapshotCopy);

  // 2. Plan & Validation accuracy
  assert.equal(plan.finalPageCount, 8);
  assert.equal(plan.insertedBlankPageCount, 1);
  assert.deepEqual(plan.excludedSourcePages, [7]);
  assert.equal(plan.physicalSheets, 2);
  assert.equal(plan.pdfSides, 4);

  const report = await validateImposedPdf(pdfBytes, plan);
  assert.equal(report.overallStatus, 'ready');
  assert.equal(report.errors.length, 0);

  // Check duplex pairing on Sheet 1 Back (horizontal mirror: Back Right col=1 pairs behind Front Left col=0 p.8):
  const backSheet1Right = plan.sheets[0].backCells?.find((c) => c.col === 1);
  assert.equal(backSheet1Right?.sourcePageNumber, 1);
  assert.equal(backSheet1Right?.extraRotationCW, 90);
  assert.ok(
    backSheet1Right &&
      backSheet1Right.placementPt.width > backSheet1Right.placementPt.height
  );

  // Back Left (col=0) pairs behind Front Right (col=1 p.2) -> position 4 = BLANK
  const backSheet1Left = plan.sheets[0].backCells?.find((c) => c.col === 0);
  assert.equal(backSheet1Left?.sourcePageNumber, null);
  assert.equal(backSheet1Left?.isUserInsertedBlank, true);

  // 3. Real PDF side text verification
  const sideTexts = await extractPdfSideTexts(pdfBytes);
  assert.equal(sideTexts.length, 4);
  // Sheet 1 Front = [8, 2]
  assert.ok(sideTexts[0].includes('MARKER_P8'));
  assert.ok(sideTexts[0].includes('MARKER_P2'));
  assert.ok(!sideTexts[0].includes('MARKER_P7'));
  // Sheet 1 Back = [1, BLANK]
  assert.ok(sideTexts[1].includes('MARKER_P1'));
  // Sheet 2 Front = [3, 5], Sheet 2 Back = [6, 4]
  assert.ok(sideTexts[2].includes('MARKER_P3') && sideTexts[2].includes('MARKER_P5'));
  assert.ok(sideTexts[3].includes('MARKER_P6') && sideTexts[3].includes('MARKER_P4'));
  assert.ok(!sideTexts.join(' ').includes('MARKER_P7'));

  // 4. Stale detection detects sequence change against unmodified snapshot
  const diffs = getConfigDiffReasons(
    {
      simpleConfig: A5_ON_A4_DUPLEX,
      advancedConfig: DEFAULT_ADVANCED_CONFIG,
    },
    A5_ON_A4_DUPLEX,
    DEFAULT_ADVANCED_CONFIG,
    seq
  );
  assert.ok(diffs.some((d) => d.includes('Page order')));

  // 5. Cost Calculator & Paper Optimiser share exact single-source-of-truth plan
  const cost = calculatePrintCosts({
    sourcePageCount: 8,
    simpleConfig: A5_ON_A4_DUPLEX,
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    inputs: createDefaultCostInputs('A4'),
    sequenceOptions: { logicalSequence: seq },
  });
  assert.equal(cost.activePages, 8);
  assert.equal(cost.selectedBreakdown.physicalSheets, 2);

  const opt = evaluatePaperOptimisation({
    sourcePageCount: 8,
    simpleConfig: A5_ON_A4_DUPLEX,
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    currentPlan: plan,
    sequenceOptions: { logicalSequence: seq },
  });
  const a4LandOpt = opt.options.find((o) => o.id === 'A4-landscape');
  assert.equal(a4LandOpt?.physicalSheets, 2);
});
