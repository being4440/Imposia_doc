import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import type { SimpleConfig } from '../src/types/imposition';
import {
  DEFAULT_ADVANCED_CONFIG,
  generateImposedPdfWithPlan,
} from '../src/utils/impositionEngine';
import {
  INDICATIVE_A4_DOUBLE_SHEET_RATE,
  INDICATIVE_A4_SINGLE_SHEET_RATE,
  calculatePrintCosts,
  createDefaultCostInputs,
  formatInr,
} from '../src/utils/costCalculator';

const BASE_A6_ON_A4: SimpleConfig = {
  finalPageSize: 'A6',
  customPageSizeMm: { width: 105, height: 148 },
  printingPaper: 'A4',
  customPaperSizeMm: { width: 210, height: 297 },
  sidedness: 'double',
};

async function createBlankSourcePdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([297.64, 419.53]);
  }
  return new Uint8Array(await doc.save());
}

test('Phase 4: A4 indicative defaults (₹3 single / ₹5 double) & sheet counts match imposition plan', async () => {
  const inputs = createDefaultCostInputs('A4');
  assert.equal(inputs.pricingBasis, 'per-sheet');
  assert.equal(inputs.singleSidedRate, INDICATIVE_A4_SINGLE_SHEET_RATE);
  assert.equal(inputs.doubleSidedRate, INDICATIVE_A4_DOUBLE_SHEET_RATE);
  assert.notEqual(inputs.doubleSidedRate, (inputs.singleSidedRate ?? 0) * 2);

  // 16 A6 pages on A4 (4 per side): double-sided = 2 sheets (4 PDF sides), single-sided = 4 sheets (4 PDF sides)
  const result = calculatePrintCosts({
    sourcePageCount: 16,
    simpleConfig: BASE_A6_ON_A4,
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    inputs,
  });

  assert.equal(result.usesIndicativeA4Defaults, true);
  assert.equal(result.rateUnavailableReason, null);
  assert.equal(result.singleSided.physicalSheets, 4);
  assert.equal(result.doubleSided.physicalSheets, 2);
  assert.equal(result.singleSided.pagesPerSheet, 4);
  assert.equal(result.doubleSided.pagesPerSheet, 8);
  assert.equal(result.singleSided.totalEstimatedCost, 12); // 4 * ₹3
  assert.equal(result.doubleSided.totalEstimatedCost, 10); // 2 * ₹5
  assert.equal(result.cheaperMode, 'double');
  assert.equal(result.costDifferenceInr, 2);
  assert.equal(formatInr(10), '₹10');
});

test('Phase 4: Independent double-sided rate & per-side pricing with blank side rule', () => {
  // 1 A6 page on A4 double-sided -> 1 physical sheet, 2 PDF sides (front has p.1, back is blank)
  const baseInputs = {
    ...createDefaultCostInputs('A4'),
    pricingBasis: 'per-side' as const,
    singleSidedRate: 4,
    doubleSidedRate: 3, // per printed side in duplex mode (independent from single-sided)
    chargeBlankSides: false,
  };

  const exclBlank = calculatePrintCosts({
    sourcePageCount: 1,
    simpleConfig: BASE_A6_ON_A4,
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    inputs: baseInputs,
  });

  assert.equal(exclBlank.doubleSided.physicalSheets, 1);
  assert.equal(exclBlank.doubleSided.outputPdfSides, 2);
  assert.equal(exclBlank.doubleSided.printedSides, 1);
  assert.equal(exclBlank.doubleSided.blankPdfSides, 1);
  assert.equal(exclBlank.doubleSided.billableSides, 1);
  assert.equal(exclBlank.doubleSided.totalEstimatedCost, 3); // 1 printed side * ₹3

  const inclBlank = calculatePrintCosts({
    sourcePageCount: 1,
    simpleConfig: BASE_A6_ON_A4,
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    inputs: { ...baseInputs, chargeBlankSides: true },
  });

  assert.equal(inclBlank.doubleSided.billableSides, 2);
  assert.equal(inclBlank.doubleSided.totalEstimatedCost, 6); // 2 sides * ₹3
});

test('Phase 4: Wastage sheets, cutting/finishing, binding & other charges apply accurately', () => {
  const inputs = {
    ...createDefaultCostInputs('A4'),
    wastageSheets: 2,
    finishingCost: 20,
    bindingCost: 35,
    otherCharges: 15,
  };

  // 8 A5 pages on A4 (2 per side): double-sided = 2 physical sheets + 2 wastage = 4 sheets * ₹5 = ₹20 + ₹70 extras = ₹90
  const result = calculatePrintCosts({
    sourcePageCount: 8,
    simpleConfig: { ...BASE_A6_ON_A4, finalPageSize: 'A5' },
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    inputs,
  });

  assert.equal(result.doubleSided.physicalSheets, 2);
  assert.equal(result.doubleSided.totalEstimatedSheets, 4);
  assert.equal(result.doubleSided.basePrintingCost, 10);
  assert.equal(result.doubleSided.wastageCost, 10);
  assert.equal(result.doubleSided.printingCostWithWastage, 20);
  assert.equal(result.doubleSided.extrasCost, 70);
  assert.equal(result.doubleSided.totalEstimatedCost, 90);
});

test('Phase 4: A3 and custom paper do not inherit A4 ₹3/₹5 rates until user specifies shop rate', () => {
  const a3Inputs = createDefaultCostInputs('A3');
  assert.equal(a3Inputs.singleSidedRate, null);
  assert.equal(a3Inputs.doubleSidedRate, null);

  const a3Unpriced = calculatePrintCosts({
    sourcePageCount: 16,
    simpleConfig: { ...BASE_A6_ON_A4, printingPaper: 'A3' },
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    inputs: a3Inputs,
  });

  assert.equal(a3Unpriced.usesIndicativeA4Defaults, false);
  assert.equal(a3Unpriced.selectedBreakdown.isRateAvailable, false);
  assert.equal(a3Unpriced.selectedBreakdown.totalEstimatedCost, null);
  assert.ok(a3Unpriced.rateUnavailableReason && a3Unpriced.rateUnavailableReason.includes('A3'));
  assert.equal(formatInr(a3Unpriced.selectedBreakdown.totalEstimatedCost), 'Rate needed');

  const a3Priced = calculatePrintCosts({
    sourcePageCount: 16,
    simpleConfig: { ...BASE_A6_ON_A4, printingPaper: 'A3' },
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    inputs: { ...a3Inputs, doubleSidedRate: 12 },
  });

  assert.equal(a3Priced.rateUnavailableReason, null);
  assert.equal(a3Priced.selectedBreakdown.isRateAvailable, true);
  assert.equal(a3Priced.selectedBreakdown.physicalSheets, 1); // 16 A6 fit across front(8)+back(8) of 1 A3 sheet
  assert.equal(a3Priced.selectedBreakdown.totalEstimatedCost, 12);
});

test('Phase 4: Cost calculator matches generated imposed PDF & blank-page exclusion (single source of truth)', async () => {
  const srcBytes = await createBlankSourcePdf(10);
  const excluded = [9, 10]; // Leaving 8 active A6 pages -> exactly 1 A4 duplex sheet (2 sides)
  const { pdfBytes, plan } = await generateImposedPdfWithPlan(
    srcBytes,
    BASE_A6_ON_A4,
    DEFAULT_ADVANCED_CONFIG,
    { excludedPages: excluded }
  );
  const outDoc = await PDFDocument.load(pdfBytes);

  const cost = calculatePrintCosts({
    sourcePageCount: 10,
    simpleConfig: BASE_A6_ON_A4,
    advancedConfig: DEFAULT_ADVANCED_CONFIG,
    inputs: createDefaultCostInputs('A4'),
    sequenceOptions: { excludedPages: excluded },
  });

  assert.equal(plan.physicalSheets, 1);
  assert.equal(outDoc.getPageCount(), plan.pdfSides);
  assert.equal(cost.activePages, 8);
  assert.equal(cost.selectedBreakdown.physicalSheets, plan.physicalSheets);
  assert.equal(cost.selectedBreakdown.outputPdfSides, outDoc.getPageCount());
  assert.equal(cost.selectedBreakdown.totalEstimatedCost, 5);
});
