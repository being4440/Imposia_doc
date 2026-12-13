import os
from typing import Dict, List, Optional
import fitz  # PyMuPDF

from app.schemas.document import (
    DistinctPageSizeSummary,
    DocumentInspectionResponse,
    DominantOrientation,
    InspectedPageInfo,
    InspectionLimits,
    PageOrientation,
    PdfBoxInfo,
)

PT_TO_MM = 25.4 / 72.0


def get_configured_limits() -> InspectionLimits:
    max_mb = max(1, int(os.getenv("IMPOSIA_MAX_FILE_SIZE_MB", "50")))
    max_pages = max(1, int(os.getenv("IMPOSIA_MAX_PAGES", "500")))
    return InspectionLimits(
        max_file_size_bytes=max_mb * 1024 * 1024,
        max_file_size_mb=max_mb,
        max_pages=max_pages,
    )


class PdfInspectionError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        detail: Optional[str] = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.detail = detail


def _make_box(rect: fitz.Rect) -> PdfBoxInfo:
    w = max(0.0, float(rect.width))
    h = max(0.0, float(rect.height))
    return PdfBoxInfo(
        x0_pt=round(float(rect.x0), 2),
        y0_pt=round(float(rect.y0), 2),
        x1_pt=round(float(rect.x1), 2),
        y1_pt=round(float(rect.y1), 2),
        width_pt=round(w, 2),
        height_pt=round(h, 2),
        width_mm=round(w * PT_TO_MM, 1),
        height_mm=round(h * PT_TO_MM, 1),
    )


def _classify_orientation(width_pt: float, height_pt: float) -> PageOrientation:
    if abs(width_pt - height_pt) <= 1.5:
        return "square"
    return "landscape" if width_pt > height_pt else "portrait"


def inspect_pdf_file(
    file_path: str,
    file_name: str,
    file_size_bytes: int,
    password: Optional[str] = None,
    limits: Optional[InspectionLimits] = None,
) -> DocumentInspectionResponse:
    active_limits = limits or get_configured_limits()

    if file_size_bytes <= 0:
        raise PdfInspectionError(
            400,
            "EMPTY_FILE",
            "The uploaded file is empty. Please choose a valid PDF document.",
        )

    if file_size_bytes > active_limits.max_file_size_bytes:
        raise PdfInspectionError(
            413,
            "FILE_TOO_LARGE",
            f"This file exceeds the {active_limits.max_file_size_mb} MB upload limit.",
        )

    try:
        doc = fitz.open(file_path)
    except Exception as exc:
        raise PdfInspectionError(
            422,
            "PDF_CORRUPTED",
            "We could not read this PDF. It may be damaged or use an unsupported format.",
            str(exc),
        ) from exc

    try:
        is_encrypted = bool(doc.is_encrypted)
        if doc.needs_pass:
            if not password:
                raise PdfInspectionError(
                    422,
                    "PDF_ENCRYPTED",
                    "This PDF is password-protected. Enter the password to inspect it, or upload an unlocked PDF.",
                )
            if not doc.authenticate(password):
                raise PdfInspectionError(
                    422,
                    "PDF_INVALID_PASSWORD",
                    "Incorrect document password. Please check your password and try again.",
                )

        page_count = len(doc)
        if page_count < 1:
            raise PdfInspectionError(422, "PDF_CORRUPTED", "This PDF contains zero pages.")

        if page_count > active_limits.max_pages:
            raise PdfInspectionError(
                413,
                "TOO_MANY_PAGES",
                f"This PDF has {page_count} pages, which exceeds the {active_limits.max_pages}-page limit.",
            )

        pages: List[InspectedPageInfo] = []
        portrait_count = 0
        landscape_count = 0
        square_count = 0
        has_rotated_pages = False
        size_groups: Dict[str, dict] = {}

        for idx in range(page_count):
            page = doc[idx]
            rotation = int(page.rotation or 0) % 360
            if rotation != 0:
                has_rotated_pages = True

            media_box = _make_box(page.mediabox)
            crop_box = _make_box(page.cropbox)

            # page.rect already reflects CropBox + rotation in PyMuPDF
            eff_w = float(page.rect.width)
            eff_h = float(page.rect.height)
            eff_w_mm = round(eff_w * PT_TO_MM, 1)
            eff_h_mm = round(eff_h * PT_TO_MM, 1)
            orientation = _classify_orientation(eff_w, eff_h)

            if orientation == "portrait":
                portrait_count += 1
            elif orientation == "landscape":
                landscape_count += 1
            else:
                square_count += 1

            size_key = f"{round(eff_w_mm)} × {round(eff_h_mm)} mm"
            if size_key not in size_groups:
                size_groups[size_key] = {
                    "width_mm": eff_w_mm,
                    "height_mm": eff_h_mm,
                    "orientation": orientation,
                    "pages": [idx + 1],
                }
            else:
                size_groups[size_key]["pages"].append(idx + 1)

            pages.append(
                InspectedPageInfo(
                    page_number=idx + 1,
                    width_pt=round(eff_w, 2),
                    height_pt=round(eff_h, 2),
                    width_mm=eff_w_mm,
                    height_mm=eff_h_mm,
                    orientation=orientation,
                    rotation=rotation,
                    media_box=media_box,
                    crop_box=crop_box,
                )
            )

        distinct_sizes = sorted(
            [
                DistinctPageSizeSummary(
                    label_mm=label,
                    width_mm=info["width_mm"],
                    height_mm=info["height_mm"],
                    orientation=info["orientation"],
                    page_count=len(info["pages"]),
                    example_pages=info["pages"][:6],
                )
                for label, info in size_groups.items()
            ],
            key=lambda s: s.page_count,
            reverse=True,
        )

        has_mixed_dimensions = len(distinct_sizes) > 1
        non_zero = [
            name
            for name, cnt in (
                ("portrait", portrait_count),
                ("landscape", landscape_count),
                ("square", square_count),
            )
            if cnt > 0
        ]
        dominant: DominantOrientation = (
            "mixed" if len(non_zero) > 1 else (non_zero[0] if non_zero else "portrait")  # type: ignore
        )

        warning = None
        if has_mixed_dimensions:
            parts = [
                f"{s.label_mm} ({s.page_count} {'page' if s.page_count == 1 else 'pages'})"
                for s in distinct_sizes[:3]
            ]
            warning = (
                f"This document mixes {len(distinct_sizes)} different page sizes: "
                f"{', '.join(parts)}. Smaller or larger pages will be scaled to fit uniformly in the next phase."
            )

        first = pages[0]
        return DocumentInspectionResponse(
            file_name=file_name,
            file_size_bytes=file_size_bytes,
            page_count=page_count,
            is_encrypted=is_encrypted,
            has_mixed_dimensions=has_mixed_dimensions,
            has_rotated_pages=has_rotated_pages,
            dominant_orientation=dominant,
            portrait_count=portrait_count,
            landscape_count=landscape_count,
            square_count=square_count,
            primary_width_pt=first.width_pt,
            primary_height_pt=first.height_pt,
            primary_width_mm=first.width_mm,
            primary_height_mm=first.height_mm,
            distinct_sizes=distinct_sizes,
            mixed_size_warning=warning,
            pages=pages,
            limits=active_limits,
        )
    finally:
        doc.close()
