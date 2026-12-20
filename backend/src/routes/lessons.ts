import crypto from "node:crypto";
import { RecordStatus, UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import QRCode from "qrcode";
import { z } from "zod";
import { env } from "../config/env.js";
import { writeAuditLog } from "../lib/audit.js";
import { prisma } from "../lib/prisma.js";
import { assertTenantScope, requireAuth, requireRole } from "../middleware/auth.js";

const lessonIdParamsSchema = z.object({
  id: z.string().uuid("Invalid lesson ID"),
});

const listLessonsQuerySchema = z.object({
  standardNumber: z.coerce.number().int().min(1).max(10).optional(),
  chapterId: z.string().uuid().optional(),
});

const chaptersQuerySchema = z.object({
  standardNumber: z.coerce.number().int().min(1).max(10).optional(),
});

const safeVideoUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(
    (val) => val.startsWith("https://") || val.startsWith("/"),
    "Video URL must use https:// or a safe relative path",
  );

export const createLessonSchema = z.object({
  title: z.string().trim().min(2).max(150),
  summary: z.string().trim().max(500).optional(),
  standardNumber: z.number().int().min(1).max(10),
  chapterId: z.string().uuid().optional(),
  language: z.literal("ENGLISH").default("ENGLISH"), // Hard rule: English only
  videoUrl: safeVideoUrlSchema,
  thumbnailUrl: z.string().trim().max(300).optional(),
  durationSeconds: z.number().int().min(10).max(14400),
});

export const createPairingSchema = z.object({
  ttlMinutes: z.number().int().min(5).max(10).default(10), // Hard rule: 5–10 minutes
});

const displayTokenParamsSchema = z.object({
  token: z.string().trim().min(20).max(128),
});

function hashPairingToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export async function lessonRoutes(app: FastifyInstance): Promise<void> {
  const staffGuard = [requireAuth, requireRole(UserRole.FACULTY, UserRole.INSTITUTION_ADMIN)];

  // GET /curriculum/chapters — Reference Maharashtra State Board chapters for filter dropdowns
  app.get("/curriculum/chapters", { preHandler: staffGuard }, async (request, reply) => {
    const parsedQuery = chaptersQuerySchema.safeParse(request.query ?? {});
    if (!parsedQuery.success) {
      return reply.code(400).send({ error: "Invalid standardNumber filter" });
    }

    const chapters = await prisma.chapter.findMany({
      where: {
        status: RecordStatus.ACTIVE,
        ...(parsedQuery.data.standardNumber
          ? { standardNumber: parsedQuery.data.standardNumber }
          : {}),
      },
      orderBy: [{ standardNumber: "asc" }, { part: "asc" }, { chapterNumber: "asc" }],
      select: {
        id: true,
        standardNumber: true,
        part: true,
        chapterNumber: true,
        name: true,
        topics: {
          orderBy: { topicNumber: "asc" },
          select: {
            id: true,
            topicNumber: true,
            title: true,
          },
        },
      },
    });

    return reply.code(200).send({ chapters });
  });

  // GET /curriculum/topics — Lists Maharashtra State Board syllabus topics by standard or chapter
  app.get("/curriculum/topics", { preHandler: staffGuard }, async (request, reply) => {
    const parsedQuery = listLessonsQuerySchema.safeParse(request.query ?? {});
    if (!parsedQuery.success) {
      return reply.code(400).send({ error: "Invalid topic filter parameters" });
    }

    const topics = await prisma.topic.findMany({
      where: {
        ...(parsedQuery.data.chapterId ? { chapterId: parsedQuery.data.chapterId } : {}),
        ...(parsedQuery.data.standardNumber
          ? { chapter: { standardNumber: parsedQuery.data.standardNumber, status: RecordStatus.ACTIVE } }
          : { chapter: { status: RecordStatus.ACTIVE } }),
      },
      orderBy: [
        { chapter: { standardNumber: "asc" } },
        { chapter: { part: "asc" } },
        { chapter: { chapterNumber: "asc" } },
        { topicNumber: "asc" },
      ],
      select: {
        id: true,
        topicNumber: true,
        title: true,
        chapter: {
          select: {
            id: true,
            standardNumber: true,
            part: true,
            chapterNumber: true,
            name: true,
          },
        },
      },
    });

    return reply.code(200).send({ topics });
  });

  const normalizeLessonVideoUrl = (url: string): string => {
    const legacyPrefix = "https://example.org/ganitsathi/";
    if (url.startsWith(legacyPrefix)) {
      return `/videos/${url.slice(legacyPrefix.length)}`;
    }
    return url;
  };

  const builtinVerifiedLessons = [
    {
      title: "Solving Linear Equations by Elimination",
      summary: "Step-by-step English walkthrough of simultaneous linear equations in two variables (2x + y = 10, x - y = 2).",
      chapterName: "Linear Equations in Two Variables",
      standardNumber: 10,
      videoUrl: "/videos/std10-linear-equations.mp4",
      thumbnailUrl: "/images/lesson-1.png",
      durationSeconds: 44,
    },
    {
      title: "Quadratic Formula & Discriminant Basics",
      summary: "Understanding roots of quadratic equations using Δ = b² - 4ac and the formula method (Maharashtra Board).",
      chapterName: "Quadratic Equations",
      standardNumber: 10,
      videoUrl: "/videos/std10-quadratic-formula.mp4",
      thumbnailUrl: "/images/lesson-2.png",
      durationSeconds: 48,
    },
    {
      title: "Pythagoras Theorem Proof & Applications",
      summary: "Visual right-angled triangle proof and worked ladder example for Pythagorean triplets.",
      chapterName: "Pythagoras Theorem",
      standardNumber: 10,
      videoUrl: "/videos/std10-pythagoras.mp4",
      thumbnailUrl: "/images/lesson-3.png",
      durationSeconds: 38,
    },
    {
      title: "Arithmetic Progression: nth Term & Formula",
      summary: "Spotting first term (a) and common difference (d) and applying tₙ = a + (n-1)d to find any term.",
      chapterName: "Arithmetic Progression",
      standardNumber: 10,
      videoUrl: "/videos/std10-arithmetic-progression.mp4",
      thumbnailUrl: "/images/lesson-1.png",
      durationSeconds: 42,
    },
    {
      title: "Sets, Subsets & Venn Diagrams",
      summary: "Listing form, rule form, union (∪), and intersection (∩) explained visually with Venn diagrams.",
      chapterName: "Sets",
      standardNumber: 9,
      videoUrl: "/videos/std9-sets-venn.mp4",
      thumbnailUrl: "/images/lesson-2.png",
      durationSeconds: 42,
    },
    {
      title: "Algebraic Identities & Expansion Formulas",
      summary: "Geometric area proof of (a+b)², (a-b)², and (a+b)(a-b) plus mental arithmetic shortcuts like 102².",
      chapterName: "Algebra",
      standardNumber: 8,
      videoUrl: "/videos/std8-algebraic-identities.mp4",
      thumbnailUrl: "/images/lesson-3.png",
      durationSeconds: 45,
    },
  ];

  // GET /lessons — Tenant-scoped English Maths lessons library (auto-heals legacy placeholder URLs)
  app.get("/lessons", { preHandler: staffGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedQuery = listLessonsQuerySchema.safeParse(request.query ?? {});
    if (!parsedQuery.success) {
      return reply.code(400).send({ error: "Invalid lesson filter parameters" });
    }

    if (env.NODE_ENV !== "test") {
      try {
        const existing = await prisma.lesson.findMany({
          where: { institutionId: request.auth.institutionId },
          select: { id: true, title: true, videoUrl: true },
        });
        const byTitle = new Map(existing.map((item) => [item.title, item]));
        for (const seed of builtinVerifiedLessons) {
          const found = byTitle.get(seed.title);
          if (found) {
            if (found.videoUrl.startsWith("https://example.org/")) {
              await prisma.lesson.update({
                where: { id: found.id },
                data: {
                  videoUrl: seed.videoUrl,
                  durationSeconds: seed.durationSeconds,
                  summary: seed.summary,
                  thumbnailUrl: seed.thumbnailUrl,
                  isTeacherVerified: true,
                },
              });
            }
          } else {
            const chapter = await prisma.chapter.findFirst({
              where: { standardNumber: seed.standardNumber, name: seed.chapterName },
              select: { id: true },
            });
            await prisma.lesson.create({
              data: {
                institutionId: request.auth.institutionId,
                chapterId: chapter?.id ?? null,
                standardNumber: seed.standardNumber,
                title: seed.title,
                summary: seed.summary,
                language: "ENGLISH",
                videoUrl: seed.videoUrl,
                thumbnailUrl: seed.thumbnailUrl,
                durationSeconds: seed.durationSeconds,
                isTeacherVerified: true,
                verifiedBy: request.auth.userId,
                verifiedAt: new Date(),
                status: RecordStatus.ACTIVE,
                createdBy: request.auth.userId,
              },
            });
          }
        }
      } catch {
        // Non-blocking auto-sync
      }
    }

    const lessons = await prisma.lesson.findMany({
      where: {
        institutionId: request.auth.institutionId,
        status: RecordStatus.ACTIVE,
        language: "ENGLISH",
        ...(parsedQuery.data.standardNumber
          ? { standardNumber: parsedQuery.data.standardNumber }
          : {}),
        ...(parsedQuery.data.chapterId ? { chapterId: parsedQuery.data.chapterId } : {}),
      },
      include: {
        chapter: {
          select: { id: true, name: true, part: true, chapterNumber: true },
        },
      },
      orderBy: [{ standardNumber: "desc" }, { createdAt: "desc" }],
    });

    return reply.code(200).send({
      lessons: lessons.map((l) => ({
        id: l.id,
        title: l.title,
        summary: l.summary,
        standardNumber: l.standardNumber,
        language: l.language,
        videoUrl: normalizeLessonVideoUrl(l.videoUrl),
        thumbnailUrl: l.thumbnailUrl,
        durationSeconds: l.durationSeconds,
        isTeacherVerified: l.isTeacherVerified,
        verifiedAt: l.verifiedAt,
        chapter: l.chapter,
      })),
    });
  });

  // POST /lessons — Adds an English Maths lesson (starts unverified until teacher approves)
  app.post("/lessons", { preHandler: staffGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsed = createLessonSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid lesson payload (English videos only, valid https URL required)",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const created = await prisma.lesson.create({
      data: {
        institutionId: request.auth.institutionId,
        chapterId: parsed.data.chapterId ?? null,
        standardNumber: parsed.data.standardNumber,
        title: parsed.data.title,
        summary: parsed.data.summary ?? null,
        language: "ENGLISH",
        videoUrl: parsed.data.videoUrl,
        thumbnailUrl: parsed.data.thumbnailUrl ?? null,
        durationSeconds: parsed.data.durationSeconds,
        isTeacherVerified: false,
        status: RecordStatus.ACTIVE,
        createdBy: request.auth.userId,
      },
    });

    await writeAuditLog({
      institutionId: request.auth.institutionId,
      userId: request.auth.userId,
      action: "LESSON_CREATED",
      entityType: "Lesson",
      entityId: created.id,
      details: { title: created.title, language: created.language },
    });

    return reply.code(201).send({ lesson: created });
  });

  // POST /lessons/:id/verify — Mandatory teacher verification before TV display
  app.post("/lessons/:id/verify", { preHandler: staffGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = lessonIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid lesson ID" });
    }

    const lesson = await prisma.lesson.findUnique({
      where: { id: parsedParams.data.id },
      select: { id: true, institutionId: true, title: true, isTeacherVerified: true },
    });

    if (!lesson) {
      return reply.code(404).send({ error: "Lesson not found" });
    }
    if (!assertTenantScope(request.auth, lesson.institutionId, reply)) {
      return;
    }

    const updated = await prisma.lesson.update({
      where: { id: lesson.id },
      data: {
        isTeacherVerified: true,
        verifiedBy: request.auth.userId,
        verifiedAt: new Date(),
      },
    });

    await writeAuditLog({
      institutionId: request.auth.institutionId,
      userId: request.auth.userId,
      action: "LESSON_VERIFIED",
      entityType: "Lesson",
      entityId: lesson.id,
      details: { title: lesson.title },
    });

    return reply.code(200).send({ lesson: updated });
  });

  // POST /lessons/:id/display-pairing — Creates short-lived (5–10 min), read-only TV QR token
  app.post("/lessons/:id/display-pairing", { preHandler: staffGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = lessonIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid lesson ID" });
    }

    const parsedBody = createPairingSchema.safeParse(request.body ?? {});
    if (!parsedBody.success) {
      return reply.code(400).send({
        error: "ttlMinutes must be between 5 and 10 minutes",
        details: parsedBody.error.flatten().fieldErrors,
      });
    }

    const lesson = await prisma.lesson.findUnique({
      where: { id: parsedParams.data.id },
      select: {
        id: true,
        institutionId: true,
        title: true,
        isTeacherVerified: true,
        status: true,
      },
    });

    if (!lesson || lesson.status !== RecordStatus.ACTIVE) {
      return reply.code(404).send({ error: "Lesson not found" });
    }
    if (!assertTenantScope(request.auth, lesson.institutionId, reply)) {
      return;
    }
    if (!lesson.isTeacherVerified) {
      return reply.code(409).send({
        error: "Teacher verification is mandatory before displaying a lesson on classroom TV",
      });
    }

    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashPairingToken(rawToken);
    const expiresAt = new Date(Date.now() + parsedBody.data.ttlMinutes * 60 * 1000);

    const record = await prisma.displayPairingToken.create({
      data: {
        institutionId: request.auth.institutionId,
        lessonId: lesson.id,
        tokenHash,
        createdBy: request.auth.userId,
        expiresAt,
      },
      select: { id: true, expiresAt: true },
    });

    await writeAuditLog({
      institutionId: request.auth.institutionId,
      userId: request.auth.userId,
      action: "DISPLAY_PAIRING_CREATED",
      entityType: "Lesson",
      entityId: lesson.id,
      details: {
        pairingId: record.id,
        ttlMinutes: parsedBody.data.ttlMinutes,
        scope: "READ_ONLY_LESSON_MEDIA",
        expiresAt: expiresAt.toISOString(),
      },
    });

    const displayUrl = `${env.CORS_ORIGIN.replace(/\/$/, "")}/display/${rawToken}`;
    const qrDataUrl = await QRCode.toDataURL(displayUrl, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 280,
      color: { dark: "#0F172A", light: "#FFFFFF" },
    });

    return reply.code(201).send({
      pairingId: record.id,
      scope: "READ_ONLY_LESSON_MEDIA",
      displayUrl,
      qrDataUrl,
      expiresAt: record.expiresAt.toISOString(),
      ttlMinutes: parsedBody.data.ttlMinutes,
    });
  });

  // GET /display/:token — Read-only classroom TV endpoint scoped strictly to ONE lesson media item.
  // ZERO access to student records, answer keys, exams, results, or institution IDs.
  app.get(
    "/display/:token",
    {
      config: {
        rateLimit: {
          max: 60,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const parsedParams = displayTokenParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.code(401).send({ error: "Invalid display pairing token" });
      }

      const tokenHash = hashPairingToken(parsedParams.data.token);
      const pairing = await prisma.displayPairingToken.findUnique({
        where: { tokenHash },
        include: {
          lesson: {
            select: {
              title: true,
              summary: true,
              language: true,
              standardNumber: true,
              videoUrl: true,
              thumbnailUrl: true,
              durationSeconds: true,
              isTeacherVerified: true,
              status: true,
              chapter: {
                select: { name: true, part: true },
              },
            },
          },
        },
      });

      if (!pairing || pairing.revokedAt !== null || pairing.expiresAt <= new Date()) {
        return reply.code(401).send({ error: "Display pairing token is invalid or expired" });
      }

      if (pairing.lesson.status !== RecordStatus.ACTIVE || !pairing.lesson.isTeacherVerified) {
        return reply.code(403).send({ error: "Lesson is not verified or no longer active" });
      }

      // Explicitly return ONLY lesson media fields — never PII, exams, or answer keys
      return reply.code(200).send({
        scope: "READ_ONLY_LESSON_MEDIA",
        expiresAt: pairing.expiresAt.toISOString(),
        lesson: {
          title: pairing.lesson.title,
          summary: pairing.lesson.summary,
          language: pairing.lesson.language,
          standardNumber: pairing.lesson.standardNumber,
          chapterName: pairing.lesson.chapter?.name ?? null,
          chapterPart: pairing.lesson.chapter?.part ?? null,
          videoUrl: pairing.lesson.videoUrl,
          thumbnailUrl: pairing.lesson.thumbnailUrl,
          durationSeconds: pairing.lesson.durationSeconds,
        },
      });
    },
  );
}
