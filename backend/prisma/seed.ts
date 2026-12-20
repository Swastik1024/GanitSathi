import "dotenv/config";
import crypto from "node:crypto";
import { PrismaClient, RecordStatus, UserRole } from "@prisma/client";
import { hashPassword } from "../src/lib/password.js";

const prisma = new PrismaClient();

interface ChapterSeed {
  standardNumber: number;
  part: string;
  chapterNumber: number;
  name: string;
}

function buildMaharashtraMathsChapters(): ChapterSeed[] {
  const chapters: ChapterSeed[] = [];

  // Primary (Std 1–5) from ROADMAP.md
  const primaryTopics = [
    "Numbers & Place Value",
    "Basic Operations",
    "Fractions & Decimals",
    "Measurement & Time",
    "Basic Geometry",
    "Data Handling",
  ];
  for (let std = 1; std <= 5; std += 1) {
    primaryTopics.forEach((name, index) => {
      chapters.push({
        standardNumber: std,
        part: "CORE",
        chapterNumber: index + 1,
        name,
      });
    });
  }

  // Upper Primary (Std 6–8) from ROADMAP.md
  const upperPrimaryTopics = [
    "Number System",
    "Commercial Math",
    "Algebra",
    "Geometry & Constructions",
    "Mensuration & Statistics",
  ];
  for (let std = 6; std <= 8; std += 1) {
    upperPrimaryTopics.forEach((name, index) => {
      chapters.push({
        standardNumber: std,
        part: "CORE",
        chapterNumber: index + 1,
        name,
      });
    });
  }

  // Std 9 (Algebra) from ROADMAP.md
  const std9Algebra = [
    "Sets",
    "Real Numbers",
    "Polynomials",
    "Ratio & Proportion",
    "Linear Equations in Two Variables",
    "Financial Planning",
    "Statistics",
  ];
  std9Algebra.forEach((name, index) => {
    chapters.push({
      standardNumber: 9,
      part: "Algebra",
      chapterNumber: index + 1,
      name,
    });
  });

  // Std 9 (Geometry) from ROADMAP.md
  const std9Geometry = [
    "Basic Concepts",
    "Parallel Lines",
    "Triangles",
    "Constructions",
    "Quadrilaterals",
    "Circle",
    "Co-ordinate Geometry",
    "Trigonometry",
    "Surface Area & Volume",
  ];
  std9Geometry.forEach((name, index) => {
    chapters.push({
      standardNumber: 9,
      part: "Geometry",
      chapterNumber: index + 1,
      name,
    });
  });

  // Std 10 (Maths 1 — Algebra) from ROADMAP.md
  const std10Maths1 = [
    "Linear Equations in Two Variables",
    "Quadratic Equations",
    "Arithmetic Progression",
    "Financial Planning",
    "Probability",
    "Statistics",
  ];
  std10Maths1.forEach((name, index) => {
    chapters.push({
      standardNumber: 10,
      part: "Maths 1 — Algebra",
      chapterNumber: index + 1,
      name,
    });
  });

  // Std 10 (Maths 2 — Geometry) from ROADMAP.md
  const std10Maths2 = [
    "Similarity",
    "Pythagoras Theorem",
    "Circle",
    "Geometric Constructions",
    "Co-ordinate Geometry",
    "Trigonometry",
    "Mensuration",
  ];
  std10Maths2.forEach((name, index) => {
    chapters.push({
      standardNumber: 10,
      part: "Maths 2 — Geometry",
      chapterNumber: index + 1,
      name,
    });
  });

  return chapters;
}

function resolveDevPassword(envKey: string, label: string): { password: string; generated: boolean } {
  const fromEnv = process.env[envKey]?.trim();
  if (fromEnv && fromEnv.length > 0 && !fromEnv.startsWith("CHANGE_ME")) {
    return { password: fromEnv, generated: false };
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${envKey} must be explicitly set when seeding in production.`);
  }
  const generatedPassword = `GS-${crypto.randomBytes(6).toString("base64url")}`;
  console.log(`[LOCAL DEV ONLY] Generated seed password for ${label}: ${generatedPassword}`);
  return { password: generatedPassword, generated: true };
}

async function main(): Promise<void> {
  console.log("Seeding GanitSathi database...");

  // 1. Demo Institution
  const institution = await prisma.institution.upsert({
    where: { institutionCode: "PILOT001" },
    update: {
      institutionName: "PCCOE Pilot School",
      status: RecordStatus.ACTIVE,
    },
    create: {
      institutionName: "PCCOE Pilot School",
      institutionCode: "PILOT001",
      address: "Pune, Maharashtra",
      status: RecordStatus.ACTIVE,
    },
  });

  // 2. Active Academic Year ("2026-27")
  let academicYear = await prisma.academicYear.findFirst({
    where: {
      institutionId: institution.id,
      label: "2026-27",
    },
  });
  if (!academicYear) {
    academicYear = await prisma.academicYear.create({
      data: {
        institutionId: institution.id,
        label: "2026-27",
        startDate: new Date("2026-06-01T00:00:00.000Z"),
        endDate: new Date("2027-04-30T00:00:00.000Z"),
        isActive: true,
      },
    });
  } else if (!academicYear.isActive) {
    academicYear = await prisma.academicYear.update({
      where: { id: academicYear.id },
      data: { isActive: true },
    });
  }

  // 3. Demo Class Section (Standard 10, Division A)
  let classSection = await prisma.classSection.findFirst({
    where: {
      institutionId: institution.id,
      academicYearId: academicYear.id,
      standardNumber: 10,
      division: "A",
    },
  });
  if (!classSection) {
    classSection = await prisma.classSection.create({
      data: {
        institutionId: institution.id,
        academicYearId: academicYear.id,
        standardNumber: 10,
        division: "A",
        status: RecordStatus.ACTIVE,
      },
    });
  }

  // 4. Three Staff Accounts (NO student login accounts)
  const staffSeeds: Array<{
    name: string;
    email: string;
    role: UserRole;
    envKey: string;
  }> = [
    {
      name: "GanitSathi Super Admin",
      email: "superadmin@ganitsathi.local",
      role: UserRole.SUPER_ADMIN,
      envKey: "SEED_SUPER_ADMIN_PASSWORD",
    },
    {
      name: "Pilot School Admin",
      email: "admin@pccoepilot.local",
      role: UserRole.INSTITUTION_ADMIN,
      envKey: "SEED_INSTITUTION_ADMIN_PASSWORD",
    },
    {
      name: "Std 10 Maths Faculty",
      email: "faculty@pccoepilot.local",
      role: UserRole.FACULTY,
      envKey: "SEED_FACULTY_PASSWORD",
    },
  ];

  for (const staff of staffSeeds) {
    const existing = await prisma.user.findUnique({ where: { email: staff.email } });
    const { password } = resolveDevPassword(staff.envKey, `${staff.role} (${staff.email})`);
    const passwordHash = await hashPassword(password);

    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: {
            name: staff.name,
            status: RecordStatus.ACTIVE,
            // Only overwrite password when explicitly provided via env
            ...(process.env[staff.envKey] && !process.env[staff.envKey]?.startsWith("CHANGE_ME")
              ? { passwordHash }
              : {}),
          },
        })
      : await prisma.user.create({
          data: {
            name: staff.name,
            email: staff.email,
            passwordHash,
            status: RecordStatus.ACTIVE,
          },
        });

    await prisma.institutionMembership.upsert({
      where: {
        institutionId_userId: {
          institutionId: institution.id,
          userId: user.id,
        },
      },
      update: {
        role: staff.role,
        status: RecordStatus.ACTIVE,
      },
      create: {
        institutionId: institution.id,
        userId: user.id,
        role: staff.role,
        status: RecordStatus.ACTIVE,
      },
    });
  }

  // Optional local-dev owner account from gitignored .env (never hardcoded in source)
  const ownerEmail = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD?.trim();
  const ownerRoleRaw = process.env.SEED_OWNER_ROLE?.trim().toUpperCase();
  if (ownerEmail && ownerPassword && !ownerPassword.startsWith("CHANGE_ME")) {
    const ownerRole =
      ownerRoleRaw === UserRole.FACULTY
        ? UserRole.FACULTY
        : ownerRoleRaw === UserRole.SUPER_ADMIN
          ? UserRole.SUPER_ADMIN
          : UserRole.INSTITUTION_ADMIN;
    const ownerHash = await hashPassword(ownerPassword);
    const ownerUser = await prisma.user.upsert({
      where: { email: ownerEmail },
      update: {
        passwordHash: ownerHash,
        status: RecordStatus.ACTIVE,
      },
      create: {
        name: "Pilot School Owner",
        email: ownerEmail,
        passwordHash: ownerHash,
        status: RecordStatus.ACTIVE,
      },
    });
    await prisma.institutionMembership.upsert({
      where: {
        institutionId_userId: {
          institutionId: institution.id,
          userId: ownerUser.id,
        },
      },
      update: { role: ownerRole, status: RecordStatus.ACTIVE },
      create: {
        institutionId: institution.id,
        userId: ownerUser.id,
        role: ownerRole,
        status: RecordStatus.ACTIVE,
      },
    });
    console.log(`[SEED] Configured owner account ${ownerEmail} (${ownerRole})`);
  }

  // 5. Five Sample Student Profiles & Enrollments (VARCHAR preserving leading zeroes "001"–"005")
  const sampleStudents = [
    { roll: "001", name: "Aarav Kulkarni", code: "PILOT-10A-001" },
    { roll: "002", name: "Ananya Deshmukh", code: "PILOT-10A-002" },
    { roll: "003", name: "Rohan Patil", code: "PILOT-10A-003" },
    { roll: "004", name: "Sneha Joshi", code: "PILOT-10A-004" },
    { roll: "005", name: "Vikram Shinde", code: "PILOT-10A-005" },
  ];

  for (const s of sampleStudents) {
    const existingEnrollment = await prisma.studentEnrollment.findUnique({
      where: {
        institutionId_academicYearId_classSectionId_rollNumber: {
          institutionId: institution.id,
          academicYearId: academicYear.id,
          classSectionId: classSection.id,
          rollNumber: s.roll,
        },
      },
    });

    if (!existingEnrollment) {
      const profile = await prisma.studentProfile.create({
        data: {
          institutionId: institution.id,
          studentName: s.name,
          internalStudentCode: s.code,
          status: RecordStatus.ACTIVE,
        },
      });

      await prisma.studentEnrollment.create({
        data: {
          studentId: profile.id,
          classSectionId: classSection.id,
          academicYearId: academicYear.id,
          institutionId: institution.id,
          rollNumber: s.roll, // VARCHAR preserves leading zeroes
          omrCode: s.roll, // VARCHAR preserves leading zeroes
          status: RecordStatus.ACTIVE,
        },
      });
    }
  }

  // 6. Maharashtra State Board Mathematics Curriculum (Std 1–10)
  const subject = await prisma.subject.upsert({
    where: { code: "MATHS_MSB" },
    update: {
      name: "Mathematics",
      board: "Maharashtra State Board",
      description: "Standards 1–10 Mathematics curriculum (phased rollout).",
      status: RecordStatus.ACTIVE,
    },
    create: {
      code: "MATHS_MSB",
      name: "Mathematics",
      board: "Maharashtra State Board",
      description: "Standards 1–10 Mathematics curriculum (phased rollout).",
      status: RecordStatus.ACTIVE,
    },
  });

  const chapters = buildMaharashtraMathsChapters();
  for (const ch of chapters) {
    await prisma.chapter.upsert({
      where: {
        subjectId_standardNumber_part_chapterNumber: {
          subjectId: subject.id,
          standardNumber: ch.standardNumber,
          part: ch.part,
          chapterNumber: ch.chapterNumber,
        },
      },
      update: {
        name: ch.name,
        status: RecordStatus.ACTIVE,
      },
      create: {
        subjectId: subject.id,
        standardNumber: ch.standardNumber,
        part: ch.part,
        chapterNumber: ch.chapterNumber,
        name: ch.name,
        status: RecordStatus.ACTIVE,
      },
    });
  }

  // 7. Sample English Teacher-Verified Maths Lessons (Std 10)
  const facultyUser = await prisma.user.findUnique({ where: { email: "faculty@pccoepilot.local" } });
  const linearEqChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 10, name: "Linear Equations in Two Variables" },
  });
  const quadraticChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 10, name: "Quadratic Equations" },
  });
  const pythagorasChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 10, name: "Pythagoras Theorem" },
  });

  if (facultyUser) {
    const lessonSeeds = [
      {
        title: "Solving Linear Equations by Elimination",
        summary: "Step-by-step English walkthrough of simultaneous linear equations in two variables.",
        chapterId: linearEqChapter?.id ?? null,
        standardNumber: 10,
        videoUrl: "https://example.org/ganitsathi/std10-linear-equations.mp4",
        thumbnailUrl: "/images/lesson-1.png",
        durationSeconds: 540,
      },
      {
        title: "Quadratic Formula & Discriminant Basics",
        summary: "Understanding roots of quadratic equations using the formula method (Maharashtra Board).",
        chapterId: quadraticChapter?.id ?? null,
        standardNumber: 10,
        videoUrl: "https://example.org/ganitsathi/std10-quadratic-formula.mp4",
        thumbnailUrl: "/images/lesson-2.png",
        durationSeconds: 615,
      },
      {
        title: "Pythagoras Theorem Proof & Applications",
        summary: "Visual geometric proof and worked numerical examples for right-angled triangles.",
        chapterId: pythagorasChapter?.id ?? null,
        standardNumber: 10,
        videoUrl: "https://example.org/ganitsathi/std10-pythagoras.mp4",
        thumbnailUrl: "/images/lesson-3.png",
        durationSeconds: 480,
      },
    ];

    for (const item of lessonSeeds) {
      const existingLesson = await prisma.lesson.findFirst({
        where: { institutionId: institution.id, title: item.title },
      });
      if (!existingLesson) {
        await prisma.lesson.create({
          data: {
            institutionId: institution.id,
            chapterId: item.chapterId,
            standardNumber: item.standardNumber,
            title: item.title,
            summary: item.summary,
            language: "ENGLISH",
            videoUrl: item.videoUrl,
            thumbnailUrl: item.thumbnailUrl,
            durationSeconds: item.durationSeconds,
            isTeacherVerified: true,
            verifiedBy: facultyUser.id,
            verifiedAt: new Date(),
            status: RecordStatus.ACTIVE,
            createdBy: facultyUser.id,
          },
        });
      }
    }
  }

  console.log(
    `Seed complete: institution=${institution.institutionCode}, academicYear=${academicYear.label}, class=Std ${classSection.standardNumber}-${classSection.division}, students=${sampleStudents.length}, chapters=${chapters.length}`,
  );
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
