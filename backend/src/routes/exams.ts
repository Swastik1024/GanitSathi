import crypto from "node:crypto";
import { ExamStatus, UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { writeAuditLog } from "../lib/audit.js";
import { OMR_TEMPLATE_VERSION } from "../lib/omrTemplate.js";
import { buildOmrSheetPdf, buildQuestionPaperPdf } from "../lib/pdfGenerator.js";
import { prisma } from "../lib/prisma.js";
import { signQrPayload } from "../lib/qrSigner.js";
import { assertTenantScope, requireAuth, requireRole } from "../middleware/auth.js";

const examIdParamsSchema = z.object({
  id: z.string().uuid("Invalid exam ID"),
});

const questionInputSchema = z.object({
  questionNumber: z.number().int().min(1).max(60).optional(),
  questionText: z.string().trim().min(1, "Question text is required").max(1000),
  optionA: z.string().trim().min(1, "Option A is required").max(300),
  optionB: z.string().trim().min(1, "Option B is required").max(300),
  optionC: z.string().trim().min(1, "Option C is required").max(300),
  optionD: z.string().trim().min(1, "Option D is required").max(300),
  correctOption: z.enum(["A", "B", "C", "D"]),
  marks: z.number().positive().max(100).default(1),
});

export const createExamSchema = z.object({
  classSectionId: z.string().uuid("Valid classSectionId UUID is required"),
  examCode: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, "Exam code may only contain letters, numbers, hyphens, and underscores"),
  name: z.string().trim().min(2, "Exam title is required").max(150),
  questions: z.array(questionInputSchema).min(1, "At least 1 MCQ question is required").max(60),
});

export const generateOmrSheetsSchema = z.object({
  count: z.number().int().min(1).max(200),
});

const omrPdfQuerySchema = z.object({
  sheetSerial: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,40}$/)
    .optional(),
});

function sanitizeFilenameSegment(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 48) || "exam";
}

export async function examRoutes(app: FastifyInstance): Promise<void> {
  const facultyGuard = [requireAuth, requireRole(UserRole.FACULTY)];

  // GET /exams — List exams strictly scoped to caller's verified institutionId
  app.get("/exams", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const exams = await prisma.examination.findMany({
      where: {
        institutionId: request.auth.institutionId,
      },
      include: {
        classSection: {
          select: {
            id: true,
            standardNumber: true,
            division: true,
          },
        },
        _count: {
          select: {
            questions: true,
            omrSheetInstances: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return reply.code(200).send({
      exams: exams.map((exam) => ({
        id: exam.id,
        examCode: exam.examCode,
        name: exam.name,
        totalQuestions: exam.totalQuestions,
        totalMarks: exam.totalMarks,
        status: exam.status,
        answerKeyLocked: exam.answerKeyLocked,
        finalizedAt: exam.finalizedAt,
        createdAt: exam.createdAt,
        classSection: exam.classSection,
        questionCount: exam._count.questions,
        generatedSheetCount: exam._count.omrSheetInstances,
      })),
    });
  });

  // GET /exams/:id — Single exam details for Faculty within same institution
  app.get("/exams/:id", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = examIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid exam ID" });
    }

    const exam = await prisma.examination.findUnique({
      where: { id: parsedParams.data.id },
      include: {
        classSection: {
          select: { id: true, standardNumber: true, division: true },
        },
        questions: {
          orderBy: { questionNumber: "asc" },
          select: {
            id: true,
            questionNumber: true,
            questionText: true,
            optionA: true,
            optionB: true,
            optionC: true,
            optionD: true,
            correctOption: true,
            marks: true,
          },
        },
        omrSheetInstances: {
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            templateVersion: true,
            sheetSerial: true,
            createdAt: true,
          },
        },
      },
    });

    if (!exam) {
      return reply.code(404).send({ error: "Exam not found" });
    }

    if (!assertTenantScope(request.auth, exam.institutionId, reply)) {
      return;
    }

    return reply.code(200).send({ exam });
  });

  // POST /exams — Create a DRAFT exam linked to a tenant-verified classSection with A–D MCQs
  app.post("/exams", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsed = createExamSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid request payload",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { institutionId, userId } = request.auth;
    const { classSectionId, examCode, name, questions } = parsed.data;

    const section = await prisma.classSection.findUnique({
      where: { id: classSectionId },
      select: { id: true, institutionId: true, standardNumber: true, division: true },
    });

    if (!section) {
      return reply.code(404).send({ error: "Class section not found" });
    }

    if (!assertTenantScope(request.auth, section.institutionId, reply)) {
      return;
    }

    const normalizedQuestions = questions.map((q, index) => ({
      questionNumber: index + 1,
      questionText: q.questionText,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      correctOption: q.correctOption,
      marks: q.marks,
    }));

    const totalMarks = normalizedQuestions.reduce((sum, q) => sum + q.marks, 0);

    const created = await prisma.$transaction(async (tx) => {
      const exam = await tx.examination.create({
        data: {
          institutionId,
          classSectionId: section.id,
          examCode: examCode.toUpperCase(),
          name,
          totalQuestions: normalizedQuestions.length,
          totalMarks,
          status: ExamStatus.DRAFT,
          answerKeyLocked: false,
          createdBy: userId,
          questions: {
            create: normalizedQuestions,
          },
        },
        include: {
          classSection: {
            select: { id: true, standardNumber: true, division: true },
          },
          questions: {
            orderBy: { questionNumber: "asc" },
          },
        },
      });
      return exam;
    });

    await writeAuditLog({
      institutionId,
      userId,
      action: "EXAM_CREATED",
      entityType: "Examination",
      entityId: created.id,
      details: {
        examCode: created.examCode,
        totalQuestions: created.totalQuestions,
        totalMarks: created.totalMarks,
      },
    });

    return reply.code(201).send({ exam: created });
  });

  // POST /exams/:id/finalize — Locks exam status to FINALIZED & makes answer keys immutable
  app.post("/exams/:id/finalize", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = examIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid exam ID" });
    }

    const exam = await prisma.examination.findUnique({
      where: { id: parsedParams.data.id },
      include: {
        _count: { select: { questions: true } },
      },
    });

    if (!exam) {
      return reply.code(404).send({ error: "Exam not found" });
    }

    if (!assertTenantScope(request.auth, exam.institutionId, reply)) {
      return;
    }

    if (exam.status !== ExamStatus.DRAFT || exam.answerKeyLocked) {
      return reply.code(409).send({
        error: "Exam is already finalized and its answer key is permanently locked",
      });
    }

    if (exam._count.questions === 0) {
      return reply.code(400).send({ error: "Cannot finalize an exam with zero questions" });
    }

    const finalized = await prisma.$transaction(async (tx) => {
      const updated = await tx.examination.update({
        where: { id: exam.id },
        data: {
          status: ExamStatus.FINALIZED,
          answerKeyLocked: true,
          finalizedBy: request.auth!.userId,
          finalizedAt: new Date(),
        },
        select: {
          id: true,
          examCode: true,
          name: true,
          status: true,
          answerKeyLocked: true,
          finalizedAt: true,
          totalQuestions: true,
          totalMarks: true,
        },
      });

      await tx.auditLog.create({
        data: {
          institutionId: request.auth!.institutionId,
          userId: request.auth!.userId,
          action: "EXAM_FINALIZED",
          entityType: "Examination",
          entityId: exam.id,
          details: {
            examCode: exam.examCode,
            questionCount: exam._count.questions,
            answerKeyLocked: true,
          },
        },
      });

      return updated;
    });

    return reply.code(200).send({ exam: finalized });
  });

  // POST /exams/:id/omr-sheets/generate — Generates print batch with unique sheetSerials + HMAC QR (no PII)
  app.post("/exams/:id/omr-sheets/generate", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = examIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid exam ID" });
    }

    const parsedBody = generateOmrSheetsSchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.code(400).send({
        error: "Invalid request payload",
        details: parsedBody.error.flatten().fieldErrors,
      });
    }

    const exam = await prisma.examination.findUnique({
      where: { id: parsedParams.data.id },
      select: {
        id: true,
        institutionId: true,
        examCode: true,
        status: true,
        answerKeyLocked: true,
      },
    });

    if (!exam) {
      return reply.code(404).send({ error: "Exam not found" });
    }

    if (!assertTenantScope(request.auth, exam.institutionId, reply)) {
      return;
    }

    if (exam.status !== ExamStatus.FINALIZED || !exam.answerKeyLocked) {
      return reply.code(409).send({
        error: "Exam must be finalized (answer key locked) before generating OMR print batches",
      });
    }

    const existingCount = await prisma.omrSheetInstance.count({
      where: { examId: exam.id },
    });

    const batchTag = crypto.randomBytes(2).toString("hex").toUpperCase();
    const instancesToCreate = Array.from({ length: parsedBody.data.count }, (_, idx) => {
      const seq = String(existingCount + idx + 1).padStart(4, "0");
      const sheetSerial = `${sanitizeFilenameSegment(exam.examCode)}-${batchTag}-${seq}`;
      const signed = signQrPayload({
        examId: exam.id,
        templateVersion: OMR_TEMPLATE_VERSION,
        sheetSerial,
      });
      return {
        institutionId: request.auth!.institutionId,
        examId: exam.id,
        templateVersion: OMR_TEMPLATE_VERSION,
        sheetSerial,
        qrPayload: {
          exam_id: signed.payload.exam_id,
          template_version: signed.payload.template_version,
          sheet_serial: signed.payload.sheet_serial,
        },
        qrSignature: signed.signature,
        createdBy: request.auth!.userId,
      };
    });

    await prisma.omrSheetInstance.createMany({
      data: instancesToCreate,
    });

    await writeAuditLog({
      institutionId: request.auth.institutionId,
      userId: request.auth.userId,
      action: "OMR_SHEETS_GENERATED",
      entityType: "Examination",
      entityId: exam.id,
      details: {
        templateVersion: OMR_TEMPLATE_VERSION,
        count: instancesToCreate.length,
        firstSerial: instancesToCreate[0]?.sheetSerial,
        lastSerial: instancesToCreate[instancesToCreate.length - 1]?.sheetSerial,
      },
    });

    return reply.code(201).send({
      templateVersion: OMR_TEMPLATE_VERSION,
      generatedCount: instancesToCreate.length,
      sheets: instancesToCreate.map((row) => ({
        sheetSerial: row.sheetSerial,
        templateVersion: row.templateVersion,
        qrPayload: row.qrPayload,
      })),
    });
  });

  // GET /exams/:id/omr-sheet.pdf — Streams printable A4 portrait blank OMR PDF (v1.0)
  app.get("/exams/:id/omr-sheet.pdf", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = examIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid exam ID" });
    }

    const parsedQuery = omrPdfQuerySchema.safeParse(request.query ?? {});
    if (!parsedQuery.success) {
      return reply.code(400).send({ error: "Invalid sheetSerial query parameter" });
    }

    const exam = await prisma.examination.findUnique({
      where: { id: parsedParams.data.id },
      select: {
        id: true,
        institutionId: true,
        examCode: true,
        name: true,
        totalQuestions: true,
        institution: {
          select: {
            institutionName: true,
            institutionCode: true,
          },
        },
        classSection: {
          select: {
            standardNumber: true,
            division: true,
          },
        },
      },
    });

    if (!exam) {
      return reply.code(404).send({ error: "Exam not found" });
    }

    if (!assertTenantScope(request.auth, exam.institutionId, reply)) {
      return;
    }

    let sheetSerial = parsedQuery.data.sheetSerial;
    if (sheetSerial) {
      const existing = await prisma.omrSheetInstance.findUnique({
        where: { examId_sheetSerial: { examId: exam.id, sheetSerial } },
        select: { institutionId: true, sheetSerial: true },
      });
      if (!existing) {
        return reply.code(404).send({ error: "OMR sheet serial not found for this exam" });
      }
      if (!assertTenantScope(request.auth, existing.institutionId, reply)) {
        return;
      }
    } else {
      const latest = await prisma.omrSheetInstance.findFirst({
        where: { examId: exam.id, institutionId: request.auth.institutionId },
        orderBy: { createdAt: "desc" },
        select: { sheetSerial: true },
      });
      sheetSerial = latest?.sheetSerial ?? `${sanitizeFilenameSegment(exam.examCode)}-PREVIEW-0001`;
    }

    const signed = signQrPayload({
      examId: exam.id,
      templateVersion: OMR_TEMPLATE_VERSION,
      sheetSerial,
    });

    const pdfBuffer = await buildOmrSheetPdf({
      institutionName: exam.institution.institutionName,
      institutionCode: exam.institution.institutionCode,
      examTitle: exam.name,
      examCode: exam.examCode,
      standardNumber: exam.classSection.standardNumber,
      division: exam.classSection.division,
      totalQuestions: exam.totalQuestions,
      sheetSerial,
      signedQrString: signed.encoded,
    });

    const safeCode = sanitizeFilenameSegment(exam.examCode);
    reply
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", `attachment; filename="omr-sheet-${safeCode}-${OMR_TEMPLATE_VERSION}.pdf"`)
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff");

    return reply.code(200).send(pdfBuffer);
  });

  // GET /exams/:id/question-paper.pdf — Streams printable A4 Question Paper PDF WITHOUT answer keys
  app.get("/exams/:id/question-paper.pdf", { preHandler: facultyGuard }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = examIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.code(400).send({ error: "Invalid exam ID" });
    }

    // Security: NEVER select correctOption when building the Question Paper PDF
    const exam = await prisma.examination.findUnique({
      where: { id: parsedParams.data.id },
      select: {
        id: true,
        institutionId: true,
        examCode: true,
        name: true,
        totalMarks: true,
        institution: {
          select: { institutionName: true },
        },
        classSection: {
          select: { standardNumber: true, division: true },
        },
        questions: {
          orderBy: { questionNumber: "asc" },
          select: {
            questionNumber: true,
            questionText: true,
            optionA: true,
            optionB: true,
            optionC: true,
            optionD: true,
            marks: true,
          },
        },
      },
    });

    if (!exam) {
      return reply.code(404).send({ error: "Exam not found" });
    }

    if (!assertTenantScope(request.auth, exam.institutionId, reply)) {
      return;
    }

    const pdfBuffer = await buildQuestionPaperPdf({
      institutionName: exam.institution.institutionName,
      examTitle: exam.name,
      examCode: exam.examCode,
      standardNumber: exam.classSection.standardNumber,
      division: exam.classSection.division,
      totalMarks: exam.totalMarks,
      questions: exam.questions,
    });

    const safeCode = sanitizeFilenameSegment(exam.examCode);
    reply
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", `attachment; filename="question-paper-${safeCode}.pdf"`)
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff");

    return reply.code(200).send(pdfBuffer);
  });
}
