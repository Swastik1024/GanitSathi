from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from .config import load_config
from .pipeline import process_scan_bytes
from .validators import ALLOWED_CONTENT_TYPES, detect_file_magic

app = FastAPI(
    title="GanitSathi OMR Service",
    version="0.2.0",
    docs_url="/docs",
    redoc_url=None,
)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str


class QualityMetrics(BaseModel):
    width: int
    height: int
    brightness: float
    blur_score: float
    passed: bool


class QrVerificationResult(BaseModel):
    found: bool
    valid: bool
    template_version: str | None = None
    exam_id: str | None = None
    sheet_serial: str | None = None
    error: str | None = None


class RollDigitScore(BaseModel):
    digit: str
    score: float
    classification: Literal["EMPTY", "FILLED", "AMBIGUOUS"]


class RollColumnResult(BaseModel):
    column_index: int
    label: str
    selected_digit: str | None = None
    needs_review: bool
    digits: list[RollDigitScore]


class RollNumberResult(BaseModel):
    code: str | None = None
    needs_review: bool
    columns: list[RollColumnResult]


class AnswerResult(BaseModel):
    question_number: int
    detected_option: str | None = None
    state: Literal["SINGLE_MARK", "BLANK", "MULTIPLE_MARK", "AMBIGUOUS"]
    confidence_score: float
    option_states: dict[str, str]
    option_scores: dict[str, float]


class ProcessScanResponse(BaseModel):
    status: Literal["READY_FOR_SCORING", "MANUAL_REVIEW", "RESCAN_REQUIRED"]
    template_version: str
    review_reasons: list[str] = Field(default_factory=list)
    quality: QualityMetrics
    qr: QrVerificationResult
    roll_number: RollNumberResult
    answers: list[AnswerResult]
    overlay_png_base64: str | None = None


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Service liveness endpoint."""
    return HealthResponse(
        status="ok",
        service="ganitsathi-omr-service",
        version=app.version,
    )


@app.post("/process-scan", response_model=ProcessScanResponse)
async def process_scan(
    file: UploadFile = File(...),
    total_questions: int = Form(20, ge=1, le=60),
    expected_exam_id: str | None = Form(None),
) -> ProcessScanResponse:
    """
    6-stage OpenCV OMR pipeline:
    1. Quality check (blur, brightness, crop)
    2. Fiducial marker detection & A4 perspective warp
    3. QR decode + HMAC-SHA256 & template version verification
    4. Inner-ROI bubble darkness scoring (configurable thresholds)
    5. Roll number (leading zeroes preserved) & answer classification
    6. Annotated debug overlay PNG (green / amber / red)
    """
    cfg = load_config()

    if file.content_type and file.content_type.lower() not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Allowed: image/jpeg, image/png, application/pdf.",
        )

    data = await file.read(cfg.max_upload_bytes + 1)
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(data) > cfg.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds 10 MB limit.")

    file_kind = detect_file_magic(data)
    if file_kind is None:
        raise HTTPException(
            status_code=400,
            detail="Invalid file magic bytes. Only real JPEG, PNG, or PDF files are accepted.",
        )

    result = process_scan_bytes(
        data=data,
        file_kind=file_kind,
        total_questions=total_questions,
        cfg=cfg,
        expected_exam_id=expected_exam_id.strip() if expected_exam_id else None,
    )

    return ProcessScanResponse(**result.payload)
