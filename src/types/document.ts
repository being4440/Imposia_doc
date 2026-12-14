export type PageOrientation = 'portrait' | 'landscape' | 'square';
export type DominantOrientation = 'portrait' | 'landscape' | 'square' | 'mixed';

export interface PdfBoxInfo {
  x0_pt: number;
  y0_pt: number;
  x1_pt: number;
  y1_pt: number;
  width_pt: number;
  height_pt: number;
  width_mm: number;
  height_mm: number;
}

export interface InspectedPageInfo {
  page_number: number;
  width_pt: number;
  height_pt: number;
  width_mm: number;
  height_mm: number;
  orientation: PageOrientation;
  raw_orientation?: PageOrientation;
  rotation: number;
  appears_blank?: boolean;
  crop_smaller_than_media?: boolean;
  media_box: PdfBoxInfo;
  crop_box: PdfBoxInfo;
}

export interface DistinctPageSizeSummary {
  label_mm: string;
  width_mm: number;
  height_mm: number;
  orientation: PageOrientation;
  page_count: number;
  example_pages: number[];
}

export interface InspectionLimits {
  max_file_size_bytes: number;
  max_file_size_mb: number;
  max_pages: number;
}

export interface DocumentInspectionResponse {
  file_name: string;
  file_size_bytes: number;
  page_count: number;
  is_encrypted: boolean;
  has_mixed_dimensions: boolean;
  has_rotated_pages: boolean;
  dominant_orientation: DominantOrientation;
  portrait_count: number;
  landscape_count: number;
  square_count: number;
  primary_width_pt: number;
  primary_height_pt: number;
  primary_width_mm: number;
  primary_height_mm: number;
  distinct_sizes: DistinctPageSizeSummary[];
  mixed_size_warning: string | null;
  blank_pages?: number[];
  rotated_pages_detail?: Array<{
    page_number: number;
    rotation: number;
    raw_orientation: PageOrientation;
    effective_orientation: PageOrientation;
  }>;
  pages: InspectedPageInfo[];
  limits: InspectionLimits;
}

export interface PdfApiErrorPayload {
  code:
    | 'INVALID_FILE_TYPE'
    | 'FILE_TOO_LARGE'
    | 'EMPTY_FILE'
    | 'TOO_MANY_PAGES'
    | 'PDF_ENCRYPTED'
    | 'PDF_INVALID_PASSWORD'
    | 'PDF_CORRUPTED'
    | 'INSPECTION_FAILED';
  message: string;
  detail?: string;
}
