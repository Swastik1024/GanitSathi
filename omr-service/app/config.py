import os
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _float_env(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return float(raw.strip())


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return int(raw.strip())


def _bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes"}


@dataclass(frozen=True)
class OmrConfig:
    template_path: Path
    expected_template_version: str
    qr_hmac_secret: str
    require_qr_signature: bool
    max_upload_bytes: int
    # Stage 1: Image quality thresholds
    min_width_px: int
    min_height_px: int
    blur_laplacian_min: float
    brightness_min: float
    brightness_max: float
    # Stage 4: Calibrated bubble fill thresholds (inner ROI darkness score 0.0–1.0)
    bubble_empty_max: float
    bubble_filled_min: float
    inner_roi_scale: float
    # Overlay export
    overlay_dir: Path
    overlay_width_px: int


def load_config() -> OmrConfig:
    return OmrConfig(
        template_path=Path(
            os.getenv("OMR_TEMPLATE_PATH", str(BASE_DIR / "template-v1.0-coords.json"))
        ),
        expected_template_version=os.getenv("OMR_EXPECTED_TEMPLATE_VERSION", "v1.0"),
        qr_hmac_secret=os.getenv("QR_HMAC_SECRET", ""),
        require_qr_signature=_bool_env("OMR_REQUIRE_QR_SIGNATURE", True),
        max_upload_bytes=_int_env("OMR_MAX_UPLOAD_BYTES", 10 * 1024 * 1024),
        min_width_px=_int_env("OMR_MIN_WIDTH_PX", 600),
        min_height_px=_int_env("OMR_MIN_HEIGHT_PX", 800),
        blur_laplacian_min=_float_env("OMR_BLUR_LAPLACIAN_MIN", 55.0),
        brightness_min=_float_env("OMR_BRIGHTNESS_MIN", 65.0),
        brightness_max=_float_env("OMR_BRIGHTNESS_MAX", 252.0),
        bubble_empty_max=_float_env("OMR_BUBBLE_EMPTY_MAX", 0.24),
        bubble_filled_min=_float_env("OMR_BUBBLE_FILLED_MIN", 0.42),
        inner_roi_scale=_float_env("OMR_INNER_ROI_SCALE", 1.0),
        overlay_dir=Path(os.getenv("OMR_OVERLAY_DIR", str(BASE_DIR / "uploads" / "overlays"))),
        overlay_width_px=_int_env("OMR_OVERLAY_WIDTH_PX", 1240),
    )
