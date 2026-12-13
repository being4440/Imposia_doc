from typing import Optional
from fastapi import APIRouter, File, Form, UploadFile

from app.api.upload import process_pdf_upload
from app.schemas.document import DocumentInspectionResponse, InspectionLimits
from app.services.pdf_inspector import get_configured_limits

router = APIRouter()


@router.get("/health")
async def health_check() -> dict:
    limits: InspectionLimits = get_configured_limits()
    return {"status": "ok", "limits": limits.model_dump()}


@router.post("/inspect", response_model=DocumentInspectionResponse)
async def inspect_pdf(
    file: UploadFile = File(...),
    password: Optional[str] = Form(default=None),
) -> DocumentInspectionResponse:
    return await process_pdf_upload(file=file, password=password)
