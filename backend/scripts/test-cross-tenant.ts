import assert from "node:assert/strict";
import crypto from "node:crypto";
import { RecordStatus, UserRole } from "@prisma/client";

// Ensure minimal env config is valid for in-memory Fastify inject testing
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/test";
process.env.SESSION_COOKIE_NAME = "gs_session";
process.env.COOKIE_SECURE = "true";
process.env.CORS_ORIGIN = "http://localhost:3000";

const { prisma } = await import("../src/lib/prisma.js");
const { hashSessionToken } = await import("../src/lib/session.js");
const { buildServer } = await import("../src/server.js");
const { createStudentSchema } = await import("../src/routes/students.js");

const SCHOOL_A_ID = "11111111-1111-4111-8111-111111111111";
const SCHOOL_B_ID = "22222222-2222-4222-8222-222222222222";
const CLASS_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CLASS_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADMIN_A_ID = "33333333-3333-4333-8333-333333333333";
const FACULTY_A_ID = "44444444-4444-4444-8444-444444444444";

const adminAToken = crypto.randomBytes(32).toString("base64url");
const facultyAToken = crypto.randomBytes(32).toString("base64url");
const futureExpiry = new Date(Date.now() + 60 * 60 * 1000);

const sessionMap = new Map<string, { id: string; userId: string; institutionId: string; role: UserRole; email: string; name: string }>([
  [
    hashSessionToken(adminAToken),
    {
      id: "55555555-5555-4555-8555-555555555555",
      userId: ADMIN_A_ID,
      institutionId: SCHOOL_A_ID,
      role: UserRole.INSTITUTION_ADMIN,
      email: "admin@schoola.local",
      name: "School A Admin",
    },
  ],
  [
    hashSessionToken(facultyAToken),
    {
      id: "66666666-6666-4666-8666-666666666666",
      userId: FACULTY_A_ID,
      institutionId: SCHOOL_A_ID,
      role: UserRole.FACULTY,
      email: "faculty@schoola.local",
      name: "School A Faculty",
    },
  ],
]);

// Patch Prisma read methods in-memory so this isolation test runs without PostgreSQL.
const originalSessionFindUnique = prisma.session.findUnique;
const originalMembershipFindUnique = prisma.institutionMembership.findUnique;
const originalClassSectionFindUnique = prisma.classSection.findUnique;
const originalEnrollmentFindMany = prisma.studentEnrollment.findMany;

(prisma.session as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { tokenHash: string } }) => {
  const s = sessionMap.get(where.tokenHash);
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
  const found = [...sessionMap.values()].find(
    (s) => s.institutionId === where.institutionId_userId.institutionId && s.userId === where.institutionId_userId.userId,
  );
  if (!found) return null;
  return { role: found.role, status: RecordStatus.ACTIVE };
};

(prisma.classSection as unknown as { findUnique: unknown }).findUnique = async ({ where }: { where: { id: string } }) => {
  if (where.id === CLASS_A_ID) {
    return { id: CLASS_A_ID, institutionId: SCHOOL_A_ID, standardNumber: 10, division: "A", academicYearId: "77777777-7777-4777-8777-777777777777" };
  }
  if (where.id === CLASS_B_ID) {
    return { id: CLASS_B_ID, institutionId: SCHOOL_B_ID, standardNumber: 10, division: "B", academicYearId: "88888888-8888-4888-8888-888888888888" };
  }
  return null;
};

(prisma.studentEnrollment as unknown as { findMany: unknown }).findMany = async () => [
  {
    id: "99999999-9999-4999-8999-999999999999",
    rollNumber: "001",
    omrCode: "001",
    status: RecordStatus.ACTIVE,
    student: {
      id: "10101010-1010-4010-8010-101010101010",
      studentName: "Aarav Kulkarni",
      internalStudentCode: "PILOT-10A-001",
      status: RecordStatus.ACTIVE,
    },
  },
];

const app = await buildServer();

try {
  // 1. Unauthenticated requests fail closed with 401
  const r1 = await app.inject({ method: "GET", url: "/institution/dashboard" });
  assert.equal(r1.statusCode, 401, "Unauthenticated dashboard should return 401");

  const r2 = await app.inject({ method: "GET", url: "/class-sections" });
  assert.equal(r2.statusCode, 401, "Unauthenticated class-sections should return 401");

  // 2. RBAC: FACULTY cannot create class sections (403)
  const r3 = await app.inject({
    method: "POST",
    url: "/class-sections",
    headers: { cookie: `gs_session=${facultyAToken}` },
    payload: { standardNumber: 10, division: "B" },
  });
  assert.equal(r3.statusCode, 403, "FACULTY calling POST /class-sections should return 403");

  // 3. Cross-tenant IDOR: School A admin reading School B class students -> 403
  const r4 = await app.inject({
    method: "GET",
    url: `/class-sections/${CLASS_B_ID}/students`,
    headers: {
      cookie: `gs_session=${adminAToken}`,
      // Spoofed header MUST be ignored
      "x-institution-id": SCHOOL_B_ID,
    },
  });
  assert.equal(r4.statusCode, 403, "Cross-tenant GET /class-sections/:id/students MUST return 403");

  // 4. Cross-tenant IDOR: School A admin enrolling student into School B class -> 403
  const r5 = await app.inject({
    method: "POST",
    url: "/students",
    headers: { cookie: `gs_session=${adminAToken}` },
    payload: {
      studentName: "Cross Tenant Attempt",
      classSectionId: CLASS_B_ID,
      rollNumber: "009",
    },
  });
  assert.equal(r5.statusCode, 403, "Cross-tenant POST /students MUST return 403");

  // 5. Same-tenant access succeeds and preserves VARCHAR leading zeroes
  const r6 = await app.inject({
    method: "GET",
    url: `/class-sections/${CLASS_A_ID}/students`,
    headers: { cookie: `gs_session=${adminAToken}` },
  });
  assert.equal(r6.statusCode, 200, "Same-tenant GET /class-sections/:id/students should return 200");
  const body = r6.json<{ students: Array<{ rollNumber: string; omrCode: string }> }>();
  assert.equal(body.students[0]?.rollNumber, "001", "rollNumber must preserve leading zeroes");
  assert.equal(body.students[0]?.omrCode, "001", "omrCode must preserve leading zeroes");

  // 6. Zod schema enforces VARCHAR numeric strings (leading zeroes preserved)
  const validStudent = createStudentSchema.safeParse({
    studentName: "Ananya Deshmukh",
    classSectionId: CLASS_A_ID,
    rollNumber: "015",
  });
  assert.equal(validStudent.success, true, "Zod should accept '015' as VARCHAR rollNumber");
  if (validStudent.success) {
    assert.equal(validStudent.data.rollNumber, "015");
  }

  const invalidStudent = createStudentSchema.safeParse({
    studentName: "Bad Roll",
    classSectionId: CLASS_A_ID,
    rollNumber: "15A",
  });
  assert.equal(invalidStudent.success, false, "Zod should reject non-digit rollNumber");

  console.log("PASS: All 6 cross-tenant isolation, RBAC, and VARCHAR rollNumber checks passed.");
} finally {
  (prisma.session as unknown as { findUnique: unknown }).findUnique = originalSessionFindUnique;
  (prisma.institutionMembership as unknown as { findUnique: unknown }).findUnique = originalMembershipFindUnique;
  (prisma.classSection as unknown as { findUnique: unknown }).findUnique = originalClassSectionFindUnique;
  (prisma.studentEnrollment as unknown as { findMany: unknown }).findMany = originalEnrollmentFindMany;
  await app.close();
}
