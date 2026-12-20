from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(
    title="GanitSathi OMR Service",
    version="0.1.0",
    docs_url="/docs",
    redoc_url=None,
)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Service liveness endpoint. OMR processing engine is not implemented yet."""
    return HealthResponse(
        status="ok",
        service="ganitsathi-omr-service",
        version=app.version,
    )
