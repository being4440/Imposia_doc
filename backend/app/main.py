from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.inspection import router as inspection_router
from app.api.upload import router as upload_router

app = FastAPI(
    title="Imposia Doc Inspection API",
    version="0.2.0",
    description="PDF upload validation and PyMuPDF document inspection API for Imposia Doc.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(upload_router, prefix="/api", tags=["upload"])
app.include_router(inspection_router, prefix="/api", tags=["inspection"])
