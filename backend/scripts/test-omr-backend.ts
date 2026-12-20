import assert from "node:assert/strict";
import crypto from "node:crypto";
import { AnswerState, RecordStatus, ScanStatus, UserRole } from "@prisma/client";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/test";
process.env.SESSION_COOKIE_NAME = "gs_session";
process.env.COOKIE_SECURE = "true";
process.env.CORS_ORIGIN = "http://localhost:3000";
process.env.QR_HMAC_SECRET = "test-omr-backend-hmac-secret-at-least-32-chars";

const { prisma } = await import("../src/lib/prisma.js");
const { hashSessionToken } = await import("../src/lib/session.js");
const { computeScoreFromAnswers } = await import("../src/lib/omrClient.js");
const {
  createSignedOverlayPath,
  detectScanMagicBytes,
  verifySignedOverlayToken,
} = await import("../src/lib/storage.js");
const { buildServer } = await import("../src/server.js");

const SCHOOL_A_ID = "11111111-1111-4111-8111-111111111111";
const SCHOOL_B_ID = "22222222-2222-4222-8222-222222222222";
const EXAM_B_ID = "bbbb2222-2222-4222-8222-222222222222";
const SCAN_A_ID = "cccc1111-1111-4111-8111-111111111111";
const SCAN_B_ID = "dddd2222-2222-4222-8222-222222222222";

const facultyAToken = crypto.randomBytes(32).toString("base64url");
const adminAToken = crypto.randomBytes(32).toString("base64url");
const futureExpiry = new Date(Date.now() + 60 * 60 * 1000);

const sessions = new Map([
  [
    hashSessionToken(facultyAToken),
    { id: "s-fa", userId: "u-fa", institutionId: SCHOOL_A_ID, role: UserRole.FACULTY, email: "fa@a.local", name: "FA" },
  ],
  [
    hashSessionToken(adminAToken),
    { id: "s-aa", userId: "u-aa", institutionId: SCHOOL_A_ID, role: UserRole.INSTITUTION_ADMIN, email: "aa@a.local", name: "AA" },
  ],
]);

const origSession = prisma.session.findUnique;
const origMembership = prisma.institutionMembership.findUnique;
const origExam = prisma.examination.findUnique;
const origScan = prisma.omrScan.findUnique;

(prisma.session as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { tokenHash: string } }) => {
  const s = sessions.get(where.tokenHash);
  if (!s) return null;
  return {
    id: s.id,
    userId: s.userId,
    institutionId: s.institutionId,
    revokedAt: null,
    expiresAt: futureExpiry,
    user: { id: s.userId, name: s.name, email: s.email, phone: null, status: RecordStatus.ACTIVE },
    institution: { id: SCHOOL_A_ID, institutionName: "School A", institutionCode: "SCHA", status: RecordStatus.ACTIVE },
  };
};

(prisma.institutionMembership as unknown as { findUnique: unknown }).findUnique = async ({
  where,
}: {
  where: { institutionId_userId: { institutionId: string; userId: string } };
}) => {
  const found = [...sessions.values()].find(
    (s) => s.institutionId === where.institutionId_userId.institutionId && s.userId === where.institutionId_userId.userId,
  );
  return found ? { role: found.role, status: RecordStatus.ACTIVE } : null;
};

(prisma.examination as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { id: string } }) => {
  if (where.id === EXAM_B_ID) {
    return { id: EXAM_B_ID, institutionId: SCHOOL_B_ID, answerKeyLocked: true };
  }
  return null;
};

(prisma.omrScan as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { id: string } }) => {
  if (where.id === SCAN_A_ID) {
    return {
      id: SCAN_A_ID,
      examId: "aaaa1111-1111-4111-8111-111111111111",
      status: ScanStatus.MANUAL_REVIEW,
      overlayUri: "overlays/test.png",
      exam: { institutionId: SCHOOL_A_ID, classSectionId: "cs-a", classSection: { academicYearId: "ay-a" }, questions: [] },
      answers: [],
    };
  }
  if (where.id === SCAN_B_ID) {
    return {
      id: SCAN_B_ID,
      examId: EXAM_B_ID,
      status: ScanStatus.MANUAL_REVIEW,
      overlayUri: "overlays/test-b.png",
      exam: { institutionId: SCHOOL_B_ID, classSectionId: "cs-b", classSection: { academicYearId: "ay-b" }, questions: [] },
      answers: [],
    };
  }
  return null;
};

const app = await buildServer();

try {
  // 1. Magic byte verification
  assert.equal(detectScanMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])), "png");
  assert.equal(detectScanMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "jpeg");
  assert.equal(detectScanMagicBytes(Buffer.from("%PDF-1.7")), "pdf");
  assert.equal(detectScanMagicBytes(Buffer.from("MZfake-exe")), null);

  // 2. Signed overlay URL token verification (valid, wrong school, tampered, expired)
  const signedPath = createSignedOverlayPath(SCAN_A_ID, SCHOOL_A_ID, 300);
  const url = new URL(`http://localhost${signedPath}`);
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig") ?? "";
  assert.equal(verifySignedOverlayToken({ scanId: SCAN_A_ID, institutionId: SCHOOL_A_ID, exp, sig }), true);
  assert.equal(verifySignedOverlayToken({ scanId: SCAN_A_ID, institutionId: SCHOOL_B_ID, exp, sig }), false);
  assert.equal(verifySignedOverlayToken({ scanId: SCAN_A_ID, institutionId: SCHOOL_A_ID, exp: exp - 9999, sig }), false);
  assert.equal(verifySignedOverlayToken({ scanId: SCAN_A_ID, institutionId: SCHOOL_A_ID, exp, sig: "0".repeat(64) }), false);

  // 3. Cross-tenant access -> 403
  const rCrossList = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_B_ID}/omr-scans`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rCrossList.statusCode, 403);

  const rCrossScan = await app.inject({
    method: "GET",
    url: `/omr-scans/${SCAN_B_ID}`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rCrossScan.statusCode, 403);

  const rCrossReview = await app.inject({
    method: "POST",
    url: `/omr-scans/${SCAN_B_ID}/review`,
    headers: { cookie: `gs_session=${facultyAToken}` },
    payload: { reason: "Trying cross-tenant edit", answers: [] },
  });
  assert.equal(rCrossReview.statusCode, 403);

  // 4. Non-FACULTY role -> 403
  const rAdmin = await app.inject({
    method: "GET",
    url: `/omr-scans/${SCAN_A_ID}`,
    headers: { cookie: `gs_session=${adminAToken}` },
  });
  assert.equal(rAdmin.statusCode, 403);

  // 5. Mandatory reason validation -> 400
  const rNoReason = await app.inject({
    method: "POST",
    url: `/omr-scans/${SCAN_A_ID}/review`,
    headers: { cookie: `gs_session=${facultyAToken}` },
    payload: { reason: "no", answers: [] },
  });
  assert.equal(rNoReason.statusCode, 400);

  // 6. Scoring logic (no negative marking, blanks tracked)
  const score = computeScoreFromAnswers(
    [
      { questionNumber: 1, correctOption: "A", marks: 2 },
      { questionNumber: 2, correctOption: "B", marks: 1 },
      { questionNumber: 3, correctOption: "C", marks: 1 },
    ],
    [
      { questionNumber: 1, detectedOption: "A", state: AnswerState.SINGLE_MARK },
      { questionNumber: 2, detectedOption: "D", state: AnswerState.SINGLE_MARK },
      { questionNumber: 3, detectedOption: null, state: AnswerState.BLANK },
    ],
  );
  assert.deepEqual(score, { totalMarks: 2, correctCount: 1, incorrectCount: 1, blankCount: 1 });

  console.log("PASS: All 6 backend OMR security, overlay signing, and scoring checks passed.");
} finally {
  (prisma.session as unknown as { findUnique: unknown }).findUnique = origSession;
  (prisma.institutionMembership as unknown as { findUnique: unknown }).findUnique = origMembership;
  (prisma.examination as unknown as { findUnique: unknown }).findUnique = origExam;
  (prisma.omrScan as unknown as { findUnique: unknown }).findUnique = origScan;
  await app.close();
}
