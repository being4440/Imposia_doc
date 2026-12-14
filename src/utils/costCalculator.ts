import type {
  AdvancedConfig,
  ComputedPlan,
  ImpositionSequenceOptions,
  PaperSizePreset,
  PrintSidedness,
  SimpleConfig,
  SourcePageMetric,
} from '../types/imposition';
import type {
  ModeCostBreakdown,
  PricingBasis,
  PrintCostCalculationResult,
  PrintCostInputs,
} from '../types/cost';
import { computeImpositionPlan } from './impositionEngine';

export const INDICATIVE_A4_SINGLE_SHEET_RATE = 3;
export const INDICATIVE_A4_DOUBLE_SHEET_RATE = 5;

export function createDefaultCostInputs(paperPreset: PaperSizePreset): PrintCostInputs {
  const isA4 = paperPreset === 'A4';
  return {
    pricingBasis: 'per-sheet',
    singleSidedRate: isA4 ? INDICATIVE_A4_SINGLE_SHEET_RATE : null,
    doubleSidedRate: isA4 ? INDICATIVE_A4_DOUBLE_SHEET_RATE : null,
    chargeBlankSides: false,
    wastageSheets: 0,
    finishingCost: 0,
    bindingCost: 0,
    otherCharges: 0,
  };
}

/**
 * Counts printed vs completely blank PDF sides directly from ComputedPlan.sheets.
 * Never infers sheet/side counts from original sourcePageCount alone.
 */
export function countPrintedAndBlankSides(plan: ComputedPlan): {
  printedSides: number;
  blankPdfSides: number;
} {
  let printedSides = 0;
  let blankPdfSides = 0;

  for (const sheet of plan.sheets) {
    const frontHasContent = sheet.frontCells.some((c) => c.sourcePageNumber !== null);
    if (frontHasContent) printedSides++;
    else blankPdfSides++;

    if (sheet.backCells) {
      const backHasContent = sheet.backCells.some((c) => c.sourcePageNumber !== null);
      if (backHasContent) printedSides++;
      else blankPdfSides++;
    }
  }

  return { printedSides, blankPdfSides };
}

function buildModeBreakdown(params: {
  mode: PrintSidedness;
  plan: ComputedPlan;
  rate: number | null;
  pricingBasis: PricingBasis;
  chargeBlankSides: boolean;
  wastageSheets: number;
  extrasCost: number;
}): ModeCostBreakdown {
  const { mode, plan, rate, pricingBasis, chargeBlankSides, wastageSheets, extrasCost } = params;
  const safeWastage = Math.max(0, Math.round(wastageSheets));
  const { printedSides, blankPdfSides } = countPrintedAndBlankSides(plan);
  const billableOutputSides = chargeBlankSides ? printedSides + blankPdfSides : printedSides;
  const sidesPerWastageSheet = mode === 'double' ? 2 : 1;
  const billableWastageSides = safeWastage * sidesPerWastageSheet;
  const billableSides = billableOutputSides + billableWastageSides;
  const totalEstimatedSheets = plan.physicalSheets + safeWastage;
  const pagesPerSheet = mode === 'double' ? plan.pagesPerSide * 2 : plan.pagesPerSide;

  const isRateAvailable = rate !== null && Number.isFinite(rate) && rate >= 0;

  let basePrintingCost: number | null = null;
  let wastageCost: number | null = null;
  let printingCostWithWastage: number | null = null;
  let totalEstimatedCost: number | null = null;

  if (isRateAvailable && rate !== null) {
    if (pricingBasis === 'per-sheet') {
      basePrintingCost = roundCurrency(plan.physicalSheets * rate);
      wastageCost = roundCurrency(safeWastage * rate);
      printingCostWithWastage = roundCurrency(totalEstimatedSheets * rate);
    } else {
      basePrintingCost = roundCurrency(billableOutputSides * rate);
      wastageCost = roundCurrency(billableWastageSides * rate);
      printingCostWithWastage = roundCurrency(billableSides * rate);
    }
    totalEstimatedCost = roundCurrency(printingCostWithWastage + extrasCost);
  }

  return {
    mode,
    modeLabel: mode === 'double' ? 'Double-sided' : 'Single-sided',
    rate,
    isRateAvailable,
    physicalSheets: plan.physicalSheets,
    outputPdfSides: plan.pdfSides,
    printedSides,
    blankPdfSides,
    billableSides,
    pagesPerSheet,
    wastageSheets: safeWastage,
    totalEstimatedSheets,
    basePrintingCost,
    wastageCost,
    printingCostWithWastage,
    extrasCost,
    totalEstimatedCost,
  };
}

function roundCurrency(val: number): number {
  return Math.round(val * 100) / 100;
}

export function formatInr(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return 'Rate needed';
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? `₹${rounded}` : `₹${rounded.toFixed(2)}`;
}

/**
 * Single-source-of-truth Cost Calculator:
 * Computes both single-sided and double-sided plans via computeImpositionPlan()
 * so sheet counts, output sides, blank sides, and pages per sheet always match the generated PDF.
 */
export function calculatePrintCosts(params: {
  sourcePageCount: number;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  inputs: PrintCostInputs;
  sourcePagesMeta?: SourcePageMetric[];
  sequenceOptions?: ImpositionSequenceOptions;
}): PrintCostCalculationResult {
  const {
    sourcePageCount,
    simpleConfig,
    advancedConfig,
    inputs,
    sourcePagesMeta,
    sequenceOptions,
  } = params;

  const singlePlan = computeImpositionPlan(
    sourcePageCount,
    { ...simpleConfig, sidedness: 'single' },
    advancedConfig,
    sourcePagesMeta,
    sequenceOptions
  );
  const doublePlan = computeImpositionPlan(
    sourcePageCount,
    { ...simpleConfig, sidedness: 'double' },
    advancedConfig,
    sourcePagesMeta,
    sequenceOptions
  );

  const extrasCost = roundCurrency(
    Math.max(0, Number(inputs.finishingCost) || 0) +
      Math.max(0, Number(inputs.bindingCost) || 0) +
      Math.max(0, Number(inputs.otherCharges) || 0)
  );

  const singleSided = buildModeBreakdown({
    mode: 'single',
    plan: singlePlan,
    rate: inputs.singleSidedRate,
    pricingBasis: inputs.pricingBasis,
    chargeBlankSides: inputs.chargeBlankSides,
    wastageSheets: inputs.wastageSheets,
    extrasCost,
  });

  const doubleSided = buildModeBreakdown({
    mode: 'double',
    plan: doublePlan,
    rate: inputs.doubleSidedRate,
    pricingBasis: inputs.pricingBasis,
    chargeBlankSides: inputs.chargeBlankSides,
    wastageSheets: inputs.wastageSheets,
    extrasCost,
  });

  const selectedBreakdown =
    simpleConfig.sidedness === 'double' ? doubleSided : singleSided;
  const activePlan = simpleConfig.sidedness === 'double' ? doublePlan : singlePlan;

  let cheaperMode: PrintSidedness | 'equal' | null = null;
  let costDifferenceInr: number | null = null;
  if (
    singleSided.totalEstimatedCost !== null &&
    doubleSided.totalEstimatedCost !== null
  ) {
    const diff = roundCurrency(
      singleSided.totalEstimatedCost - doubleSided.totalEstimatedCost
    );
    if (Math.abs(diff) < 0.01) {
      cheaperMode = 'equal';
      costDifferenceInr = 0;
    } else if (diff > 0) {
      cheaperMode = 'double';
      costDifferenceInr = diff;
    } else {
      cheaperMode = 'single';
      costDifferenceInr = Math.abs(diff);
    }
  }

  const isA4 = simpleConfig.printingPaper === 'A4';
  const rateUnavailableReason =
    !isA4 && !selectedBreakdown.isRateAvailable
      ? `Indicative ₹3/₹5 defaults apply to A4 only. Enter your print shop's ${activePlan.printerInstructions.paperSizeLabel} rate above to calculate this estimate.`
      : null;

  return {
    paperPreset: simpleConfig.printingPaper,
    paperSizeLabel: activePlan.printerInstructions.paperSizeLabel,
    usesIndicativeA4Defaults:
      isA4 &&
      inputs.pricingBasis === 'per-sheet' &&
      inputs.singleSidedRate === INDICATIVE_A4_SINGLE_SHEET_RATE &&
      inputs.doubleSidedRate === INDICATIVE_A4_DOUBLE_SHEET_RATE,
    rateUnavailableReason,
    selectedMode: simpleConfig.sidedness,
    pricingBasis: inputs.pricingBasis,
    originalPages: activePlan.sourcePageCount,
    activePages: activePlan.finalPageCount,
    singleSided,
    doubleSided,
    selectedBreakdown,
    cheaperMode,
    costDifferenceInr,
  };
}
