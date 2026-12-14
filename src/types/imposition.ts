export type PageSizePreset = 'A5' | 'A6' | 'A7' | 'custom';
export type PaperSizePreset = 'A4' | 'A3' | 'custom';
export type PrintSidedness = 'single' | 'double';

export type SheetOrientationOption = 'auto' | 'portrait' | 'landscape';
export type FlipEdgeOption = 'auto' | 'long-edge' | 'short-edge';
export type ReadingOrderOption = 'left-to-right' | 'cut-and-stack' | 'snake';
export type RotationOption = 'auto' | 0 | 90 | 180 | 270;
export type RotationCWOption = 0 | 90 | 180 | 270;
export type CutMarksOption = 'edge-ticks' | 'full-lines' | 'none';

export interface LogicalPageEntry {
  id: string;
  kind: 'source' | 'blank';
  sourcePageNumber: number | null; // 1-based original PDF page, or null for user-inserted blank
  extraRotationCW: RotationCWOption; // pre-imposition CW rotation applied in Page Manager
}

export interface ImpositionSequenceOptions {
  excludedPages?: number[];
  logicalSequence?: LogicalPageEntry[];
}

export interface DimensionsMm {
  width: number;
  height: number;
}

export interface MarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface SimpleConfig {
  finalPageSize: PageSizePreset;
  customPageSizeMm: DimensionsMm;
  printingPaper: PaperSizePreset;
  customPaperSizeMm: DimensionsMm;
  sidedness: PrintSidedness;
  applyFinishedSizeToAllPages?: boolean;
  applyPaperSizeToAllSheets?: boolean;
  applyOrientationToAllSheets?: boolean;
}

export interface SourceDimensionSummary {
  hasMixedDimensions: boolean;
  distinctSizesMm: Array<{
    widthMm: number;
    heightMm: number;
    labelMm: string;
    pageCount: number;
    samplePages: number[];
  }>;
  primaryWidthMm: number;
  primaryHeightMm: number;
}

export interface AdvancedConfig {
  orientation: SheetOrientationOption;
  cols: number | 'auto';
  rows: number | 'auto';
  marginsMm: MarginsMm;
  gutterXMm: number;
  gutterYMm: number;
  readingOrder: ReadingOrderOption;
  rotation: RotationOption;
  flipEdge: FlipEdgeOption;
  cutMarks: CutMarksOption;
  customCellOrder: number[] | null;
}

export interface SourcePageMetric {
  pageNumber: number; // 1-based
  cropXPt: number;
  cropYPt: number;
  cropWidthPt: number;
  cropHeightPt: number;
  rotationCW: number; // 0 | 90 | 180 | 270 from PDF /Rotate
  visualWidthPt: number;
  visualHeightPt: number;
}

export interface UploadedPdfInfo {
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  firstPageWidthMm: number;
  firstPageHeightMm: number;
  bytes: Uint8Array;
  thumbnails: string[];
  sourcePagesMeta?: SourcePageMetric[];
  isSample?: boolean;
}

export interface BoxPt {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DrawCommandPt {
  x: number;
  y: number;
  width: number;
  height: number;
  rotateCCW: number;
}

export interface SideCell {
  row: number;
  col: number;
  positionLabel: string; // e.g., "Top-left", "Top-right", "Left", "Right"
  slotIndex: number; // 0-based slot on sheet
  sourcePageNumber: number | null; // 1-based original page, or null for blank
  rotationDeg: number; // layout/duplex CCW rotation: 0, 90, 180, 270
  sourceRotationCW: number; // source PDF /Rotate CW degrees compensated: 0, 90, 180, 270
  extraRotationCW?: RotationCWOption; // user pre-imposition CW rotation
  isUserInsertedBlank?: boolean; // true when blank slot comes from an explicitly inserted blank page
  totalRotateCCW: number; // actual rotation passed to drawPage
  duplexTransform: string; // human-readable duplex transformation applied
  pieceLabel: string; // e.g., "Piece A", "Piece B"
  cellBoxPt: BoxPt; // full cell rectangle in PDF points (origin bottom-left)
  placementPt: BoxPt; // visual placed content bounding box in PDF points
  drawCommandPt: DrawCommandPt; // exact pdf-lib drawPage coordinates
}

export interface SheetPlan {
  sheetNumber: number; // 1-based physical sheet index
  frontCells: SideCell[];
  backCells: SideCell[] | null;
}

export interface StackPieceSummary {
  pieceIndex: number; // 0-based order
  pieceLabel: string; // "Piece A" or "Stack A"
  gridPositionLabel: string; // e.g. "Top-left", "Bottom-right"
  row: number;
  col: number;
  pagesInStack: Array<{
    sheetNumber: number;
    frontPage: number | null;
    backPage: number | null;
  }>;
  pageRangeText: string; // exact pages in this piece/stack
}

export interface CuttingLine {
  axis: 'vertical' | 'horizontal';
  positionMm: number;
  percent: number;
  orderIndex: number;
  label: string;
}

export interface PrinterInstructions {
  paperSizeLabel: string;
  orientationLabel: 'Portrait' | 'Landscape';
  sidednessLabel: 'Double-sided (2-sided)' | 'Single-sided (1-sided)';
  flipEdgeLabel: string;
  scaleLabel: string;
  pagesPerSheetLabel: string;
  bookletModeLabel: string;
  plainTextSummary: string;
}

export interface ComputedPlan {
  sheetWidthMm: number;
  sheetHeightMm: number;
  sheetWidthPt: number;
  sheetHeightPt: number;
  sheetOrientation: 'portrait' | 'landscape';
  paperOrientationSetting: SheetOrientationOption;
  targetPageWidthMm: number;
  targetPageHeightMm: number;
  applyFinishedSizeToAllPages: boolean;
  hasMixedSourceDimensions: boolean;
  sourceDimensionSummary: SourceDimensionSummary | null;
  cellWidthMm: number;
  cellHeightMm: number;
  cols: number;
  rows: number;
  pagesPerSide: number;
  autoRotatedCells: boolean;
  effectiveRotationDeg: number;
  duplexFlip: 'long-edge' | 'short-edge' | 'none';
  duplexTransformSummary: string;
  isTumbleFlip: boolean;
  marginsMm: MarginsMm;
  gutterXMm: number;
  gutterYMm: number;
  readingOrder: ReadingOrderOption;
  cutMarks: CutMarksOption;
  physicalSheets: number;
  pdfSides: number;
  sourcePageCount: number;
  excludedSourcePages?: number[];
  activeSourcePages?: number[];
  logicalSequence?: LogicalPageEntry[];
  insertedBlankPageCount?: number;
  finalPageCount: number;
  blankSlotCount: number;
  sheets: SheetPlan[];
  stackPiles: StackPieceSummary[];
  cuttingLines: CuttingLine[];
  collationInstructions: string;
  printerInstructions: PrinterInstructions;
  fitEfficiencyPercent: number;
  scaleDescription: string;
}

export type ValidationSeverity = 'ready' | 'warning' | 'error';

export interface ValidationCheckItem {
  id: string;
  label: string;
  status: ValidationSeverity;
  detail: string;
}

export interface PdfValidationReport {
  overallStatus: ValidationSeverity;
  headline: string;
  summaryMessage: string;
  checks: ValidationCheckItem[];
  warnings: string[];
  errors: string[];
  verifiedPageCount: number;
  validatedAtIso: string;
}

export interface ImpositionConfigSnapshot {
  sourceFileName: string;
  sourcePageCount: number;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  logicalSequence?: LogicalPageEntry[];
}

