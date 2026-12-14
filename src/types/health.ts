export type HealthSeverity = 'error' | 'warning' | 'info';

export type HealthCheckCategory =
  | 'structure'
  | 'mixed-dimensions'
  | 'orientation-inconsistency'
  | 'rotation-metadata'
  | 'blank-pages'
  | 'margins-boundary'
  | 'potential-clipping'
  | 'scaling-required'
  | 'low-res-images';

export interface HealthIssue {
  id: string;
  category: HealthCheckCategory;
  severity: HealthSeverity;
  title: string;
  message: string;
  affectedPages: number[];
  suggestedAction: string;
  uncertaintyNote?: string;
}

export interface PageHealthDetail {
  pageNumber: number;
  rawBoxWidthMm: number;
  rawBoxHeightMm: number;
  rawBoxOrientation: 'portrait' | 'landscape' | 'square';
  rotationMetadataDeg: number;
  effectiveWidthMm: number;
  effectiveHeightMm: number;
  effectiveOrientation: 'portrait' | 'landscape' | 'square';
  appearsBlank: boolean;
  hasTextOrVectorContent: boolean;
  rasterImageCount: number;
  lowestEstimatedImageDpi: number | null;
  cropSmallerThanMedia: boolean;
  minContentMarginMm: number | null;
  maxContentMarginMm: number | null;
  hasContentNearEdge: boolean;
  hasPotentialContentClipping: boolean;
  scaleToTargetPercent: number | null;
}

export interface PdfHealthReport {
  totalPagesInspected: number;
  overallStatus: HealthSeverity | 'healthy';
  errorCount: number;
  warningCount: number;
  infoCount: number;
  issues: HealthIssue[];
  blankPages: number[];
  rotatedPages: Array<{
    pageNumber: number;
    rotationDeg: number;
    rawOrientation: 'portrait' | 'landscape' | 'square';
    effectiveOrientation: 'portrait' | 'landscape' | 'square';
  }>;
  mixedDimensionPages: number[];
  orientationInconsistencyPages: number[];
  pageDetails: PageHealthDetail[];
  uncertaintyNotes: string[];
  inspectedAtIso: string;
}
