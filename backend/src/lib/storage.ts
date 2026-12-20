import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";

export const MAX_SCAN_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export type ScanFileKind = "jpeg" | "png" | "pdf";

const EXT_BY_KIND: Record<ScanFileKind, string> = {
  jpeg: ".jpg",
  png: ".png",
  pdf: ".pdf",
};

const MIME_BY_KIND: Record<ScanFileKind, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  pdf: "application/pdf",
};

const EPHEMERAL_OVERLAY_SECRET = crypto.randomBytes(32).toString("hex");

function getSigningSecret(): string {
  const configured = env.QR_HMAC_SECRET?.trim();
  if (configured && configured.length >= 16 && !configured.startsWith("CHANGE_ME")) {
    return configured;
  }
  return EPHEMERAL_OVERLAY_SECRET;
}

/**
 * Verifies actual file magic bytes — never trusts file extensions or Content-Type headers.
 */
export function detectScanMagicBytes(buffer: Buffer): ScanFileKind | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "png";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpeg";
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "pdf";
  }
  return null;
}

export function mimeTypeForKind(kind: ScanFileKind): string {
  return MIME_BY_KIND[kind];
}

function ensurePrivateSubdir(subdir: "scans" | "overlays"): string {
  const root = path.resolve(process.cwd(), env.UPLOAD_DIR, subdir);
  fs.mkdirSync(root, { recursive: true });
  return root;
}

export function savePrivateScanFile(scanId: string, kind: ScanFileKind, buffer: Buffer): string {
  const dir = ensurePrivateSubdir("scans");
  const safeName = `${path.basename(scanId)}${EXT_BY_KIND[kind]}`;
  const fullPath = path.join(dir, safeName);
  fs.writeFileSync(fullPath, buffer);
  return path.posix.join("scans", safeName);
}

export function savePrivateOverlayFile(scanId: string, pngBuffer: Buffer): string {
  const dir = ensurePrivateSubdir("overlays");
  const safeName = `${path.basename(scanId)}-overlay.png`;
  const fullPath = path.join(dir, safeName);
  fs.writeFileSync(fullPath, pngBuffer);
  return path.posix.join("overlays", safeName);
}

export function readPrivateFile(relativeUri: string): Buffer | null {
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
  const resolved = path.resolve(uploadRoot, relativeUri);
  // Prevent directory traversal attacks
  if (!resolved.startsWith(uploadRoot + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  return fs.readFileSync(resolved);
}

/**
 * Generates a short-lived HMAC-SHA256 signed URL for private annotated overlay previews.
 */
export function createSignedOverlayPath(
  scanId: string,
  institutionId: string,
  ttlSeconds = 300,
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(`overlay|${scanId}|${institutionId}|${exp}`, "utf8")
    .digest("hex");
  return `/omr-scans/${encodeURIComponent(scanId)}/overlay?exp=${exp}&sig=${sig}`;
}

export function verifySignedOverlayToken(params: {
  scanId: string;
  institutionId: string;
  exp: number;
  sig: string;
}): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(params.exp) || params.exp < nowSec) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", getSigningSecret())
    .update(`overlay|${params.scanId}|${params.institutionId}|${params.exp}`, "utf8")
    .digest("hex");

  try {
    const providedBuf = Buffer.from(params.sig, "hex");
    const expectedBuf = Buffer.from(expected, "hex");
    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  } catch {
    return false;
  }
}
