import type {
  AdvancedConfig,
  ComputedPlan,
  DimensionsMm,
  ImpositionSequenceOptions,
  PaperSizePreset,
  SimpleConfig,
  SourcePageMetric,
} from '../types/imposition';
import type {
  EvaluatedPaperOption,
  OptimiserCandidateInput,
  PaperOptimisationReport,
} from '../types/optimiser';
import { computeImpositionPlan, resolvePageSizeMm, resolvePaperSizeMm } from './impositionEngine';

const MIN_ACCEPTABLE_FINISHED_SCALE = 0.97;
const MAX_ACCEPTABLE_CELL_SHRINK_TOLERANCE_MM = 1.6;

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function sameDimensions(a: DimensionsMm, b: DimensionsMm): boolean {
  return Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;
}

export function buildCandidateMatrix(
  simpleConfig: SimpleConfig,
  extraCustomCandidates: Array<{
    label: string;
    width: number;
    height: number;
  }> = []
): OptimiserCandidateInput[] {
  const candidates: OptimiserCandidateInput[] = [
    {
      id: 'A4-portrait',
      label: 'A4 Portrait',
      paperPreset: 'A4',
      customPaperSizeMm: { width: 210, height: 297 },
      orientation: 'portrait',
    },
    {
      id: 'A4-landscape',
      label: 'A4 Landscape',
      paperPreset: 'A4',
      customPaperSizeMm: { width: 210, height: 297 },
      orientation: 'landscape',
    },
    {
      id: 'A3-portrait',
      label: 'A3 Portrait',
      paperPreset: 'A3',
      customPaperSizeMm: { width: 297, height: 420 },
      orientation: 'portrait',
    },
    {
      id: 'A3-landscape',
      label: 'A3 Landscape',
      paperPreset: 'A3',
      customPaperSizeMm: { width: 297, height: 420 },
      orientation: 'landscape',
    },
  ];

  if (simpleConfig.printingPaper === 'custom') {
    const customDim = resolvePaperSizeMm(simpleConfig);
    const dimTag = `${Math.round(customDim.width)}×${Math.round(customDim.height)} mm`;
    candidates.push(
      {
        id: 'custom-portrait',
        label: `Custom (${dimTag}) Portrait`,
        paperPreset: 'custom',
        customPaperSizeMm: customDim,
        orientation: 'portrait',
      },
      {
        id: 'custom-landscape',
        label: `Custom (${dimTag}) Landscape`,
        paperPreset: 'custom',
        customPaperSizeMm: customDim,
        orientation: 'landscape',
      }
    );
  }

  for (const extra of extraCustomCandidates) {
    const dim = { width: extra.width, height: extra.height };
    const duplicate = candidates.some(
      (c) => c.paperPreset === 'custom' && sameDimensions(c.customPaperSizeMm, dim)
    );
    if (!duplicate) {
      candidates.push(
        {
          id: `custom-${extra.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-portrait`,
          label: `${extra.label} Portrait`,
          paperPreset: 'custom',
          customPaperSizeMm: dim,
          orientation: 'portrait',
        },
        {
          id: `custom-${extra.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-landscape`,
          label: `${extra.label} Landscape`,
          paperPreset: 'custom',
          customPaperSizeMm: dim,
          orientation: 'landscape',
        }
      );
    }
  }

  return candidates;
}

function evaluateCandidate(params: {
  candidate: OptimiserCandidateInput;
  sourcePageCount: number;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  currentPlan: ComputedPlan;
  sourcePagesMeta?: SourcePageMetric[];
  sequenceOptions?: ImpositionSequenceOptions;
}): EvaluatedPaperOption {
  const {
    candidate,
    sourcePageCount,
    simpleConfig,
    advancedConfig,
    currentPlan,
    sourcePagesMeta,
    sequenceOptions,
  } = params;

  const candSimple: SimpleConfig = {
    ...simpleConfig,
    printingPaper: candidate.paperPreset,
    customPaperSizeMm: candidate.customPaperSizeMm,
  };
  const candAdvanced: AdvancedConfig = {
    ...advancedConfig,
    orientation: candidate.orientation,
  };

  const candPlan = computeImpositionPlan(
    sourcePageCount,
    candSimple,
    candAdvanced,
    sourcePagesMeta,
    sequenceOptions
  );

  const targetMm = resolvePageSizeMm(simpleConfig);
  const placedW = candPlan.autoRotatedCells ? targetMm.height : targetMm.width;
  const placedH = candPlan.autoRotatedCells ? targetMm.width : targetMm.height;

  const margins = advancedConfig.marginsMm;
  const availW = candPlan.sheetWidthMm - margins.left - margins.right;
  const availH = candPlan.sheetHeightMm - margins.top - margins.bottom;

  const scaleX = candPlan.cellWidthMm / placedW;
  const scaleY = candPlan.cellHeightMm / placedH;
  const cellScale = Math.min(scaleX, scaleY);
  const displayScalePercent = round1(Math.min(1, cellScale) * 100);

  let isValid = true;
  let rejectionReason: string | null = null;

  if (availW < 20 || availH < 20) {
    isValid = false;
    rejectionReason = 'Printer margins exceed the usable width or height of this sheet.';
  } else if (
    candPlan.cellWidthMm + MAX_ACCEPTABLE_CELL_SHRINK_TOLERANCE_MM < placedW ||
    candPlan.cellHeightMm + MAX_ACCEPTABLE_CELL_SHRINK_TOLERANCE_MM < placedH ||
    cellScale < MIN_ACCEPTABLE_FINISHED_SCALE
  ) {
    isValid = false;
    rejectionReason = `Does not fit ${Math.round(targetMm.width)} × ${Math.round(targetMm.height)} mm finished pages at full size without shrinking to ${Math.round(cellScale * 100)}% or clipping.`;
  }

  const finishedPageAreaMm2 = targetMm.width * targetMm.height;
  const sheetAreaMm2 = candPlan.sheetWidthMm * candPlan.sheetHeightMm;
  const sidesMultiplier = simpleConfig.sidedness === 'double' ? 2 : 1;

  const layoutFillPercent = round1(
    Math.min(100, ((candPlan.pagesPerSide * finishedPageAreaMm2) / sheetAreaMm2) * 100)
  );
  const jobEfficiencyPercent = round1(
    Math.min(
      100,
      ((candPlan.finalPageCount * finishedPageAreaMm2) /
        (candPlan.physicalSheets * sidesMultiplier * sheetAreaMm2)) *
        100
    )
  );
  const wastePercent = round1(Math.max(0, 100 - jobEfficiencyPercent));
  const totalPaperAreaCm2 = round1((candPlan.physicalSheets * sheetAreaMm2) / 100);

  const currentSheetAreaMm2 = currentPlan.sheetWidthMm * currentPlan.sheetHeightMm;
  const currentTotalAreaMm2 = currentPlan.physicalSheets * currentSheetAreaMm2;
  const candTotalAreaMm2 = candPlan.physicalSheets * sheetAreaMm2;
  const paperAreaSavedPercentVsCurrent =
    currentTotalAreaMm2 > 0
      ? round1(((currentTotalAreaMm2 - candTotalAreaMm2) / currentTotalAreaMm2) * 100)
      : 0;

  const isCurrent =
    candidate.paperPreset === simpleConfig.printingPaper &&
    candidate.orientation === currentPlan.sheetOrientation &&
    (candidate.paperPreset !== 'custom' ||
      sameDimensions(candidate.customPaperSizeMm, resolvePaperSizeMm(simpleConfig)));

  const notes: string[] = [];
  if (!isValid && rejectionReason) {
    notes.push(rejectionReason);
  } else {
    if (candPlan.autoRotatedCells) {
      notes.push('Rotates booklet cells 90° to fit cleanly');
    }
    if (candidate.paperPreset === 'A3' && simpleConfig.printingPaper !== 'A3') {
      notes.push('Requires A3-capable printer (2× A4 sheet area)');
    }
    if (candPlan.blankSlotCount > 0) {
      notes.push(
        `Leaves ${candPlan.blankSlotCount} trailing blank ${candPlan.blankSlotCount === 1 ? 'slot' : 'slots'}`
      );
    }
    if (notes.length === 0) {
      notes.push('Fits cleanly at 100% finished size');
    }
  }

  return {
    id: candidate.id,
    label: candidate.label,
    paperPreset: candidate.paperPreset,
    paperDimensionsMm: {
      width: candPlan.sheetWidthMm,
      height: candPlan.sheetHeightMm,
    },
    orientation: candidate.orientation,
    isCurrent,
    isValid,
    rejectionReason,
    cols: candPlan.cols,
    rows: candPlan.rows,
    pagesPerSide: candPlan.pagesPerSide,
    pagesPerSheet: candPlan.pagesPerSide * sidesMultiplier,
    physicalSheets: candPlan.physicalSheets,
    outputPdfSides: candPlan.pdfSides,
    scalePercent: displayScalePercent,
    autoRotatedCells: candPlan.autoRotatedCells,
    layoutFillPercent,
    jobEfficiencyPercent,
    wastePercent,
    totalPaperAreaCm2,
    sheetsSavedVsCurrent: currentPlan.physicalSheets - candPlan.physicalSheets,
    paperAreaSavedPercentVsCurrent,
    notes,
    isRecommended: false,
  };
}

/**
 * Phase 5 Single-Source-of-Truth Paper Waste Optimiser.
 * Evaluates all paper + orientation candidates strictly through computeImpositionPlan
 * respecting finished page size, margins, gutters, duplex rules, and active sequence.
 */
export function evaluatePaperOptimisation(params: {
  sourcePageCount: number;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  currentPlan?: ComputedPlan;
  sourcePagesMeta?: SourcePageMetric[];
  sequenceOptions?: ImpositionSequenceOptions;
  extraCustomCandidates?: Array<{ label: string; width: number; height: number }>;
}): PaperOptimisationReport {
  const {
    sourcePageCount,
    simpleConfig,
    advancedConfig,
    sourcePagesMeta,
    sequenceOptions,
    extraCustomCandidates = [],
  } = params;

  const currentPlan =
    params.currentPlan ??
    computeImpositionPlan(
      sourcePageCount,
      simpleConfig,
      advancedConfig,
      sourcePagesMeta,
      sequenceOptions
    );

  const candidates = buildCandidateMatrix(simpleConfig, extraCustomCandidates);
  const options = candidates.map((candidate) =>
    evaluateCandidate({
      candidate,
      sourcePageCount,
      simpleConfig,
      advancedConfig,
      currentPlan,
      sourcePagesMeta,
      sequenceOptions,
    })
  );

  const currentOption = options.find((o) => o.isCurrent) ?? null;
  const validOptions = options.filter((o) => o.isValid);

  // Rank valid options by:
  // 1. Lowest total paper area used (real waste reduction across A4 vs A3)
  // 2. Highest job efficiency % (ties within 0.5 cm2)
  // 3. Fewer physical sheets (convenience when total paper area is equal, e.g. A3 vs A4 only if current isn't already identical area)
  // Wait: if current is A4 and an A3 option uses the EXACT same paper area (within 2%) just halved sheets,
  // don't tell the user they waste paper on A4 — prefer A4 portrait/landscape over forcing A3 printer!
  const sortedValid = [...validOptions].sort((a, b) => {
    const areaDiffPct =
      Math.abs(a.totalPaperAreaCm2 - b.totalPaperAreaCm2) /
      Math.max(1, Math.min(a.totalPaperAreaCm2, b.totalPaperAreaCm2));

    if (areaDiffPct > 0.02) {
      return a.totalPaperAreaCm2 - b.totalPaperAreaCm2;
    }

    // Total paper area is virtually identical (e.g. 4×A4 vs 2×A3):
    // Prefer staying on current paper preset if it achieves the same area efficiency!
    const aMatchesPaper = a.paperPreset === simpleConfig.printingPaper ? 1 : 0;
    const bMatchesPaper = b.paperPreset === simpleConfig.printingPaper ? 1 : 0;
    if (aMatchesPaper !== bMatchesPaper) {
      return bMatchesPaper - aMatchesPaper;
    }

    if (a.physicalSheets !== b.physicalSheets) {
      return a.physicalSheets - b.physicalSheets;
    }

    if (a.autoRotatedCells !== b.autoRotatedCells) {
      return a.autoRotatedCells ? 1 : -1;
    }

    return b.jobEfficiencyPercent - a.jobEfficiencyPercent;
  });

  const bestValid = sortedValid[0] ?? null;

  let recommendedOption: EvaluatedPaperOption | null = null;
  let currentIsOptimal = false;

  if (bestValid) {
    if (!currentOption || !currentOption.isValid) {
      bestValid.isRecommended = true;
      recommendedOption = bestValid;
    } else if (bestValid.id === currentOption.id) {
      currentIsOptimal = true;
    } else {
      const meaningfulAreaSavings =
        bestValid.paperAreaSavedPercentVsCurrent > 2 ||
        (bestValid.paperPreset === currentOption.paperPreset &&
          bestValid.physicalSheets < currentOption.physicalSheets);

      if (meaningfulAreaSavings) {
        bestValid.isRecommended = true;
        recommendedOption = bestValid;
      } else {
        currentIsOptimal = true;
      }
    }
  } else {
    currentIsOptimal = Boolean(currentOption?.isValid);
  }

  let summaryHeadline = 'Current configuration is already optimal';
  let summaryDetail = `Your active ${currentOption?.label ?? currentPlan.printerInstructions.paperSizeLabel} setup already achieves ${currentOption?.jobEfficiencyPercent ?? currentPlan.fitEfficiencyPercent}% paper efficiency with ${currentPlan.physicalSheets} ${currentPlan.physicalSheets === 1 ? 'sheet' : 'sheets'}.`;

  if (currentOption && !currentOption.isValid && recommendedOption) {
    summaryHeadline = `Current setup shrinks pages — switch to ${recommendedOption.label}`;
    summaryDetail = `${currentOption.rejectionReason ?? 'Current margins/grid cause shrinking.'} ${recommendedOption.label} fits ${recommendedOption.pagesPerSide} pages/side at 100% finished size across ${recommendedOption.physicalSheets} ${recommendedOption.physicalSheets === 1 ? 'sheet' : 'sheets'}.`;
  } else if (recommendedOption && currentOption) {
    const areaNote =
      recommendedOption.paperAreaSavedPercentVsCurrent > 2
        ? `cuts paper waste by ~${recommendedOption.paperAreaSavedPercentVsCurrent}%`
        : 'packs pages cleanly';
    summaryHeadline = `Switch to ${recommendedOption.label} to save ${recommendedOption.sheetsSavedVsCurrent} ${recommendedOption.sheetsSavedVsCurrent === 1 ? 'sheet' : 'sheets'}`;
    summaryDetail = `${recommendedOption.label} (${recommendedOption.cols}×${recommendedOption.rows}) ${areaNote} — reducing your job from ${currentOption.physicalSheets} sheets (${currentOption.jobEfficiencyPercent}% efficiency) to ${recommendedOption.physicalSheets} sheets (${recommendedOption.jobEfficiencyPercent}% efficiency).`;
  } else if (!bestValid) {
    summaryHeadline = 'No valid paper option found for current margins & finished size';
    summaryDetail =
      'Reduce margins, gutters, or manual grid columns in Advanced settings so the finished page fits cleanly without shrinking.';
  }

  return {
    currentOptionId: currentOption?.id ?? null,
    currentIsOptimal,
    currentIsInvalid: Boolean(currentOption && !currentOption.isValid),
    summaryHeadline,
    summaryDetail,
    recommendedOption,
    options,
  };
}

export function buildAppliedConfigFromRecommendation(
  option: EvaluatedPaperOption,
  simpleConfig: SimpleConfig,
  advancedConfig: AdvancedConfig
): { nextSimple: SimpleConfig; nextAdvanced: AdvancedConfig } {
  const nextSimple: SimpleConfig = {
    ...simpleConfig,
    printingPaper: option.paperPreset,
    customPaperSizeMm:
      option.paperPreset === 'custom'
        ? {
            width: Math.min(option.paperDimensionsMm.width, option.paperDimensionsMm.height),
            height: Math.max(option.paperDimensionsMm.width, option.paperDimensionsMm.height),
          }
        : simpleConfig.customPaperSizeMm,
  };

  const nextAdvanced: AdvancedConfig = {
    ...advancedConfig,
    orientation: option.orientation,
  };

  return { nextSimple, nextAdvanced };
}
