import assert from "node:assert/strict";
import crypto from "node:crypto";
import { AnswerState, ExamStatus, RecordStatus, UserRole } from "@prisma/client";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/test";
process.env.SESSION_COOKIE_NAME = "gs_session";
process.env.COOKIE_SECURE = "true";
process.env.CORS_ORIGIN = "http://localhost:3000";
process.env.QR_HMAC_SECRET = "test-results-hmac-secret-at-least-32-chars-long";

const { prisma } = await import("../src/lib/prisma.js");
const { hashSessionToken } = await import("../src/lib/session.js");
const { buildServer } = await import("../src/server.js");

const SCHOOL_A_ID = "11111111-1111-4111-8111-111111111111";
const SCHOOL_B_ID = "22222222-2222-4222-8222-222222222222";
const EXAM_A_ID = "aaaa1111-1111-4111-8111-111111111111";
const EXAM_B_ID = "bbbb2222-2222-4222-8222-222222222222";
const ENROLL_A_ID = "eeee1111-1111-4111-8111-111111111111";
const ENROLL_B_ID = "ffff2222-2222-4222-8222-222222222222";

const facultyAToken = crypto.randomBytes(32).toString("base64url");
const futureExpiry = new Date(Date.now() + 60 * 60 * 1000);

const sessions = new Map([
  [
    hashSessionToken(facultyAToken),
    {
      id: "s-fa",
      userId: "u-fa",
      institutionId: SCHOOL_A_ID,
      role: UserRole.FACULTY,
      email: "fa@a.local",
      name: "Faculty A",
    },
  ],
]);

let capturedAuditInstitutionFilter: string | undefined;

const origSession = prisma.session.findUnique;
const origMembership = prisma.institutionMembership.findUnique;
const origExam = prisma.examination.findUnique;
const origResultFindUnique = prisma.examinationResult.findUnique;
const origScanAnswerFindMany = prisma.omrScanAnswer.findMany;
const origEnrollCount = prisma.studentEnrollment.count;
const origAuditCount = prisma.auditLog.count;
const origAuditCreate = prisma.auditLog.create;
const origAuditFindMany = prisma.auditLog.findMany;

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
    institution: { id: SCHOOL_A_ID, institutionName: "PCCOE Pilot School", institutionCode: "PILOT001", status: RecordStatus.ACTIVE },
  };
};

(prisma.institutionMembership as unknown as { findUnique: unknown }).findUnique = async () => ({
  role: UserRole.FACULTY,
  status: RecordStatus.ACTIVE,
});

(prisma.examination as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { id: string } }) => {
  if (where.id === EXAM_A_ID) {
    return {
      id: EXAM_A_ID,
      institutionId: SCHOOL_A_ID,
      examCode: "MATH10-UT1",
      name: "Unit Test 1 — Linear Equations",
      status: ExamStatus.PUBLISHED,
      answerKeyLocked: true,
      totalQuestions: 2,
      totalMarks: 2,
      createdAt: new Date("2026-12-20T00:00:00.000Z"),
      institution: { institutionName: "PCCOE Pilot School", institutionCode: "PILOT001" },
      classSection: { id: "cs-a", standardNumber: 10, division: "A", academicYearId: "ay-a" },
      questions: [
        { questionNumber: 1, correctOption: "A", marks: 1 },
        { questionNumber: 2, correctOption: "B", marks: 1 },
      ],
      results: [
        {
          id: "res-1",
          enrollmentId: ENROLL_A_ID,
          scanId: "scan-1",
          totalMarks: 1,
          correctCount: 1,
          incorrectCount: 1,
          blankCount: 0,
          approvedAt: new Date("2026-12-20T01:00:00.000Z"),
          enrollment: {
            rollNumber: "001",
            omrCode: "001",
            institutionId: SCHOOL_A_ID,
            student: { id: "st-1", studentName: "Aarav Kulkarni", internalStudentCode: "PILOT-10A-001" },
          },
        },
      ],
    };
  }
  if (where.id === EXAM_B_ID) {
    return {
      id: EXAM_B_ID,
      institutionId: SCHOOL_B_ID,
      examCode: "SCHB-UT1",
      name: "School B Exam",
      status: ExamStatus.FINALIZED,
      answerKeyLocked: true,
      totalQuestions: 2,
      totalMarks: 2,
      createdAt: new Date("2026-12-20T00:00:00.000Z"),
      institution: { institutionName: "School B", institutionCode: "SCHB001" },
      classSection: { id: "cs-b", standardNumber: 10, division: "B", academicYearId: "ay-b" },
      questions: [],
      results: [],
    };
  }
  return null;
};

(prisma.examinationResult as unknown as { findUnique: unknown }).findUnique = async () => ({
  id: "res-1",
  enrollmentId: ENROLL_A_ID,
  scanId: "scan-1",
  totalMarks: 1,
  correctCount: 1,
  incorrectCount: 1,
  blankCount: 0,
  enrollment: {
    rollNumber: "001",
    omrCode: "001",
    institutionId: SCHOOL_A_ID,
    student: { studentName: "Aarav Kulkarni", internalStudentCode: "PILOT-10A-001" },
  },
});

(prisma.omrScanAnswer as unknown as { findMany: unknown }).findMany = async () => [
  { scanId: "scan-1", questionNumber: 1, detectedOption: "A", state: AnswerState.SINGLE_MARK },
  { scanId: "scan-1", questionNumber: 2, detectedOption: "C", state: AnswerState.SINGLE_MARK },
];

(prisma.studentEnrollment as unknown as { count: unknown }).count = async () => 5;
(prisma.auditLog as unknown as { count: unknown }).count = async () => 2;
(prisma.auditLog as unknown as { create: unknown }).create = async () => ({ id: "audit-1" });
(prisma.auditLog as unknown as { findMany: unknown }).findMany = async ({
  where,
}: {
  where: { institutionId?: string };
}) => {
  capturedAuditInstitutionFilter = where.institutionId;
  return [
    {
      id: "log-1",
      action: "EXAM_RESULTS_PUBLISHED",
      entityType: "Examination",
      entityId: EXAM_A_ID,
      reason: null,
      details: {},
      createdAt: new Date("2026-12-20T01:00:00.000Z"),
      user: { id: "u-fa", name: "Faculty A", email: "fa@a.local" },
    },
  ];
};

const app = await buildServer();

try {
  // 1. Unauthenticated -> 401
  assert.equal((await app.inject({ method: "GET", url: "/audit-logs" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: `/exams/${EXAM_A_ID}/analytics` })).statusCode, 401);

  // 2. Cross-tenant -> 403 on publish, analytics, class PDF, student PDF
  const headersA = { cookie: `gs_session=${facultyAToken}`, "x-institution-id": SCHOOL_B_ID };
  assert.equal(
    (await app.inject({ method: "POST", url: `/exams/${EXAM_B_ID}/results/publish`, headers: headersA })).statusCode,
    403,
  );
  assert.equal(
    (await app.inject({ method: "GET", url: `/exams/${EXAM_B_ID}/analytics`, headers: headersA })).statusCode,
    403,
  );
  assert.equal(
    (await app.inject({ method: "GET", url: `/exams/${EXAM_B_ID}/reports/class.pdf`, headers: headersA })).statusCode,
    403,
  );
  assert.equal(
    (
      await app.inject({
        method: "GET",
        url: `/exams/${EXAM_B_ID}/reports/student/${ENROLL_B_ID}.pdf`,
        headers: headersA,
      })
    ).statusCode,
    403,
  );

  // 3. Audit logs strictly ignore spoofed institutionId query/header
  const rAudit = await app.inject({
    method: "GET",
    url: `/audit-logs?entity=exam&institutionId=${SCHOOL_B_ID}`,
    headers: headersA,
  });
  assert.equal(rAudit.statusCode, 200);
  assert.equal(capturedAuditInstitutionFilter, SCHOOL_A_ID, "Audit logs MUST scope to verified session institutionId");

  // 4. Same-tenant analytics returns accurate stats & buckets
  const rAnalytics = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_A_ID}/analytics`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rAnalytics.statusCode, 200);
  const analyticsBody = rAnalytics.json<{
    summary: { classAverage: number; evaluatedCount: number; manualReviewsCompleted: number };
    scoreDistribution: Array<{ bucket: string; count: number }>;
    questionStats: Array<{ questionNumber: number; correctCount: number; accuracyPercent: number }>;
  }>();
  assert.equal(analyticsBody.summary.classAverage, 1);
  assert.equal(analyticsBody.summary.evaluatedCount, 1);
  assert.equal(analyticsBody.summary.manualReviewsCompleted, 2);
  assert.equal(analyticsBody.scoreDistribution.find((b) => b.bucket === "26–50%")?.count, 1);
  assert.equal(analyticsBody.questionStats[0]?.accuracyPercent, 100);
  assert.equal(analyticsBody.questionStats[1]?.accuracyPercent, 0);

  // 5. Same-tenant Class PDF & Student PDF return valid %PDF- streams + Helmet headers
  const rClassPdf = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_A_ID}/reports/class.pdf`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rClassPdf.statusCode, 200);
  assert.equal(rClassPdf.headers["content-type"], "application/pdf");
  assert.equal(rClassPdf.headers["x-content-type-options"], "nosniff");
  assert.equal(rClassPdf.headers["x-frame-options"], "DENY");
  assert.equal(rClassPdf.rawPayload.subarray(0, 5).toString("utf8"), "%PDF-");

  const rStudentPdf = await app.inject({
    method: "GET",
    url: `/exams/${EXAM_A_ID}/reports/student/${ENROLL_A_ID}.pdf`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rStudentPdf.statusCode, 200);
  assert.equal(rStudentPdf.headers["content-type"], "application/pdf");
  assert.equal(rStudentPdf.rawPayload.subarray(0, 5).toString("utf8"), "%PDF-");

  // 6. Rate limiting headers registered & no stack traces on malformed JSON/error
  const rLoginBad = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email: "bad" },
  });
  assert.equal(rLoginBad.statusCode, 400);
  assert.equal("stack" in rLoginBad.json<Record<string, unknown>>(), false, "No stack traces allowed");
  assert.ok(rLoginBad.headers["x-ratelimit-limit"], "Rate limit header must be active on /auth/login");

  console.log("PASS: All 6 results, PDF reports, audit log isolation, header, and rate-limit checks passed.");
} finally {
  (prisma.session as unknown as { findUnique: unknown }).findUnique = origSession;
  (prisma.institutionMembership as unknown as { findUnique: unknown }).findUnique = origMembership;
  (prisma.examination as unknown as { findUnique: unknown }).findUnique = origExam;
  (prisma.examinationResult as unknown as { findUnique: unknown }).findUnique = origResultFindUnique;
  (prisma.omrScanAnswer as unknown as { findMany: unknown }).findMany = origScanAnswerFindMany;
  (prisma.studentEnrollment as unknown as { count: unknown }).count = origEnrollCount;
  (prisma.auditLog as unknown as { count: unknown }).count = origAuditCount;
  (prisma.auditLog as unknown as { create: unknown }).create = origAuditCreate;
  (prisma.auditLog as unknown as { findMany: unknown }).findMany = origAuditFindMany;
  await app.close();
}
