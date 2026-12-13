import os
import tempfile
from typing import Optional
from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.schemas.document import DocumentInspectionResponse
from app.services.pdf_inspector import (
    PdfInspectionError,
    get_configured_limits,
    inspect_pdf_file,
)

router = APIRouter()


async def process_pdf_upload(
    file: UploadFile,
    password: Optional[str] = None,
) -> DocumentInspectionResponse:
    limits = get_configured_limits()
    filename = os.path.basename(file.filename or "document.pdf")
    if not filename.lower().endswith(".pdf") and file.content_type not in (
        "application/pdf",
        "application/x-pdf",
        "application/octet-stream",
    ):
        raise HTTPException(
            status_code=400,
            detail={
                "code": "INVALID_FILE_TYPE",
                "message": "Only PDF (.pdf) files are supported.",
            },
        )

    temp_path: Optional[str] = None
    try:
        fd, temp_path = tempfile.mkstemp(prefix="imposia_", suffix=".pdf")
        total_bytes = 0
        with os.fdopen(fd, "wb") as out:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > limits.max_file_size_bytes:
                    raise PdfInspectionError(
                        413,
                        "FILE_TOO_LARGE",
                        f"This file exceeds the {limits.max_file_size_mb} MB upload limit.",
                    )
                out.write(chunk)

        return inspect_pdf_file(
            file_path=temp_path,
            file_name=filename,
            file_size_bytes=total_bytes,
            password=password,
            limits=limits,
        )
    except PdfInspectionError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={
                "code": exc.code,
                "message": exc.message,
                "detail": exc.detail,
            },
        ) from exc
    finally:
        if temp_path and os.path.exists(temp_path):
            os.unlink(temp_path)


@router.post("/upload", response_model=DocumentInspectionResponse)
async def upload_pdf(
    file: UploadFile = File(...),
    password: Optional[str] = Form(default=None),
) -> DocumentInspectionResponse:
    return await process_pdf_upload(file=file, password=password)
