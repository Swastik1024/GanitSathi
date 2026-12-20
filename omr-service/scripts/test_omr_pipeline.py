import hashlib
import hmac
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import qrcode

OMR_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(OMR_ROOT))

from app.config import OmrConfig, load_config  # noqa: E402
from app.pipeline import load_template, process_scan_bytes  # noqa: E402
from app.validators import detect_file_magic  # noqa: E402

SECRET = "test-secret-for-omr-pipeline-verification-32chars"
EXAM_ID = "aaaa1111-1111-4111-8111-111111111111"
SHEET_SERIAL = "MATH10-CH1-TEST-0001"


def make_test_cfg() -> OmrConfig:
    base = load_config()
    return OmrConfig(
        template_path=OMR_ROOT / "template-v1.0-coords.json",
        expected_template_version="v1.0",
        qr_hmac_secret=SECRET,
        require_qr_signature=True,
        max_upload_bytes=10 * 1024 * 1024,
        min_width_px=600,
        min_height_px=800,
        blur_laplacian_min=55.0,
        brightness_min=65.0,
        brightness_max=252.0,
        bubble_empty_max=0.24,
        bubble_filled_min=0.42,
        inner_roi_scale=1.0,
        overlay_dir=base.overlay_dir,
        overlay_width_px=1240,
    )


def sign_qr(exam_id: str, version: str, serial: str, secret: str = SECRET) -> str:
    canonical = f"{exam_id}|{version}|{serial}".encode("utf-8")
    sig = hmac.new(secret.encode("utf-8"), canonical, hashlib.sha256).hexdigest()
    return json.dumps(
        {
            "exam_id": exam_id,
            "template_version": version,
            "sheet_serial": serial,
            "sig": sig,
        }
    )


def synthesize_sheet(
    roll_digits: str,
    answers: dict[int, list[tuple[str, int]]],  # q_num -> [(opt, gray_fill_value)]
    qr_payload_str: str,
    total_questions: int = 5,
    apply_tilt: bool = False,
) -> bytes:
    tpl = load_template(OMR_ROOT / "template-v1.0-coords.json")
    px_per_mm = float(tpl["page"]["px_per_mm"])
    w = int(tpl["page"]["width_px"])
    h = int(tpl["page"]["height_px"])

    canvas = np.full((h, w, 3), 255, dtype=np.uint8)

    # 1. Draw 4 solid black corner fiducial squares
    for marker in tpl["fiducial_markers"].values():
        x1 = int(marker["x_mm"] * px_per_mm)
        y1 = int(marker["y_mm"] * px_per_mm)
        s = int(marker["size_mm"] * px_per_mm)
        cv2.rectangle(canvas, (x1, y1), (x1 + s, y1 + s), (0, 0, 0), -1)

    # 2. Draw crisp QR code in exact qr_region.image box
    qr_img_meta = tpl["qr_region"]["image"]
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=1, box_size=10)
    qr.add_data(qr_payload_str)
    qr.make(fit=True)
    pil_qr = qr.make_image(fill_color="black", back_color="white").convert("RGB")
    qr_w = int(qr_img_meta["width_mm"] * px_per_mm)
    qr_h = int(qr_img_meta["height_mm"] * px_per_mm)
    qr_np = cv2.resize(np.array(pil_qr), (qr_w, qr_h), interpolation=cv2.INTER_NEAREST)
    qx = int(qr_img_meta["x_mm"] * px_per_mm)
    qy = int(qr_img_meta["y_mm"] * px_per_mm)
    canvas[qy : qy + qr_h, qx : qx + qr_w] = qr_np

    # 3. Draw Roll Number grid bubbles + fill selected roll digits
    for col_idx, col in enumerate(tpl["roll_number_grid"]["columns"]):
        target_digit = roll_digits[col_idx] if col_idx < len(roll_digits) else None
        for b in col["digits"]:
            cx = int(b["center_x_px"])
            cy = int(b["center_y_px"])
            rad = int(b["radius_mm"] * px_per_mm)
            cv2.circle(canvas, (cx, cy), rad, (20, 20, 20), 2)
            if b["digit"] == target_digit:
                cv2.circle(canvas, (cx, cy), rad - 3, (25, 25, 25), -1)

    # 4. Draw Answer bubbles (1..total_questions) + mark test answers
    for i in range(total_questions):
        q = tpl["answer_grid"]["questions"][i]
        marks = {opt: val for opt, val in answers.get(q["question_number"], [])}
        for opt, b in q["options"].items():
            cx = int(b["center_x_px"])
            cy = int(b["center_y_px"])
            rad = int(b["radius_mm"] * px_per_mm)
            cv2.circle(canvas, (cx, cy), rad, (20, 20, 20), 2)
            if opt in marks:
                val = marks[opt]
                # Smaller smudge if ambiguous test
                fill_rad = rad - 6 if val > 100 else rad - 3
                cv2.circle(canvas, (cx, cy), fill_rad, (val, val, val), -1)

    # Add header text so image sharpness (Laplacian variance) resembles a real printed A4 sheet
    cv2.putText(
        canvas,
        "GanitSathi OMR Sheet v1.0 - Unit Test 1",
        (260, 320),
        cv2.FONT_HERSHEY_SIMPLEX,
        2.0,
        (20, 20, 20),
        4,
    )

    if apply_tilt:
        # Simulate slight phone camera perspective tilt on a desk
        src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
        dst = np.float32([[80, 60], [w - 110, 95], [w - 50, h - 70], [95, h - 90]])
        M = cv2.getPerspectiveTransform(src, dst)
        canvas = cv2.warpPerspective(canvas, M, (w, h), borderValue=(220, 220, 220))

    # Downscale to typical smartphone photo resolution (~1240 x 1754)
    small = cv2.resize(canvas, (1240, 1754), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".png", small)
    assert ok
    return buf.tobytes()


def run_tests() -> None:
    cfg = make_test_cfg()

    # 1. Valid tilted scan: roll "001", Q1=B (single), Q2=blank, Q3=A+C (multiple), Q4=D (ambiguous smudge), Q5=A (single)
    png_bytes = synthesize_sheet(
        roll_digits="001",
        answers={
            1: [("B", 20)],
            2: [],
            3: [("A", 20), ("C", 20)],
            4: [("D", 145)],  # faint smudge -> AMBIGUOUS
            5: [("A", 20)],
        },
        qr_payload_str=sign_qr(EXAM_ID, "v1.0", SHEET_SERIAL),
        total_questions=5,
        apply_tilt=True,
    )
    assert detect_file_magic(png_bytes) == "png"

    res = process_scan_bytes(png_bytes, "png", 5, cfg, expected_exam_id=EXAM_ID)
    p = res.payload
    print("Test 1 status:", p["status"], "| qr:", p["qr"]["valid"], "| roll:", p["roll_number"]["code"])
    print("Test 1 reasons:", p["review_reasons"])
    for a in p["answers"]:
        print(f"  Q{a['question_number']}: state={a['state']} opt={a['detected_option']} scores={a['option_scores']}")

    assert p["qr"]["valid"] is True, f"QR should be valid: {p['qr']}"
    assert p["qr"]["sheet_serial"] == SHEET_SERIAL
    assert p["roll_number"]["code"] == "001", f"Expected '001', got {p['roll_number']['code']}"
    assert p["roll_number"]["needs_review"] is False
    assert p["answers"][0]["state"] == "SINGLE_MARK" and p["answers"][0]["detected_option"] == "B"
    assert p["answers"][1]["state"] == "BLANK" and p["answers"][1]["detected_option"] is None
    assert p["answers"][2]["state"] == "MULTIPLE_MARK"
    assert p["answers"][3]["state"] == "AMBIGUOUS", f"Expected AMBIGUOUS for Q4, got {p['answers'][3]}"
    assert p["answers"][4]["state"] == "SINGLE_MARK" and p["answers"][4]["detected_option"] == "A"
    assert p["status"] == "MANUAL_REVIEW"
    assert res.overlay_bytes is not None and res.overlay_bytes.startswith(b"\x89PNG")

    # 2. Clean confident sheet -> READY_FOR_SCORING
    clean_bytes = synthesize_sheet(
        roll_digits="015",
        answers={1: [("A", 20)], 2: [("B", 20)], 3: [("C", 20)], 4: [("D", 20)], 5: [("A", 20)]},
        qr_payload_str=sign_qr(EXAM_ID, "v1.0", SHEET_SERIAL),
        total_questions=5,
    )
    res_clean = process_scan_bytes(clean_bytes, "png", 5, cfg, expected_exam_id=EXAM_ID)
    assert res_clean.payload["status"] == "READY_FOR_SCORING", res_clean.payload["review_reasons"]
    assert res_clean.payload["roll_number"]["code"] == "015"

    # 3. Tampered QR signature -> MANUAL_REVIEW, qr.valid False
    tampered_qr = sign_qr(EXAM_ID, "v1.0", SHEET_SERIAL, secret="WRONG_ATTACKER_SECRET")
    tampered_bytes = synthesize_sheet("001", {1: [("A", 20)]}, tampered_qr, total_questions=5)
    res_tampered = process_scan_bytes(tampered_bytes, "png", 5, cfg, expected_exam_id=EXAM_ID)
    assert res_tampered.payload["qr"]["valid"] is False
    assert res_tampered.payload["status"] == "MANUAL_REVIEW"

    # 4. Dark image -> RESCAN_REQUIRED
    dark_arr = np.full((1200, 900, 3), 25, dtype=np.uint8)
    _, dark_buf = cv2.imencode(".jpg", dark_arr)
    res_dark = process_scan_bytes(dark_buf.tobytes(), "jpeg", 5, cfg)
    assert res_dark.payload["status"] == "RESCAN_REQUIRED"

    # 5. Blurry image -> RESCAN_REQUIRED
    clean_img = cv2.imdecode(np.frombuffer(clean_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
    blur_img = cv2.GaussianBlur(clean_img, (51, 51), 20)
    _, blur_buf = cv2.imencode(".jpg", blur_img)
    res_blur = process_scan_bytes(blur_buf.tobytes(), "jpeg", 5, cfg)
    assert res_blur.payload["status"] == "RESCAN_REQUIRED"

    # 6. Fake magic bytes rejected
    assert detect_file_magic(b"MZ\x90\x00not-an-image") is None

    print("PASS: All 6 OpenCV OMR pipeline tests passed!")


if __name__ == "__main__":
    run_tests()
