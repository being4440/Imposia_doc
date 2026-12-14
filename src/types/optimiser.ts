import type { DimensionsMm, PaperSizePreset } from './imposition';

export interface OptimiserCandidateInput {
  id: string;
  label: string;
  paperPreset: PaperSizePreset;
  customPaperSizeMm: DimensionsMm;
  orientation: 'portrait' | 'landscape';
}

export interface EvaluatedPaperOption {
  id: string;
  label: string;
  paperPreset: PaperSizePreset;
  paperDimensionsMm: DimensionsMm;
  orientation: 'portrait' | 'landscape';
  isCurrent: boolean;
  isValid: boolean;
  rejectionReason: string | null;
  cols: number;
  rows: number;
  pagesPerSide: number;
  pagesPerSheet: number;
  physicalSheets: number;
  outputPdfSides: number;
  scalePercent: number;
  autoRotatedCells: boolean;
  layoutFillPercent: number;
  jobEfficiencyPercent: number;
  wastePercent: number;
  totalPaperAreaCm2: number;
  sheetsSavedVsCurrent: number;
  paperAreaSavedPercentVsCurrent: number;
  notes: string[];
  isRecommended: boolean;
}

export interface PaperOptimisationReport {
  currentOptionId: string | null;
  currentIsOptimal: boolean;
  currentIsInvalid: boolean;
  summaryHeadline: string;
  summaryDetail: string;
  recommendedOption: EvaluatedPaperOption | null;
  options: EvaluatedPaperOption[];
}
