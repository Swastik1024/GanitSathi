import crypto from "node:crypto";
import { env } from "../config/env.js";

export interface QrPayload {
  exam_id: string;
  template_version: string;
  sheet_serial: string;
}

export interface SignedQrBundle {
  payload: QrPayload;
  signature: string;
  encoded: string;
}

// Ephemeral dev/test secret when QR_HMAC_SECRET is not set outside production.
// In production, env.ts fails closed if QR_HMAC_SECRET is missing or weak.
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString("hex");

function getSigningSecret(): string {
  const configured = env.QR_HMAC_SECRET?.trim();
  if (configured && configured.length >= 16 && !configured.startsWith("CHANGE_ME")) {
    return configured;
  }
  return EPHEMERAL_DEV_SECRET;
}

function canonicalMessage(payload: QrPayload): string {
  return `${payload.exam_id}|${payload.template_version}|${payload.sheet_serial}`;
}

/**
 * Signs ONLY { exam_id, template_version, sheet_serial } using HMAC-SHA256.
 * NEVER include student names, phone numbers, roll numbers, or any PII.
 */
export function signQrPayload(input: {
  examId: string;
  templateVersion: string;
  sheetSerial: string;
}): SignedQrBundle {
  const payload: QrPayload = {
    exam_id: input.examId,
    template_version: input.templateVersion,
    sheet_serial: input.sheetSerial,
  };

  const signature = crypto
    .createHmac("sha256", getSigningSecret())
    .update(canonicalMessage(payload), "utf8")
    .digest("hex");

  const encoded = JSON.stringify({
    exam_id: payload.exam_id,
    template_version: payload.template_version,
    sheet_serial: payload.sheet_serial,
    sig: signature,
  });

  return { payload, signature, encoded };
}

export function verifyQrPayload(encoded: string): { valid: boolean; payload?: QrPayload } {
  try {
    const parsed = JSON.parse(encoded) as Record<string, unknown>;
    const allowedKeys = new Set(["exam_id", "template_version", "sheet_serial", "sig"]);
    for (const key of Object.keys(parsed)) {
      if (!allowedKeys.has(key)) {
        return { valid: false };
      }
    }

    if (
      typeof parsed.exam_id !== "string" ||
      typeof parsed.template_version !== "string" ||
      typeof parsed.sheet_serial !== "string" ||
      typeof parsed.sig !== "string"
    ) {
      return { valid: false };
    }

    const payload: QrPayload = {
      exam_id: parsed.exam_id,
      template_version: parsed.template_version,
      sheet_serial: parsed.sheet_serial,
    };

    const expectedSig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(canonicalMessage(payload), "utf8")
      .digest("hex");

    const sigBuf = Buffer.from(parsed.sig, "hex");
    const expectedBuf = Buffer.from(expectedSig, "hex");
    if (sigBuf.length !== expectedBuf.length) {
      return { valid: false };
    }
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { valid: false };
    }

    return { valid: true, payload };
  } catch {
    return { valid: false };
  }
}
