import crypto from "node:crypto";
import { AnswerState, Prisma, RecordStatus, ScanStatus, UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { computeScoreFromAnswers } from "../lib/omrClient.js";
import { enqueueOmrScanJob } from "../lib/omrQueue.js";
import { prisma } from "../lib/prisma.js";
import {
  createSignedOverlayPath,
  detectScanMagicBytes,
  MAX_SCAN_UPLOAD_BYTES,
  readPrivateFile,
  savePrivateScanFile,
  verifySignedOverlayToken,
} from "../lib/storage.js";
import { assertTenantScope, requireAuth, requireRole } from "../middleware/auth.js";

const examIdParamsSchema = z.object({
  id: z.string().uuid("Invalid exam ID"),
});

const scanIdParamsSchema = z.object({
  scanId: z.string().uuid("Invalid scan ID"),
});

const overlayQuerySchema = z.object({
  exp: z.coerce.number().int().optional(),
  sig: z.string().min(16).max(128).optional(),
});

export const reviewScanBodySchema = z.object({
  enrollmentId: z.string().uuid("Valid student enrollmentId is required").optional(),
  answers: z
    .array(
      z.object({
        questionNumber: z.number().int().min(1).max(60),
        selectedOption: z.enum(["A", "B", "C", "D"]).nullable(),
      }),
    )
    .default([]),
  reason: z.string().trim().min(5, "A clear review reason (at least 5 characters) is mandatory").max(500),
});

export async function omrScanRoutes(app: FastifyInstance): Promise<void> {
  const facultyGuard = [requireAuth, requireRole(UserRole.FACULTY)];

  // POST /exams/:id/omr-scans — Upload scanned OMR sheet (JPEG/PNG/PDF, <= 10 MB, magic bytes checked)
  app.post(
    "/exams/:id/omr-scans",
    {
      preHandler: facultyGuard,
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      if (!request.auth) {
        return reply.code(401).send({ error: "Authentication required" });
      }

      const parsedParams = examIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.code(400).send({ error: "Invalid exam ID" });
      }

      const exam = await prisma.examination.findUnique({
        where: { id: parsedParams.data.id },
        select: {
          id: true,
          institutionId: true,
          answerKeyLocked: true,
        },
      });

      if (!exam) {
        return reply.code(404).send({ error: "Exam not found" });
      }

      if (!assertTenantScope(request.auth, exam.institutionId, reply)) {
        return;
      }

      if (!exam.answerKeyLocked) {
        return reply.code(409).send({
          error: "Exam must be finalized (answer key locked) before uploading OMR scans.",
        });
      }

      const part = await request.file();
      if (!part) {
        return reply.code(400).send({ error: "No scan file provided." });
      }

      const chunks: Buffer[] = [];
      let totalSize = 0;
      for await (const chunk of part.file) {
        totalSize += chunk.length;
        if (totalSize > MAX_SCAN_UPLOAD_BYTES) {
          return reply.code(413).send({ error: "File exceeds maximum allowed size of 10 MB." });
        }
        chunks.push(chunk);
      }

      const fileBuffer = Buffer.concat(chunks);
      if (fileBuffer.length === 0) {
        return reply.code(400).send({ error: "Uploaded file is empty." });
      }

      // Verify actual magic bytes (never trust extension or Content-Type alone)
      const kind = detectScanMagicBytes(fileBuffer);
      if (!kind) {
        return reply.code(400).send({
          error: "Invalid file magic bytes. Allowed types: image/jpeg, image/png, application/pdf.",
        });
      }

      const scanId = crypto.randomUUID();
      const fileUri = savePrivateScanFile(scanId, kind, fileBuffer);

      const scan = await prisma.omrScan.create({
        data: {
          id: scanId,
          examId: exam.id,
          uploadedBy: request.auth.userId,
          fileUri,
          status: ScanStatus.QUEUED,
        },
        select: {
          id: true,
          examId: true,
          status: true,
          createdAt: true,
        },
      });

      // Kick off asynchronous processing (BullMQ + Redis if configured, else in-process)
      const queueMode = await enqueueOmrScanJob(scan.id);

      return reply.code(202).send({ scan, queueMode });
    },
  );

  // GET /exams/:id/omr-scans — List scans with statuses for caller's institution's exam
  app.get("/exams/:id/omr-scans", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = examIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid exam ID" });
    }

    const exam = await prisma.examination.findUnique({
      where: { id: parsedParams.data.id },
      select: { id: true, institutionId: true },
    });

    if (!exam) {
      return reply.code(404).send({ error: "Exam not found" });
    }

    if (!assertTenantScope(request.auth, exam.institutionId, reply)) {
      return;
    }

    const scans = await prisma.omrScan.findMany({
      where: { examId: exam.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        sheetSerial: true,
        detectedOmrCode: true,
        matchedEnrollmentId: true,
        reviewReason: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return reply.code(200).send({ scans });
  });

  // GET /omr-scans/:scanId — Scan details, signed overlay URL, matched student, and answers
  app.get("/omr-scans/:scanId", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = scanIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid scan ID" });
    }

    const scan = await prisma.omrScan.findUnique({
      where: { id: parsedParams.data.scanId },
      include: {
        exam: {
          select: {
            id: true,
            institutionId: true,
            examCode: true,
            name: true,
            classSectionId: true,
            totalQuestions: true,
            totalMarks: true,
            classSection: {
              select: { standardNumber: true, division: true, academicYearId: true },
            },
          },
        },
        answers: {
          orderBy: { questionNumber: "asc" },
          select: {
            id: true,
            questionNumber: true,
            detectedOption: true,
            state: true,
            confidenceScore: true,
          },
        },
      },
    });

    if (!scan) {
      return reply.code(404).send({ error: "OMR scan not found" });
    }

    if (!assertTenantScope(request.auth, scan.exam.institutionId, reply)) {
      return;
    }

    // Fetch active class enrollments so Faculty can manually assign student if unmatched/ambiguous
    const classEnrollments = await prisma.studentEnrollment.findMany({
      where: {
        institutionId: request.auth.institutionId,
        academicYearId: scan.exam.classSection.academicYearId,
        classSectionId: scan.exam.classSectionId,
        status: RecordStatus.ACTIVE,
      },
      include: {
        student: { select: { id: true, studentName: true } },
      },
      orderBy: { rollNumber: "asc" },
    });

    const matchedEnrollment = scan.matchedEnrollmentId
      ? classEnrollments.find((e) => e.id === scan.matchedEnrollmentId) ?? null
      : null;

    const overlaySignedUrl = scan.overlayUri
      ? createSignedOverlayPath(scan.id, scan.exam.institutionId, 300)
      : null;

    return reply.code(200).send({
      scan: {
        id: scan.id,
        examId: scan.examId,
        sheetSerial: scan.sheetSerial,
        detectedOmrCode: scan.detectedOmrCode,
        matchedEnrollmentId: scan.matchedEnrollmentId,
        matchedStudent: matchedEnrollment
          ? {
              enrollmentId: matchedEnrollment.id,
              studentName: matchedEnrollment.student.studentName,
              rollNumber: matchedEnrollment.rollNumber,
              omrCode: matchedEnrollment.omrCode,
            }
          : null,
        reviewReason: scan.reviewReason,
        status: scan.status,
        overlaySignedUrl,
        createdAt: scan.createdAt,
        updatedAt: scan.updatedAt,
        exam: {
          id: scan.exam.id,
          examCode: scan.exam.examCode,
          name: scan.exam.name,
          totalQuestions: scan.exam.totalQuestions,
          totalMarks: scan.exam.totalMarks,
          standardNumber: scan.exam.classSection.standardNumber,
          division: scan.exam.classSection.division,
        },
        answers: scan.answers,
        classStudents: classEnrollments.map((e) => ({
          enrollmentId: e.id,
          studentName: e.student.studentName,
          rollNumber: e.rollNumber,
          omrCode: e.omrCode,
        })),
      },
    });
  });

  // GET /omr-scans/:scanId/overlay — Serves private annotated overlay PNG via short-lived signed URL
  app.get("/omr-scans/:scanId/overlay", async (request, reply) => {
    const parsedParams = scanIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid scan ID" });
    }

    const parsedQuery = overlayQuerySchema.safeParse(request.query ?? {});
    if (!parsedQuery.success) {
      return reply.code(400).send({ error: "Invalid overlay query parameters" });
    }

    const scan = await prisma.omrScan.findUnique({
      where: { id: parsedParams.data.scanId },
      select: {
        id: true,
        overlayUri: true,
        exam: { select: { institutionId: true } },
      },
    });

    if (!scan || !scan.overlayUri) {
      return reply.code(404).send({ error: "Overlay image not found" });
    }

    const { exp, sig } = parsedQuery.data;
    if (exp === undefined || !sig) {
      return reply.code(403).send({ error: "Valid signed overlay token is required" });
    }

    const valid = verifySignedOverlayToken({
      scanId: scan.id,
      institutionId: scan.exam.institutionId,
      exp,
      sig,
    });
    if (!valid) {
      return reply.code(403).send({ error: "Overlay link is invalid or expired" });
    }

    const png = readPrivateFile(scan.overlayUri);
    if (!png) {
      return reply.code(404).send({ error: "Overlay file missing from private storage" });
    }

    reply
      .header("Content-Type", "image/png")
      .header("Cache-Control", "private, max-age=60")
      .header("X-Content-Type-Options", "nosniff");

    return reply.code(200).send(png);
  });

  // POST /omr-scans/:scanId/review — Manual correction + mandatory reason + audit log + transactional result save
  app.post("/omr-scans/:scanId/review", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = scanIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid scan ID" });
    }

    const parsedBody = reviewScanBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.code(400).send({
        error: "Invalid review payload",
        details: parsedBody.error.flatten().fieldErrors,
      });
    }

    const scan = await prisma.omrScan.findUnique({
      where: { id: parsedParams.data.scanId },
      include: {
        exam: {
          include: {
            classSection: { select: { academicYearId: true, id: true, institutionId: true } },
            questions: { orderBy: { questionNumber: "asc" } },
          },
        },
        answers: { orderBy: { questionNumber: "asc" } },
      },
    });

    if (!scan) {
      return reply.code(404).send({ error: "OMR scan not found" });
    }

    if (!assertTenantScope(request.auth, scan.exam.institutionId, reply)) {
      return;
    }

    const targetEnrollmentId = parsedBody.data.enrollmentId ?? scan.matchedEnrollmentId;
    if (!targetEnrollmentId) {
      return reply.code(400).send({
        error: "A valid student enrollmentId must be selected before approving.",
      });
    }

    const enrollment = await prisma.studentEnrollment.findUnique({
      where: { id: targetEnrollmentId },
      select: {
        id: true,
        institutionId: true,
        academicYearId: true,
        classSectionId: true,
        rollNumber: true,
        omrCode: true,
      },
    });

    if (!enrollment) {
      return reply.code(404).send({ error: "Selected student enrollment not found." });
    }

    if (!assertTenantScope(request.auth, enrollment.institutionId, reply)) {
      return;
    }

    if (
      enrollment.classSectionId !== scan.exam.classSectionId ||
      enrollment.academicYearId !== scan.exam.classSection.academicYearId
    ) {
      return reply.code(400).send({
        error: "Selected student does not belong to this exam's class section and academic year.",
      });
    }

    const oldSnapshot = {
      status: scan.status,
      matchedEnrollmentId: scan.matchedEnrollmentId,
      detectedOmrCode: scan.detectedOmrCode,
      answers: scan.answers.map((a) => ({
        questionNumber: a.questionNumber,
        detectedOption: a.detectedOption,
        state: a.state,
      })),
    };

    const overrideMap = new Map(
      parsedBody.data.answers.map((a) => [a.questionNumber, a.selectedOption]),
    );

    const updatedAnswers = scan.exam.questions.map((q) => {
      const existing = scan.answers.find((a) => a.questionNumber === q.questionNumber);
      if (overrideMap.has(q.questionNumber)) {
        const chosen = overrideMap.get(q.questionNumber) ?? null;
        return {
          questionNumber: q.questionNumber,
          detectedOption: chosen,
          state: chosen ? AnswerState.SINGLE_MARK : AnswerState.BLANK,
          confidenceScore: 1.0,
        };
      }
      return {
        questionNumber: q.questionNumber,
        detectedOption: existing?.detectedOption ?? null,
        state: existing?.state ?? AnswerState.BLANK,
        confidenceScore: existing?.confidenceScore ?? 0,
      };
    });

    const scores = computeScoreFromAnswers(scan.exam.questions, updatedAnswers);
    const now = new Date();

    try {
      const saved = await prisma.$transaction(async (tx) => {
        for (const ans of updatedAnswers) {
          await tx.omrScanAnswer.upsert({
            where: {
              scanId_questionNumber: {
                scanId: scan.id,
                questionNumber: ans.questionNumber,
              },
            },
            update: {
              detectedOption: ans.detectedOption,
              state: ans.state,
              confidenceScore: ans.confidenceScore,
            },
            create: {
              scanId: scan.id,
              questionNumber: ans.questionNumber,
              detectedOption: ans.detectedOption,
              state: ans.state,
              confidenceScore: ans.confidenceScore,
            },
          });
        }

        const updatedScan = await tx.omrScan.update({
          where: { id: scan.id },
          data: {
            matchedEnrollmentId: enrollment.id,
            detectedOmrCode: enrollment.omrCode,
            status: ScanStatus.APPROVED,
            reviewReason: null,
          },
          select: {
            id: true,
            status: true,
            matchedEnrollmentId: true,
            detectedOmrCode: true,
          },
        });

        const result = await tx.examinationResult.create({
          data: {
            examId: scan.exam.id,
            enrollmentId: enrollment.id,
            scanId: scan.id,
            totalMarks: scores.totalMarks,
            correctCount: scores.correctCount,
            incorrectCount: scores.incorrectCount,
            blankCount: scores.blankCount,
            approvedBy: request.auth!.userId,
            approvedAt: now,
          },
        });

        await tx.auditLog.create({
          data: {
            institutionId: request.auth!.institutionId,
            userId: request.auth!.userId,
            action: "OMR_MANUAL_REVIEW_APPROVED",
            entityType: "OmrScan",
            entityId: scan.id,
            reason: parsedBody.data.reason,
            details: {
              who: request.auth!.user.email,
              timestamp: now.toISOString(),
              old_value: oldSnapshot,
              new_value: {
                status: ScanStatus.APPROVED,
                matchedEnrollmentId: enrollment.id,
                rollNumber: enrollment.rollNumber,
                answers: updatedAnswers.map((a) => ({
                  questionNumber: a.questionNumber,
                  detectedOption: a.detectedOption,
                  state: a.state,
                })),
                score: scores,
              },
            },
          },
        });

        return { updatedScan, result };
      });

      return reply.code(200).send({
        scan: saved.updatedScan,
        result: saved.result,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return reply.code(409).send({
          error: `A finalized result already exists for roll "${enrollment.rollNumber}" in this exam.`,
        });
      }
      throw error;
    }
  });
}
