from typing import List, Literal, Optional
from pydantic import BaseModel, Field


PageOrientation = Literal["portrait", "landscape", "square"]
DominantOrientation = Literal["portrait", "landscape", "square", "mixed"]


class PdfBoxInfo(BaseModel):
    x0_pt: float
    y0_pt: float
    x1_pt: float
    y1_pt: float
    width_pt: float
    height_pt: float
    width_mm: float
    height_mm: float


class InspectedPageInfo(BaseModel):
    page_number: int = Field(ge=1)
    width_pt: float
    height_pt: float
    width_mm: float
    height_mm: float
    orientation: PageOrientation
    rotation: int
    media_box: PdfBoxInfo
    crop_box: PdfBoxInfo


class DistinctPageSizeSummary(BaseModel):
    label_mm: str
    width_mm: float
    height_mm: float
    orientation: PageOrientation
    page_count: int
    example_pages: List[int]


class InspectionLimits(BaseModel):
    max_file_size_bytes: int
    max_file_size_mb: int
    max_pages: int


class DocumentInspectionResponse(BaseModel):
    file_name: str
    file_size_bytes: int
    page_count: int
    is_encrypted: bool
    has_mixed_dimensions: bool
    has_rotated_pages: bool
    dominant_orientation: DominantOrientation
    portrait_count: int
    landscape_count: int
    square_count: int
    primary_width_pt: float
    primary_height_pt: float
    primary_width_mm: float
    primary_height_mm: float
    distinct_sizes: List[DistinctPageSizeSummary]
    mixed_size_warning: Optional[str] = None
    pages: List[InspectedPageInfo]
    limits: InspectionLimits


class PdfApiErrorPayload(BaseModel):
    code: str
    message: str
    detail: Optional[str] = None
