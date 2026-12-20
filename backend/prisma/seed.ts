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

  const CHAPTER_TOPICS: Record<string, string[]> = {
    "Numbers & Place Value": ["Reading & Writing Numbers", "Place Value & Expanded Form", "Comparing & Ordering Numbers", "Rounding Off Numbers"],
    "Basic Operations": ["Addition & Word Problems", "Subtraction with Borrowing", "Multiplication Tables & Methods", "Division & Remainder Check"],
    "Fractions & Decimals": ["Proper, Improper & Mixed Fractions", "Equivalent Fractions", "Decimal Place Value", "Adding & Subtracting Decimals"],
    "Measurement & Time": ["Length, Mass & Capacity Units", "Unit Conversions", "Reading Clocks & Calendars", "Elapsed Time Problems"],
    "Basic Geometry": ["Points, Lines & Rays", "Angles & Types of Angles", "Triangles & Quadrilaterals", "Perimeter & Area Basics"],
    "Data Handling": ["Tally Marks & Frequency Tables", "Reading Pictographs", "Bar Graphs", "Interpreting Real-Life Data"],
    "Number System": ["Integers on the Number Line", "Operations on Rational Numbers", "HCF & LCM Applications", "Indices & Laws of Exponents"],
    "Commercial Math": ["Ratio & Unitary Method", "Percentage Conversions", "Profit, Loss & Discount", "Simple & Compound Interest"],
    "Algebra": ["Algebraic Expressions & Terms", "Expansion Formulas & Identities", "Factorisation of Expressions", "Solving Linear Equations"],
    "Geometry & Constructions": ["Angle Pairs & Parallel Lines", "Congruence of Triangles", "Perpendicular & Angle Bisectors", "Quadrilateral Properties"],
    "Mensuration & Statistics": ["Area of Polygons & Circles", "Surface Area & Volume of Cuboids", "Mean, Median & Mode", "Subdivided Bar Graphs"],
    "Sets": ["Listing & Rule Method", "Types of Sets & Subsets", "Venn Diagrams", "Union, Intersection & Word Problems"],
    "Real Numbers": ["Rational & Irrational Numbers", "Surds & Simplification", "Operations on Like Surds", "Absolute Value"],
    "Polynomials": ["Degree & Standard Form", "Operations on Polynomials", "Synthetic Division", "Remainder & Factor Theorem"],
    "Ratio & Proportion": ["Properties of Equal Ratios", "Continued Proportion", "k-Method Applications", "Word Problems on Ratios"],
    "Linear Equations in Two Variables": ["Elimination Method", "Substitution & Graphical Method", "Cramer's Rule (Determinants)", "Word Problems & Reducible Equations"],
    "Financial Planning": ["Savings & Investments", "GST & Tax Invoice Basics", "Income Tax Slabs & Rebates", "Shares, Mutual Funds & SIP"],
    "Statistics": ["Grouped Frequency Distribution", "Mean (Direct, Assumed & Step Deviation)", "Median & Mode of Grouped Data", "Histograms, Frequency Polygons & Pie Diagrams"],
    "Basic Concepts": ["Coordinates & Distance on a Number Line", "Betweenness & Segment Addition", "Conditional Statements & Proofs"],
    "Parallel Lines": ["Transversal & Angle Pairs", "Interior, Alternate & Corresponding Angles", "Tests for Parallel Lines"],
    "Triangles": ["Remote Interior Angle Theorem", "Congruence Tests (SSS, SAS, ASA, RHS)", "Isosceles Triangle & Midpoint Theorem"],
    "Constructions": ["Constructing Triangles Given Perimeter", "Constructing Tangents to a Circle", "Dividing a Line Segment in a Ratio"],
    "Quadrilaterals": ["Properties of Parallelogram", "Rectangle, Rhombus & Square Tests", "Trapezium & Midpoint Applications"],
    "Circle": ["Chords & Arcs Properties", "Inscribed Angle Theorem", "Cyclic Quadrilaterals", "Tangent-Secant Theorem"],
    "Co-ordinate Geometry": ["Distance Formula", "Section & Midpoint Formula", "Centroid Formula & Slope of a Line"],
    "Trigonometry": ["Trigonometric Ratios (sin, cos, tan)", "Standard Angle Values (0° to 90°)", "Trigonometric Identities", "Heights & Distances (Angle of Elevation)"],
    "Surface Area & Volume": ["Cone & Frustum Formulas", "Sphere & Hemisphere", "Combined Solids Word Problems"],
    "Quadratic Equations": ["Standard Form & Factorisation", "Completing the Square Method", "Quadratic Formula & Discriminant (Δ)", "Nature of Roots & Applications"],
    "Arithmetic Progression": ["Identifying an A.P. (a & d)", "nth Term Formula (tₙ)", "Sum of First n Terms (Sₙ)", "Real-Life Applications of A.P."],
    "Probability": ["Random Experiments & Sample Space", "Events & Favourable Outcomes", "Classical Probability Formula", "Coins, Dice & Cards Problems"],
    "Similarity": ["Ratio of Areas of Two Triangles", "Basic Proportionality Theorem (BPT)", "Tests of Similarity (AA, SAS, SSS)", "Theorem of Areas of Similar Triangles"],
    "Pythagoras Theorem": ["Pythagorean Triplets", "Proof & Converse of Pythagoras Theorem", "30°-60°-90° & 45°-45°-90° Theorems", "Apollonius Theorem & Applications"],
    "Geometric Constructions": ["Constructing Similar Triangles", "Tangents Using Centre of Circle", "Tangents Without Using Centre"],
    "Mensuration": ["Area of Sector & Segment", "Length of an Arc", "Volume & Surface Area of 3D Solids"],
  };

  const chapters = buildMaharashtraMathsChapters();
  let topicCount = 0;
  for (const ch of chapters) {
    const savedChapter = await prisma.chapter.upsert({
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

    const topicsForChapter = CHAPTER_TOPICS[ch.name] ?? [
      `Introduction to ${ch.name}`,
      `Core Concepts & Formulas`,
      `Worked Examples & Practice`,
    ];
    for (let tIdx = 0; tIdx < topicsForChapter.length; tIdx += 1) {
      await prisma.topic.upsert({
        where: {
          chapterId_topicNumber: {
            chapterId: savedChapter.id,
            topicNumber: tIdx + 1,
          },
        },
        update: { title: topicsForChapter[tIdx]! },
        create: {
          chapterId: savedChapter.id,
          topicNumber: tIdx + 1,
          title: topicsForChapter[tIdx]!,
        },
      });
      topicCount += 1;
    }
  }

  // 7. Teacher-Verified English Maths Video Lessons (Real local HD MP4s in /videos/)
  const facultyUser = await prisma.user.findUnique({ where: { email: "faculty@pccoepilot.local" } });
  const linearEqChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 10, name: "Linear Equations in Two Variables" },
  });
  const quadraticChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 10, name: "Quadratic Equations" },
  });
  const apChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 10, name: "Arithmetic Progression" },
  });
  const pythagorasChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 10, name: "Pythagoras Theorem" },
  });
  const std9SetsChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 9, name: "Sets" },
  });
  const std8AlgebraChapter = await prisma.chapter.findFirst({
    where: { subjectId: subject.id, standardNumber: 8, name: "Algebra" },
  });

  if (facultyUser) {
    const lessonSeeds = [
      {
        title: "Solving Linear Equations by Elimination",
        summary: "Step-by-step English walkthrough of simultaneous linear equations in two variables (2x + y = 10, x - y = 2).",
        chapterId: linearEqChapter?.id ?? null,
        standardNumber: 10,
        videoUrl: "/videos/std10-linear-equations.mp4",
        thumbnailUrl: "/images/lesson-1.png",
        durationSeconds: 44,
      },
      {
        title: "Quadratic Formula & Discriminant Basics",
        summary: "Understanding roots of quadratic equations using Δ = b² - 4ac and the formula method (Maharashtra Board).",
        chapterId: quadraticChapter?.id ?? null,
        standardNumber: 10,
        videoUrl: "/videos/std10-quadratic-formula.mp4",
        thumbnailUrl: "/images/lesson-2.png",
        durationSeconds: 48,
      },
      {
        title: "Pythagoras Theorem Proof & Applications",
        summary: "Visual right-angled triangle proof and worked ladder example for Pythagorean triplets.",
        chapterId: pythagorasChapter?.id ?? null,
        standardNumber: 10,
        videoUrl: "/videos/std10-pythagoras.mp4",
        thumbnailUrl: "/images/lesson-3.png",
        durationSeconds: 38,
      },
      {
        title: "Arithmetic Progression: nth Term & Formula",
        summary: "Spotting first term (a) and common difference (d) and applying tₙ = a + (n-1)d to find any term.",
        chapterId: apChapter?.id ?? null,
        standardNumber: 10,
        videoUrl: "/videos/std10-arithmetic-progression.mp4",
        thumbnailUrl: "/images/lesson-1.png",
        durationSeconds: 42,
      },
      {
        title: "Sets, Subsets & Venn Diagrams",
        summary: "Listing form, rule form, union (∪), and intersection (∩) explained visually with Venn diagrams.",
        chapterId: std9SetsChapter?.id ?? null,
        standardNumber: 9,
        videoUrl: "/videos/std9-sets-venn.mp4",
        thumbnailUrl: "/images/lesson-2.png",
        durationSeconds: 42,
      },
      {
        title: "Algebraic Identities & Expansion Formulas",
        summary: "Geometric area proof of (a+b)², (a-b)², and (a+b)(a-b) plus mental arithmetic shortcuts like 102².",
        chapterId: std8AlgebraChapter?.id ?? null,
        standardNumber: 8,
        videoUrl: "/videos/std8-algebraic-identities.mp4",
        thumbnailUrl: "/images/lesson-3.png",
        durationSeconds: 45,
      },
    ];

    for (const item of lessonSeeds) {
      const existingLesson = await prisma.lesson.findFirst({
        where: { institutionId: institution.id, title: item.title },
      });
      if (existingLesson) {
        await prisma.lesson.update({
          where: { id: existingLesson.id },
          data: {
            summary: item.summary,
            chapterId: item.chapterId,
            standardNumber: item.standardNumber,
            videoUrl: item.videoUrl,
            thumbnailUrl: item.thumbnailUrl,
            durationSeconds: item.durationSeconds,
            isTeacherVerified: true,
            status: RecordStatus.ACTIVE,
          },
        });
      } else {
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
    `Seed complete: institution=${institution.institutionCode}, academicYear=${academicYear.label}, class=Std ${classSection.standardNumber}-${classSection.division}, students=${sampleStudents.length}, chapters=${chapters.length}, topics=${topicCount}`,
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
