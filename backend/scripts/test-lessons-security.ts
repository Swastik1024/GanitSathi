import assert from "node:assert/strict";
import crypto from "node:crypto";
import { RecordStatus, UserRole } from "@prisma/client";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/test";
process.env.SESSION_COOKIE_NAME = "gs_session";
process.env.COOKIE_SECURE = "true";
process.env.CORS_ORIGIN = "http://localhost:3000";

const { prisma } = await import("../src/lib/prisma.js");
const { hashSessionToken } = await import("../src/lib/session.js");
const { createLessonSchema, createPairingSchema } = await import("../src/routes/lessons.js");
const { buildServer } = await import("../src/server.js");

const SCHOOL_A_ID = "11111111-1111-4111-8111-111111111111";
const SCHOOL_B_ID = "22222222-2222-4222-8222-222222222222";
const LESSON_VERIFIED_A = "aaaa3333-3333-4333-8333-333333333333";
const LESSON_UNVERIFIED_A = "aaaa4444-4444-4444-8444-444444444444";
const LESSON_B = "bbbb5555-5555-4555-8555-555555555555";

const facultyAToken = crypto.randomBytes(32).toString("base64url");
const validRawPairToken = crypto.randomBytes(32).toString("base64url");
const validPairHash = crypto.createHash("sha256").update(validRawPairToken, "utf8").digest("hex");
const expiredRawPairToken = crypto.randomBytes(32).toString("base64url");
const expiredPairHash = crypto.createHash("sha256").update(expiredRawPairToken, "utf8").digest("hex");
const futureExpiry = new Date(Date.now() + 60 * 60 * 1000);

const origSession = prisma.session.findUnique;
const origMembership = prisma.institutionMembership.findUnique;
const origLessonFindUnique = prisma.lesson.findUnique;
const origPairingFindUnique = prisma.displayPairingToken.findUnique;

(prisma.session as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { tokenHash: string } }) => {
  if (where.tokenHash !== hashSessionToken(facultyAToken)) return null;
  return {
    id: "s-fa",
    userId: "u-fa",
    institutionId: SCHOOL_A_ID,
    revokedAt: null,
    expiresAt: futureExpiry,
    user: { id: "u-fa", name: "Faculty A", email: "fa@a.local", phone: null, status: RecordStatus.ACTIVE },
    institution: { id: SCHOOL_A_ID, institutionName: "School A", institutionCode: "SCHA", status: RecordStatus.ACTIVE },
  };
};

(prisma.institutionMembership as unknown as { findUnique: unknown }).findUnique = async () => ({
  role: UserRole.FACULTY,
  status: RecordStatus.ACTIVE,
});

(prisma.lesson as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { id: string } }) => {
  if (where.id === LESSON_VERIFIED_A) {
    return { id: LESSON_VERIFIED_A, institutionId: SCHOOL_A_ID, title: "Linear Equations", isTeacherVerified: true, status: RecordStatus.ACTIVE };
  }
  if (where.id === LESSON_UNVERIFIED_A) {
    return { id: LESSON_UNVERIFIED_A, institutionId: SCHOOL_A_ID, title: "Draft Lesson", isTeacherVerified: false, status: RecordStatus.ACTIVE };
  }
  if (where.id === LESSON_B) {
    return { id: LESSON_B, institutionId: SCHOOL_B_ID, title: "School B Lesson", isTeacherVerified: true, status: RecordStatus.ACTIVE };
  }
  return null;
};

(prisma.displayPairingToken as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { tokenHash: string } }) => {
  if (where.tokenHash === validPairHash) {
    return {
      id: "pair-1",
      institutionId: SCHOOL_A_ID,
      lessonId: LESSON_VERIFIED_A,
      tokenHash: validPairHash,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 8 * 60 * 1000),
      lesson: {
        title: "Solving Linear Equations",
        summary: "English walkthrough.",
        language: "ENGLISH",
        standardNumber: 10,
        videoUrl: "https://example.org/linear.mp4",
        thumbnailUrl: "/images/lesson-1.png",
        durationSeconds: 540,
        isTeacherVerified: true,
        status: RecordStatus.ACTIVE,
        chapter: { name: "Linear Equations in Two Variables", part: "Maths 1 — Algebra" },
      },
    };
  }
  if (where.tokenHash === expiredPairHash) {
    return {
      id: "pair-2",
      institutionId: SCHOOL_A_ID,
      lessonId: LESSON_VERIFIED_A,
      tokenHash: expiredPairHash,
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1000),
      lesson: {
        title: "Expired",
        summary: null,
        language: "ENGLISH",
        standardNumber: 10,
        videoUrl: "https://example.org/linear.mp4",
        thumbnailUrl: null,
        durationSeconds: 540,
        isTeacherVerified: true,
        status: RecordStatus.ACTIVE,
        chapter: null,
      },
    };
  }
  return null;
};

const app = await buildServer();

try {
  // 1. English-only lesson validation
  assert.equal(
    createLessonSchema.safeParse({
      title: "Hindi Video",
      standardNumber: 10,
      language: "HINDI",
      videoUrl: "https://example.org/v.mp4",
      durationSeconds: 300,
    }).success,
    false,
    "Non-English lesson videos must be rejected",
  );

  // 2. Pairing TTL strictly 5–10 minutes
  assert.equal(createPairingSchema.safeParse({ ttlMinutes: 2 }).success, false);
  assert.equal(createPairingSchema.safeParse({ ttlMinutes: 30 }).success, false);
  assert.equal(createPairingSchema.safeParse({ ttlMinutes: 10 }).success, true);

  // 3. Unverified lesson cannot be paired for TV display -> 409
  const rUnverified = await app.inject({
    method: "POST",
    url: `/lessons/${LESSON_UNVERIFIED_A}/display-pairing`,
    headers: { cookie: `gs_session=${facultyAToken}` },
    payload: { ttlMinutes: 10 },
  });
  assert.equal(rUnverified.statusCode, 409, "Unverified lessons must be blocked from TV pairing");

  // 4. Cross-tenant access -> 403
  const rCrossVerify = await app.inject({
    method: "POST",
    url: `/lessons/${LESSON_B}/verify`,
    headers: { cookie: `gs_session=${facultyAToken}` },
  });
  assert.equal(rCrossVerify.statusCode, 403);

  const rCrossPair = await app.inject({
    method: "POST",
    url: `/lessons/${LESSON_B}/display-pairing`,
    headers: { cookie: `gs_session=${facultyAToken}` },
    payload: { ttlMinutes: 10 },
  });
  assert.equal(rCrossPair.statusCode, 403);

  // 5. Expired pairing token -> 401
  const rExpired = await app.inject({
    method: "GET",
    url: `/display/${expiredRawPairToken}`,
  });
  assert.equal(rExpired.statusCode, 401, "Expired display token must return 401");

  // 6. Valid pairing token returns STRICTLY lesson media fields (no PII, no answer keys)
  const rValid = await app.inject({
    method: "GET",
    url: `/display/${validRawPairToken}`,
  });
  assert.equal(rValid.statusCode, 200);
  const body = rValid.json<Record<string, unknown>>();
  assert.deepEqual(Object.keys(body).sort(), ["expiresAt", "lesson", "scope"]);
  assert.equal(body.scope, "READ_ONLY_LESSON_MEDIA");
  const lessonObj = body.lesson as Record<string, unknown>;
  assert.equal("institutionId" in lessonObj, false, "Display response must not leak institutionId");
  assert.equal("correctOption" in lessonObj, false, "Display response must not leak answer keys");

  console.log("PASS: All 6 lessons, English-only, verification, and TV pairing security checks passed.");
} finally {
  (prisma.session as unknown as { findUnique: unknown }).findUnique = origSession;
  (prisma.institutionMembership as unknown as { findUnique: unknown }).findUnique = origMembership;
  (prisma.lesson as unknown as { findUnique: unknown }).findUnique = origLessonFindUnique;
  (prisma.displayPairingToken as unknown as { findUnique: unknown }).findUnique = origPairingFindUnique;
  await app.close();
}
