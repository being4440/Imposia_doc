import os
import tempfile
import fitz
import pytest

from app.services.pdf_inspector import PdfInspectionError, inspect_pdf_file

MM_TO_PT = 72.0 / 25.4


def _save_temp_pdf(builder) -> str:
    fd, path = tempfile.mkstemp(suffix=".pdf")
    os.close(fd)
    doc = fitz.open()
    builder(doc)
    doc.save(path)
    doc.close()
    return path


def test_portrait_and_landscape_detection():
    def build(doc):
        doc.new_page(width=210 * MM_TO_PT, height=297 * MM_TO_PT)
        doc.new_page(width=297 * MM_TO_PT, height=210 * MM_TO_PT)

    path = _save_temp_pdf(build)
    try:
        res = inspect_pdf_file(path, "mixed-orient.pdf", os.path.getsize(path))
        assert res.page_count == 2
        assert res.dominant_orientation == "mixed"
        assert res.portrait_count == 1
        assert res.landscape_count == 1
        assert res.has_mixed_dimensions is True
    finally:
        os.unlink(path)


def test_rotated_pages_and_multipage():
    def build(doc):
        for angle in (0, 90, 180, 270):
            page = doc.new_page(width=148 * MM_TO_PT, height=210 * MM_TO_PT)
            page.set_rotation(angle)

    path = _save_temp_pdf(build)
    try:
        res = inspect_pdf_file(path, "rotated.pdf", os.path.getsize(path))
        assert res.page_count == 4
        assert res.has_rotated_pages is True
        assert res.pages[1].rotation == 90
        assert res.pages[1].orientation == "landscape"
        assert res.pages[2].orientation == "portrait"
    finally:
        os.unlink(path)


def test_corrupted_pdf_raises():
    fd, path = tempfile.mkstemp(suffix=".pdf")
    with os.fdopen(fd, "wb") as f:
        f.write(b"%PDF-1.7 broken")
    try:
        with pytest.raises(PdfInspectionError) as exc:
            inspect_pdf_file(path, "corrupted.pdf", 16)
        assert exc.value.code == "PDF_CORRUPTED"
    finally:
        os.unlink(path)
