import type { PaperSizePreset, PrintSidedness } from './imposition';

export type PricingBasis = 'per-sheet' | 'per-side';

export interface PrintCostInputs {
  pricingBasis: PricingBasis;
  /** Editable rate for single-sided printing (₹). Null when paper is A3/custom and no rate entered yet. */
  singleSidedRate: number | null;
  /** Editable rate for double-sided printing (₹). Null when paper is A3/custom and no rate entered yet. */
  doubleSidedRate: number | null;
  /** Whether blank PDF sides (e.g. empty back side on 1-page job) count as billable in per-side mode */
  chargeBlankSides: boolean;
  /** Extra physical sheets kept for test prints / misfeeds */
  wastageSheets: number;
  /** Optional guillotine cutting or trimming fee (₹) */
  finishingCost: number;
  /** Optional binding / stapling / spiral fee (₹) */
  bindingCost: number;
  /** Optional packaging or miscellaneous charges (₹) */
  otherCharges: number;
}

export interface ModeCostBreakdown {
  mode: PrintSidedness;
  modeLabel: string;
  rate: number | null;
  isRateAvailable: boolean;
  physicalSheets: number;
  outputPdfSides: number;
  printedSides: number;
  blankPdfSides: number;
  billableSides: number;
  pagesPerSheet: number;
  wastageSheets: number;
  totalEstimatedSheets: number;
  basePrintingCost: number | null;
  wastageCost: number | null;
  printingCostWithWastage: number | null;
  extrasCost: number;
  totalEstimatedCost: number | null;
}

export interface PrintCostCalculationResult {
  paperPreset: PaperSizePreset;
  paperSizeLabel: string;
  usesIndicativeA4Defaults: boolean;
  rateUnavailableReason: string | null;
  selectedMode: PrintSidedness;
  pricingBasis: PricingBasis;
  originalPages: number;
  activePages: number;
  singleSided: ModeCostBreakdown;
  doubleSided: ModeCostBreakdown;
  selectedBreakdown: ModeCostBreakdown;
  cheaperMode: PrintSidedness | 'equal' | null;
  costDifferenceInr: number | null;
}
