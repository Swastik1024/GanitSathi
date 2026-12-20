import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ExamStatus, RecordStatus, UserRole } from "@prisma/client";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/test";
process.env.SESSION_COOKIE_NAME = "gs_session";
process.env.COOKIE_SECURE = "true";
process.env.CORS_ORIGIN = "http://localhost:3000";
process.env.QR_HMAC_SECRET = "test-only-hmac-secret-at-least-32-chars-long";

const { prisma } = await import("../src/lib/prisma.js");
const { hashSessionToken } = await import("../src/lib/session.js");
const { signQrPayload, verifyQrPayload } = await import("../src/lib/qrSigner.js");
const { loadOmrTemplateV1 } = await import("../src/lib/omrTemplate.js");
const { buildServer } = await import("../src/server.js");

const SCHOOL_A_ID = "11111111-1111-4111-8111-111111111111";
const SCHOOL_B_ID = "22222222-2222-4222-8222-222222222222";
const EXAM_A_ID = "aaaa1111-1111-4111-8111-111111111111";
const EXAM_B_ID = "bbbb2222-2222-4222-8222-222222222222";

const facultyAToken = crypto.randomBytes(32).toString("base64url");
const adminAToken = crypto.randomBytes(32).toString("base64url");
const futureExpiry = new Date(Date.now() + 60 * 60 * 1000);

const sessions = new Map([
  [
    hashSessionToken(facultyAToken),
    {
      id: "s-fac-a",
      userId: "u-fac-a",
      institutionId: SCHOOL_A_ID,
      role: UserRole.FACULTY,
      email: "faculty@schoola.local",
      name: "Faculty A",
    },
  ],
  [
    hashSessionToken(adminAToken),
    {
      id: "s-adm-a",
      userId: "u-adm-a",
      institutionId: SCHOOL_A_ID,
      role: UserRole.INSTITUTION_ADMIN,
      email: "admin@schoola.local",
      name: "Admin A",
    },
  ],
]);

const origSession = prisma.session.findUnique;
const origMembership = prisma.institutionMembership.findUnique;
const origExam = prisma.examination.findUnique;
const origSheetFindFirst = prisma.omrSheetInstance.findFirst;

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
    institution: {
      id: SCHOOL_A_ID,
      institutionName: "PCCOE Pilot School",
      institutionCode: "PILOT001",
      status: RecordStatus.ACTIVE,
    },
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
  if (where.id === EXAM_A_ID) {
    return {
      id: EXAM_A_ID,
      institutionId: SCHOOL_A_ID,
      examCode: "MATH10-CH1",
      name: "Unit Test 1 — Linear Equations",
      totalQuestions: 5,
      totalMarks: 5,
      status: ExamStatus.FINALIZED,
      answerKeyLocked: true,
      institution: { institutionName: "PCCOE Pilot School", institutionCode: "PILOT001" },
      classSection: { standardNumber: 10, division: "A" },
      questions: [
        {
          questionNumber: 1,
          questionText: "If x + y = 10 and x - y = 2, find x.",
          optionA: "4",
          optionB: "5",
          optionC: "6",
          optionD: "8",
          marks: 1,
        },
      ],
      _count: { questions: 5 },
    };
  }
  if (where.id === EXAM_B_ID) {
    return {
      id: EXAM_B_ID,
      institutionId: SCHOOL_B_ID,
      examCode: "OTHER-EXAM",
      name: "Other School Exam",
      totalQuestions: 5,
      totalMarks: 5,
      status: ExamStatus.DRAFT,
      answerKeyLocked: false,
      institution: { institutionName: "School B", institutionCode: "SCHB001" },
      classSection: { standardNumber: 10, division: "B" },
      questions: [],
      _count: { questions: 5 },
    };
  }
  return null;
};

(prisma.omrSheetInstance as unknown as { findFirst: unknown }).findFirst = async () => ({
  sheetSerial: "MATH10-CH1-A1B2-0001",
});

const app = await buildServer();

try {
  // 1. Coordinate template v1.0 integrity
  const tpl = loadOmrTemplateV1();
  assert.equal(tpl.template_version, "v1.0");
  assert.equal(Object.keys(tpl.fiducial_markers).length, 4);
  assert.equal(tpl.roll_number_grid.columns.length, 3);
  assert.equal(tpl.roll_number_grid.columns[0]?.digits.length, 10);
  assert.equal(tpl.answer_grid.questions.length, 60);

  // 2. HMAC-SHA256 QR payload contains ONLY { exam_id, template_version, sheet_serial } (NO PII)
  const signed = signQrPayload({
    examId: EXAM_A_ID,
    templateVersion: "v1.0",
    sheetSerial: "MATH10-CH1-A1B2-0001",
  });
  assert.deepEqual(
    Object.keys(signed.payload).sort(),
    ["exam_id", "sheet_serial", "template_version"],
    "QR payload must contain ONLY exam_id, template_version, and sheet_serial",
  );
  assert.equal(verifyQrPayload(signed.encoded).valid, true);
  const tampered = signed.encoded.replace("0001", "0002");
  assert.equal(verifyQrPayload(tampered).valid, false, "Tampered QR must fail HMAC verification");

  // 3. Unauthenticated PDF request -> 401
  const rUnauth = await app.inject({ method: "GET", url: `/exams/${EXAM_A_ID}/omr-sheet.pdf` });
  assert.equal(rUnauth.statusCode, 401);

  // 4. Wrong role (INSTITUTION_ADMIN) -> 403 on Faculty exam PDF endpoints
  const rRoleOmr = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_A_ID}/omr-sheet.pdf`,
    headers: { cookie: `gs_session=${adminAToken}` },
  });
  assert.equal(rRoleOmr.statusCode, 403, "Non-FACULTY role must get 403 on omr-sheet.pdf");

  const rRoleQp = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_A_ID}/question-paper.pdf`,
    headers: { cookie: `gs_session=${adminAToken}` },
  });
  assert.equal(rRoleQp.statusCode, 403, "Non-FACULTY role must get 403 on question-paper.pdf");

  // 5. Cross-tenant access -> 403 on PDFs and finalize
  const rCrossOmr = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_B_ID}/omr-sheet.pdf`,
    headers: { cookie: `gs_session=${facultyAToken}`, "x-institution-id": SCHOOL_B_ID },
  });
  assert.equal(rCrossOmr.statusCode, 403, "Cross-tenant omr-sheet.pdf must return 403");

  const rCrossQp = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_B_ID}/question-paper.pdf`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rCrossQp.statusCode, 403, "Cross-tenant question-paper.pdf must return 403");

  const rCrossFin = await app.inject({
    method: "POST",
    url: `/exams/${EXAM_B_ID}/finalize`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rCrossFin.statusCode, 403, "Cross-tenant finalize must return 403");

  // 6. Finalized exam cannot be re-finalized (answer key locked -> 409)
  const rLocked = await app.inject({
    method: "POST",
    url: `/exams/${EXAM_A_ID}/finalize`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rLocked.statusCode, 409, "Already-finalized exam must return 409");

  // 7. Same-tenant Faculty receives valid A4 PDFs
  const rOmrPdf = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_A_ID}/omr-sheet.pdf`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rOmrPdf.statusCode, 200);
  assert.equal(rOmrPdf.headers["content-type"], "application/pdf");
  assert.equal(rOmrPdf.rawPayload.subarray(0, 5).toString("utf8"), "%PDF-");

  const rQpPdf = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_A_ID}/question-paper.pdf`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rQpPdf.statusCode, 200);
  assert.equal(rQpPdf.headers["content-type"], "application/pdf");
  assert.equal(rQpPdf.rawPayload.subarray(0, 5).toString("utf8"), "%PDF-");

  console.log("PASS: All 7 exam security, QR HMAC, template v1.0, and PDF checks passed.");
} finally {
  (prisma.session as unknown as { findUnique: unknown }).findUnique = origSession;
  (prisma.institutionMembership as unknown as { findUnique: unknown }).findUnique = origMembership;
  (prisma.examination as unknown as { findUnique: unknown }).findUnique = origExam;
  (prisma.omrSheetInstance as unknown as { findFirst: unknown }).findFirst = origSheetFindFirst;
  await app.close();
}
