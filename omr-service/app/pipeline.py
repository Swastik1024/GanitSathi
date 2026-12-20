import base64
import hashlib
import hmac
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from .config import OmrConfig

try:
    from pyzbar.pyzbar import decode as pyzbar_decode  # type: ignore[import-untyped]
except Exception:
    pyzbar_decode = None


_TEMPLATE_CACHE: dict[Path, dict[str, Any]] = {}


def load_template(template_path: Path) -> dict[str, Any]:
    resolved = template_path.resolve()
    if resolved not in _TEMPLATE_CACHE:
        with resolved.open("r", encoding="utf-8") as fh:
            _TEMPLATE_CACHE[resolved] = json.load(fh)
    return _TEMPLATE_CACHE[resolved]


def _decode_image_bytes(data: bytes, file_kind: str) -> np.ndarray | None:
    if file_kind == "pdf":
        # Try optional PDF rasterizers if available in the environment.
        try:
            import fitz  # type: ignore[import-untyped]

            doc = fitz.open(stream=data, filetype="pdf")
            if doc.page_count < 1:
                return None
            page = doc.load_page(0)
            pix = page.get_pixmap(dpi=200)
            arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
            if pix.n == 4:
                return cv2.cvtColor(arr, cv2.COLOR_RGBA2BGR)
            if pix.n == 3:
                return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
            return cv2.cvtColor(arr, cv2.COLOR_GRAY2BGR)
        except ImportError:
            return None

    arr = np.frombuffer(data, dtype=np.uint8)
    image = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return image


def _quality_check(image: np.ndarray, cfg: OmrConfig) -> dict[str, Any]:
    h, w = image.shape[:2]
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    brightness = float(np.mean(gray))
    blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    reasons: list[str] = []
    if w < cfg.min_width_px or h < cfg.min_height_px:
        reasons.append(
            f"Image resolution too low or cropped ({w}x{h}; minimum {cfg.min_width_px}x{cfg.min_height_px})."
        )
    if brightness < cfg.brightness_min:
        reasons.append(
            f"Image is too dark (mean brightness {brightness:.1f} < {cfg.brightness_min:.1f})."
        )
    elif brightness > cfg.brightness_max:
        reasons.append(
            f"Image is overly washed out or blank (mean brightness {brightness:.1f} > {cfg.brightness_max:.1f})."
        )
    if blur_score < cfg.blur_laplacian_min:
        reasons.append(
            f"Image is too blurry (sharpness {blur_score:.1f} < {cfg.blur_laplacian_min:.1f})."
        )

    return {
        "width": w,
        "height": h,
        "brightness": round(brightness, 2),
        "blur_score": round(blur_score, 2),
        "passed": len(reasons) == 0,
        "reasons": reasons,
    }


def _detect_fiducial_markers(gray: np.ndarray) -> dict[str, tuple[float, float]] | None:
    """Detect the 4 solid black square corner fiducial markers in each quadrant."""
    h, w = gray.shape[:2]
    img_area = float(h * w)
    # Use Otsu threshold with gentle blur to isolate solid black corner squares reliably.
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    _, thresh = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)

    contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    # Corner markers on A4 are ~10x10 mm (≈0.16% of total A4 area). Allow generous phone-scan scaling.
    min_area = img_area * 0.0004
    max_area = img_area * 0.03

    mid_x = w * 0.5
    mid_y = h * 0.5
    corners = {
        "top_left": (0.0, 0.0),
        "top_right": (float(w), 0.0),
        "bottom_left": (0.0, float(h)),
        "bottom_right": (float(w), float(h)),
    }

    best: dict[str, tuple[float, tuple[float, float]]] = {}

    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < min_area or area > max_area:
            continue

        x, y, bw, bh = cv2.boundingRect(cnt)
        if bh == 0 or bw == 0:
            continue
        aspect = bw / float(bh)
        if aspect < 0.65 or aspect > 1.55:
            continue

        rect_area = float(bw * bh)
        fill_ratio = area / rect_area
        if fill_ratio < 0.72:
            continue

        cx = x + bw / 2.0
        cy = y + bh / 2.0

        # Ensure candidate lies in the outer band of its quadrant (not deep in the middle)
        if cx < mid_x and cy < mid_y:
            quad = "top_left"
        elif cx >= mid_x and cy < mid_y:
            quad = "top_right"
        elif cx < mid_x and cy >= mid_y:
            quad = "bottom_left"
        else:
            quad = "bottom_right"

        target_x, target_y = corners[quad]
        dist = float(np.hypot(cx - target_x, cy - target_y))
        # Prefer the outermost solid square close to the image corner; tie-break softly by area.
        score = dist - 0.02 * np.sqrt(area)
        if quad not in best or score < best[quad][0]:
            best[quad] = (score, (cx, cy))

    if len(best) != 4:
        return None

    return {quad: coords for quad, (_, coords) in best.items()}


def _warp_to_canonical_a4(
    image: np.ndarray,
    detected: dict[str, tuple[float, float]],
    template: dict[str, Any],
) -> np.ndarray:
    markers = template["fiducial_markers"]
    order = ["top_left", "top_right", "bottom_right", "bottom_left"]
    src = np.array([detected[k] for k in order], dtype=np.float32)
    dst = np.array(
        [[markers[k]["center_x_px"], markers[k]["center_y_px"]] for k in order],
        dtype=np.float32,
    )
    matrix = cv2.getPerspectiveTransform(src, dst)
    out_w = int(template["page"]["width_px"])
    out_h = int(template["page"]["height_px"])
    return cv2.warpPerspective(
        image,
        matrix,
        (out_w, out_h),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(255, 255, 255),
    )


def _decode_qr_text(crop: np.ndarray) -> str | None:
    if pyzbar_decode is not None:
        try:
            decoded = pyzbar_decode(crop)
            if decoded:
                return decoded[0].data.decode("utf-8")
        except Exception:
            pass

    detector = cv2.QRCodeDetector()
    text, _, _ = detector.detectAndDecode(crop)
    if text:
        return text

    # Retry with Otsu binarization on slightly faint QR prints.
    gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY) if crop.ndim == 3 else crop
    _, bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    text, _, _ = detector.detectAndDecode(bw)
    return text or None


def _verify_qr(
    warped: np.ndarray,
    template: dict[str, Any],
    cfg: OmrConfig,
    expected_exam_id: str | None,
) -> dict[str, Any]:
    px_per_mm = float(template["page"]["px_per_mm"])
    qr_img = template["qr_region"]["image"]
    pad = int(4 * px_per_mm)
    h, w = warped.shape[:2]

    x1 = max(0, int(qr_img["x_mm"] * px_per_mm) - pad)
    y1 = max(0, int(qr_img["y_mm"] * px_per_mm) - pad)
    x2 = min(w, int((qr_img["x_mm"] + qr_img["width_mm"]) * px_per_mm) + pad)
    y2 = min(h, int((qr_img["y_mm"] + qr_img["height_mm"]) * px_per_mm) + pad)

    crop = warped[y1:y2, x1:x2]
    raw_text = _decode_qr_text(crop)
    if not raw_text:
        return {
            "found": False,
            "valid": False,
            "template_version": None,
            "exam_id": None,
            "sheet_serial": None,
            "error": "QR code could not be decoded from the sheet.",
        }

    try:
        payload = json.loads(raw_text)
    except Exception:
        return {
            "found": True,
            "valid": False,
            "template_version": None,
            "exam_id": None,
            "sheet_serial": None,
            "error": "QR code payload is not valid JSON.",
        }

    if not isinstance(payload, dict):
        return {
            "found": True,
            "valid": False,
            "template_version": None,
            "exam_id": None,
            "sheet_serial": None,
            "error": "QR code payload must be a JSON object.",
        }

    allowed_keys = {"exam_id", "template_version", "sheet_serial", "sig"}
    extra_keys = set(payload.keys()) - allowed_keys
    if extra_keys:
        return {
            "found": True,
            "valid": False,
            "template_version": None,
            "exam_id": None,
            "sheet_serial": None,
            "error": f"QR code contains disallowed fields: {sorted(extra_keys)}.",
        }

    exam_id = payload.get("exam_id")
    template_version = payload.get("template_version")
    sheet_serial = payload.get("sheet_serial")
    sig = payload.get("sig")

    if not all(isinstance(v, str) and len(v) > 0 for v in (exam_id, template_version, sheet_serial, sig)):
        return {
            "found": True,
            "valid": False,
            "template_version": template_version if isinstance(template_version, str) else None,
            "exam_id": exam_id if isinstance(exam_id, str) else None,
            "sheet_serial": sheet_serial if isinstance(sheet_serial, str) else None,
            "error": "QR code is missing required fields (exam_id, template_version, sheet_serial, sig).",
        }

    if template_version != cfg.expected_template_version:
        return {
            "found": True,
            "valid": False,
            "template_version": template_version,
            "exam_id": exam_id,
            "sheet_serial": sheet_serial,
            "error": f"Template version mismatch (got {template_version}, expected {cfg.expected_template_version}).",
        }

    if expected_exam_id and exam_id != expected_exam_id:
        return {
            "found": True,
            "valid": False,
            "template_version": template_version,
            "exam_id": exam_id,
            "sheet_serial": sheet_serial,
            "error": "QR code exam_id does not match the selected exam.",
        }

    if cfg.require_qr_signature:
        if not cfg.qr_hmac_secret:
            return {
                "found": True,
                "valid": False,
                "template_version": template_version,
                "exam_id": exam_id,
                "sheet_serial": sheet_serial,
                "error": "QR_HMAC_SECRET is not configured on omr-service; cannot verify signature.",
            }

        canonical = f"{exam_id}|{template_version}|{sheet_serial}".encode("utf-8")
        expected_sig = hmac.new(
            cfg.qr_hmac_secret.encode("utf-8"),
            canonical,
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(sig.lower(), expected_sig.lower()):
            return {
                "found": True,
                "valid": False,
                "template_version": template_version,
                "exam_id": exam_id,
                "sheet_serial": sheet_serial,
                "error": "QR HMAC-SHA256 signature verification failed (possible tampering).",
            }

    return {
        "found": True,
        "valid": True,
        "template_version": template_version,
        "exam_id": exam_id,
        "sheet_serial": sheet_serial,
        "error": None,
    }


def _score_bubble_inner_roi(
    gray: np.ndarray,
    cx: int,
    cy: int,
    inner_radius_px: int,
    outer_radius_px: int,
) -> float:
    """
    Compute normalized darkness score (0.0 = blank white paper, 1.0 = solid dark fill)
    strictly inside the inner ROI circle so printed bubble borders are ignored.
    """
    h, w = gray.shape[:2]
    pad = int(outer_radius_px * 1.9)
    x1 = max(0, cx - pad)
    y1 = max(0, cy - pad)
    x2 = min(w, cx + pad + 1)
    y2 = min(h, cy + pad + 1)

    patch = gray[y1:y2, x1:x2]
    yy, xx = np.ogrid[y1:y2, x1:x2]
    dist_sq = (xx - cx) ** 2 + (yy - cy) ** 2

    inner_mask = dist_sq <= (inner_radius_px ** 2)
    # Local paper reference ring well outside the printed circle border
    bg_mask = (dist_sq >= int((outer_radius_px * 1.35) ** 2)) & (
        dist_sq <= int((outer_radius_px * 1.85) ** 2)
    )

    inner_pixels = patch[inner_mask]
    if inner_pixels.size == 0:
        return 0.0

    bg_pixels = patch[bg_mask]
    paper_white = float(np.percentile(bg_pixels, 90)) if bg_pixels.size > 0 else 245.0
    paper_white = max(paper_white, 120.0)

    # Combine relative mean darkness and dark-pixel fill ratio inside the inner ROI.
    mean_inner = float(np.mean(inner_pixels))
    mean_darkness = np.clip((paper_white - mean_inner) / (paper_white * 0.85), 0.0, 1.0)
    dark_threshold = paper_white * 0.52
    fill_ratio = float(np.mean(inner_pixels < dark_threshold))

    return round(float(np.clip(0.55 * mean_darkness + 0.45 * fill_ratio, 0.0, 1.0)), 4)


def _classify_score(score: float, cfg: OmrConfig) -> str:
    if score >= cfg.bubble_filled_min:
        return "FILLED"
    if score < cfg.bubble_empty_max:
        return "EMPTY"
    return "AMBIGUOUS"


def _draw_overlay(
    warped: np.ndarray,
    template: dict[str, Any],
    cfg: OmrConfig,
    roll_result: dict[str, Any],
    answers_result: list[dict[str, Any]],
    qr_result: dict[str, Any],
    overall_status: str,
) -> bytes:
    overlay = warped.copy()
    px_per_mm = float(template["page"]["px_per_mm"])

    GREEN = (129, 185, 16)   # #10B981 confident fill
    AMBER = (11, 158, 245)   # #F59E0B ambiguous / manual review
    RED = (68, 68, 239)      # #EF4444 multiple / invalid
    SLATE = (180, 170, 160)  # empty

    # Highlight QR region
    qr_box = template["qr_region"]["region"]
    qr_color = GREEN if qr_result["valid"] else RED
    cv2.rectangle(
        overlay,
        (int(qr_box["x_mm"] * px_per_mm), int(qr_box["y_mm"] * px_per_mm)),
        (
            int((qr_box["x_mm"] + qr_box["width_mm"]) * px_per_mm),
            int((qr_box["y_mm"] + qr_box["height_mm"]) * px_per_mm),
        ),
        qr_color,
        6,
    )

    # Highlight roll-number bubbles
    for col in roll_result["columns"]:
        col_needs_review = col["needs_review"]
        for d in col["digits"]:
            cx = int(d["center_x_px"])
            cy = int(d["center_y_px"])
            rad = int(d["radius_mm"] * px_per_mm)
            cls = d["classification"]
            if cls == "FILLED" and not col_needs_review:
                cv2.circle(overlay, (cx, cy), rad + 3, GREEN, 6)
            elif cls == "FILLED" and col_needs_review:
                cv2.circle(overlay, (cx, cy), rad + 3, RED, 6)
            elif cls == "AMBIGUOUS":
                cv2.circle(overlay, (cx, cy), rad + 3, AMBER, 6)
            else:
                cv2.circle(overlay, (cx, cy), rad, SLATE, 2)

    # Highlight answer bubbles
    questions_map = {q["question_number"]: q for q in template["answer_grid"]["questions"]}
    for ans in answers_result:
        q_meta = questions_map.get(ans["question_number"])
        if not q_meta:
            continue
        state = ans["state"]
        for opt, b in q_meta["options"].items():
            cx = int(b["center_x_px"])
            cy = int(b["center_y_px"])
            rad = int(b["radius_mm"] * px_per_mm)
            opt_cls = ans["option_states"][opt]
            if opt_cls == "FILLED" and state == "SINGLE_MARK":
                cv2.circle(overlay, (cx, cy), rad + 3, GREEN, 6)
            elif opt_cls == "FILLED" and state == "MULTIPLE_MARK":
                cv2.circle(overlay, (cx, cy), rad + 3, RED, 6)
            elif opt_cls == "AMBIGUOUS":
                cv2.circle(overlay, (cx, cy), rad + 3, AMBER, 6)
            else:
                cv2.circle(overlay, (cx, cy), rad, SLATE, 2)

    # Top status banner
    banner_color = GREEN if overall_status == "READY_FOR_SCORING" else AMBER
    cv2.rectangle(overlay, (0, 0), (overlay.shape[1], 72), banner_color, -1)
    roll_label = roll_result["code"] or "UNREADABLE"
    cv2.putText(
        overlay,
        f"STATUS: {overall_status}  |  ROLL: {roll_label}  |  QR: {'OK' if qr_result['valid'] else 'INVALID'}",
        (36, 48),
        cv2.FONT_HERSHEY_SIMPLEX,
        1.15,
        (255, 255, 255),
        3,
        cv2.LINE_AA,
    )

    # Resize down for crisp, fast browser preview
    target_w = cfg.overlay_width_px
    scale = target_w / float(overlay.shape[1])
    target_h = int(overlay.shape[0] * scale)
    resized = cv2.resize(overlay, (target_w, target_h), interpolation=cv2.INTER_AREA)

    ok, buf = cv2.imencode(".png", resized)
    if not ok:
        raise RuntimeError("Failed to encode debug overlay PNG.")
    return buf.tobytes()


@dataclass
class ScanPipelineResult:
    payload: dict[str, Any]
    overlay_bytes: bytes | None


def process_scan_bytes(
    data: bytes,
    file_kind: str,
    total_questions: int,
    cfg: OmrConfig,
    expected_exam_id: str | None = None,
) -> ScanPipelineResult:
    template = load_template(cfg.template_path)
    max_q = int(template["answer_grid"]["max_questions"])
    clamped_q = min(max(total_questions, 1), max_q)

    image = _decode_image_bytes(data, file_kind)
    if image is None:
        reason = (
            "PDF rasterization is unavailable (install pymupdf) — please upload a JPG or PNG scan."
            if file_kind == "pdf"
            else "Could not decode image bytes."
        )
        return ScanPipelineResult(
            payload={
                "status": "RESCAN_REQUIRED",
                "template_version": template["template_version"],
                "review_reasons": [reason],
                "quality": {"passed": False, "width": 0, "height": 0, "brightness": 0.0, "blur_score": 0.0},
                "qr": {"found": False, "valid": False, "template_version": None, "exam_id": None, "sheet_serial": None, "error": None},
                "roll_number": {"code": None, "needs_review": True, "columns": []},
                "answers": [],
                "overlay_png_base64": None,
            },
            overlay_bytes=None,
        )

    # Stage 1: Quality check
    quality = _quality_check(image, cfg)
    if not quality["passed"]:
        return ScanPipelineResult(
            payload={
                "status": "RESCAN_REQUIRED",
                "template_version": template["template_version"],
                "review_reasons": quality["reasons"],
                "quality": {k: v for k, v in quality.items() if k != "reasons"},
                "qr": {"found": False, "valid": False, "template_version": None, "exam_id": None, "sheet_serial": None, "error": None},
                "roll_number": {"code": None, "needs_review": True, "columns": []},
                "answers": [],
                "overlay_png_base64": None,
            },
            overlay_bytes=None,
        )

    # Stage 2: Fiducial corner marker registration + perspective warp
    gray_raw = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    markers = _detect_fiducial_markers(gray_raw)
    if markers is None:
        return ScanPipelineResult(
            payload={
                "status": "RESCAN_REQUIRED",
                "template_version": template["template_version"],
                "review_reasons": [
                    "Could not detect all 4 black corner fiducial markers. Ensure the entire A4 sheet is visible and uncropped."
                ],
                "quality": {k: v for k, v in quality.items() if k != "reasons"},
                "qr": {"found": False, "valid": False, "template_version": None, "exam_id": None, "sheet_serial": None, "error": None},
                "roll_number": {"code": None, "needs_review": True, "columns": []},
                "answers": [],
                "overlay_png_base64": None,
            },
            overlay_bytes=None,
        )

    warped = _warp_to_canonical_a4(image, markers, template)
    warped_gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    px_per_mm = float(template["page"]["px_per_mm"])

    review_reasons: list[str] = []

    # Stage 3: QR verification
    qr_result = _verify_qr(warped, template, cfg, expected_exam_id)
    if not qr_result["valid"]:
        review_reasons.append(qr_result["error"] or "QR verification failed.")

    # Stage 4 & 5A: Roll number bubble grid (3 columns, preserving leading zeroes like "001")
    roll_columns_out: list[dict[str, Any]] = []
    roll_chars: list[str] = []
    roll_needs_review = False

    for col in template["roll_number_grid"]["columns"]:
        digits_out = []
        filled_digits: list[str] = []
        ambiguous_digits: list[str] = []

        for b in col["digits"]:
            inner_r = max(4, int(b["inner_roi_radius_mm"] * px_per_mm * cfg.inner_roi_scale))
            outer_r = max(inner_r + 2, int(b["radius_mm"] * px_per_mm))
            score = _score_bubble_inner_roi(
                warped_gray, int(b["center_x_px"]), int(b["center_y_px"]), inner_r, outer_r
            )
            cls = _classify_score(score, cfg)
            if cls == "FILLED":
                filled_digits.append(b["digit"])
            elif cls == "AMBIGUOUS":
                ambiguous_digits.append(b["digit"])

            digits_out.append(
                {
                    "digit": b["digit"],
                    "score": score,
                    "classification": cls,
                    "center_x_px": b["center_x_px"],
                    "center_y_px": b["center_y_px"],
                    "radius_mm": b["radius_mm"],
                }
            )

        col_review = False
        if len(filled_digits) == 1 and len(ambiguous_digits) == 0:
            selected_digit = filled_digits[0]
            roll_chars.append(selected_digit)
        else:
            col_review = True
            roll_needs_review = True
            roll_chars.append("?")
            if len(filled_digits) == 0 and len(ambiguous_digits) == 0:
                review_reasons.append(f"Roll number column {col['column_index'] + 1} ({col['label']}) is blank.")
            elif len(filled_digits) > 1:
                review_reasons.append(
                    f"Roll number column {col['column_index'] + 1} ({col['label']}) has multiple marks: {filled_digits}."
                )
            else:
                review_reasons.append(
                    f"Roll number column {col['column_index'] + 1} ({col['label']}) has ambiguous mark(s): {ambiguous_digits}."
                )

        roll_columns_out.append(
            {
                "column_index": col["column_index"],
                "label": col["label"],
                "selected_digit": None if col_review else filled_digits[0],
                "needs_review": col_review,
                "digits": digits_out,
            }
        )

    detected_roll_code = None if all(c == "?" for c in roll_chars) else "".join(roll_chars)
    roll_result = {
        "code": detected_roll_code,
        "needs_review": roll_needs_review,
        "columns": roll_columns_out,
    }

    # Stage 4 & 5B: MCQ Answer bubbles (1..total_questions)
    answers_out: list[dict[str, Any]] = []
    for i in range(clamped_q):
        q = template["answer_grid"]["questions"][i]
        option_scores: dict[str, float] = {}
        option_states: dict[str, str] = {}
        filled_opts: list[str] = []
        ambiguous_opts: list[str] = []

        for opt in ("A", "B", "C", "D"):
            b = q["options"][opt]
            inner_r = max(4, int(b["inner_roi_radius_mm"] * px_per_mm * cfg.inner_roi_scale))
            outer_r = max(inner_r + 2, int(b["radius_mm"] * px_per_mm))
            score = _score_bubble_inner_roi(
                warped_gray, int(b["center_x_px"]), int(b["center_y_px"]), inner_r, outer_r
            )
            cls = _classify_score(score, cfg)
            option_scores[opt] = score
            option_states[opt] = cls
            if cls == "FILLED":
                filled_opts.append(opt)
            elif cls == "AMBIGUOUS":
                ambiguous_opts.append(opt)

        max_score = max(option_scores.values()) if option_scores else 0.0
        if len(filled_opts) == 1 and len(ambiguous_opts) == 0:
            state = "SINGLE_MARK"
            detected_option = filled_opts[0]
            confidence = round(float(max_score), 4)
        elif len(filled_opts) == 0 and len(ambiguous_opts) == 0:
            state = "BLANK"
            detected_option = None
            confidence = round(float(1.0 - max_score), 4)
        elif len(filled_opts) > 1:
            state = "MULTIPLE_MARK"
            detected_option = None
            confidence = round(float(max_score), 4)
            review_reasons.append(f"Question {q['question_number']} has multiple marks: {filled_opts}.")
        else:
            state = "AMBIGUOUS"
            detected_option = filled_opts[0] if len(filled_opts) == 1 else None
            confidence = round(float(max_score), 4)
            review_reasons.append(
                f"Question {q['question_number']} has ambiguous bubble mark(s): {ambiguous_opts}."
            )

        answers_out.append(
            {
                "question_number": q["question_number"],
                "detected_option": detected_option,
                "state": state,
                "confidence_score": confidence,
                "option_states": option_states,
                "option_scores": option_scores,
            }
        )

    overall_status = "MANUAL_REVIEW" if review_reasons else "READY_FOR_SCORING"

    # Stage 6: Debug Overlay PNG
    overlay_bytes = _draw_overlay(
        warped=warped,
        template=template,
        cfg=cfg,
        roll_result=roll_result,
        answers_result=answers_out,
        qr_result=qr_result,
        overall_status=overall_status,
    )

    # Strip internal pixel coordinates from roll column JSON response to keep payload compact.
    roll_public = {
        "code": roll_result["code"],
        "needs_review": roll_result["needs_review"],
        "columns": [
            {
                "column_index": c["column_index"],
                "label": c["label"],
                "selected_digit": c["selected_digit"],
                "needs_review": c["needs_review"],
                "digits": [
                    {
                        "digit": d["digit"],
                        "score": d["score"],
                        "classification": d["classification"],
                    }
                    for d in c["digits"]
                ],
            }
            for c in roll_result["columns"]
        ],
    }

    return ScanPipelineResult(
        payload={
            "status": overall_status,
            "template_version": template["template_version"],
            "review_reasons": review_reasons,
            "quality": {k: v for k, v in quality.items() if k != "reasons"},
            "qr": qr_result,
            "roll_number": roll_public,
            "answers": answers_out,
            "overlay_png_base64": base64.b64encode(overlay_bytes).decode("ascii"),
        },
        overlay_bytes=overlay_bytes,
    )
