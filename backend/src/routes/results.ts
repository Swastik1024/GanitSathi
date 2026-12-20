import { AnswerState, ExamStatus, RecordStatus, UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { writeAuditLog } from "../lib/audit.js";
import { prisma } from "../lib/prisma.js";
import { buildClassResultPdf, buildStudentResultPdf } from "../lib/reportPdf.js";
import { assertTenantScope, requireAuth, requireRole } from "../middleware/auth.js";

const examIdParamsSchema = z.object({
  id: z.string().uuid("Invalid exam ID"),
});

const studentReportParamsSchema = z.object({
  id: z.string().uuid("Invalid exam ID"),
  enrollmentId: z.string().uuid("Invalid enrollment ID"),
});

function sanitizeFilename(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 48) || "report";
}

function buildScoreBuckets(percentages: number[]): Array<{ bucket: string; count: number }> {
  const buckets = [
    { bucket: "0–25%", count: 0 },
    { bucket: "26–50%", count: 0 },
    { bucket: "51–75%", count: 0 },
    { bucket: "76–100%", count: 0 },
  ];
  for (const pct of percentages) {
    if (pct <= 25) buckets[0]!.count += 1;
    else if (pct <= 50) buckets[1]!.count += 1;
    else if (pct <= 75) buckets[2]!.count += 1;
    else buckets[3]!.count += 1;
  }
  return buckets;
}

export async function resultRoutes(app: FastifyInstance): Promise<void> {
  const staffGuard = [requireAuth, requireRole(UserRole.FACULTY, UserRole.INSTITUTION_ADMIN)];

  // POST /exams/:id/results/publish — Publishes finalized exam results inside a DB transaction
  app.post("/exams/:id/results/publish", { preHandler: staffGuard }, async (request, reply) => {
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

    if (exam.status === ExamStatus.PUBLISHED) {
      return reply.code(409).send({ error: "Exam results are already published" });
    }

    if (exam.status !== ExamStatus.FINALIZED || !exam.answerKeyLocked) {
      return reply.code(409).send({
        error: "Exam must be finalized (answer key locked) before publishing results",
      });
    }

    const resultCount = await prisma.examinationResult.count({
      where: { examId: exam.id },
    });

    if (resultCount === 0) {
      return reply.code(400).send({
        error: "Cannot publish results: no student results have been evaluated yet",
      });
    }

    const published = await prisma.$transaction(async (tx) => {
      const updated = await tx.examination.update({
        where: { id: exam.id },
        data: { status: ExamStatus.PUBLISHED },
        select: {
          id: true,
          examCode: true,
          name: true,
          status: true,
          totalQuestions: true,
          totalMarks: true,
        },
      });

      await tx.auditLog.create({
        data: {
          institutionId: request.auth!.institutionId,
          userId: request.auth!.userId,
          action: "EXAM_RESULTS_PUBLISHED",
          entityType: "Examination",
          entityId: exam.id,
          details: {
            examCode: exam.examCode,
            evaluatedResults: resultCount,
            publishedAt: new Date().toISOString(),
          },
        },
      });

      return updated;
    });

    return reply.code(200).send({
      exam: published,
      evaluatedCount: resultCount,
    });
  });

  // GET /exams/:id/analytics — Class stats, score distribution, question-wise accuracy, student rows
  app.get("/exams/:id/analytics", { preHandler: staffGuard }, async (request, reply) => {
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
          select: { id: true, standardNumber: true, division: true, academicYearId: true },
        },
        questions: {
          orderBy: { questionNumber: "asc" },
          select: { questionNumber: true, correctOption: true, marks: true },
        },
        results: {
          include: {
            enrollment: {
              include: {
                student: { select: { id: true, studentName: true } },
              },
            },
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

    const [totalEnrolled, manualReviewsCompleted, scanAnswers] = await Promise.all([
      prisma.studentEnrollment.count({
        where: {
          institutionId: request.auth.institutionId,
          academicYearId: exam.classSection.academicYearId,
          classSectionId: exam.classSectionId,
          status: RecordStatus.ACTIVE,
        },
      }),
      prisma.auditLog.count({
        where: {
          institutionId: request.auth.institutionId,
          action: "OMR_MANUAL_REVIEW_APPROVED",
        },
      }),
      exam.results.length > 0
        ? prisma.omrScanAnswer.findMany({
            where: {
              scanId: { in: exam.results.map((r) => r.scanId) },
            },
            select: {
              scanId: true,
              questionNumber: true,
              detectedOption: true,
              state: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const maxMarks = exam.totalMarks > 0 ? exam.totalMarks : 1;
    const sortedResults = [...exam.results]
      .map((r) => ({
        resultId: r.id,
        enrollmentId: r.enrollmentId,
        rollNumber: r.enrollment.rollNumber,
        studentName: r.enrollment.student.studentName,
        totalMarks: r.totalMarks,
        percentage: Math.round((r.totalMarks / maxMarks) * 1000) / 10,
        correctCount: r.correctCount,
        incorrectCount: r.incorrectCount,
        blankCount: r.blankCount,
        approvedAt: r.approvedAt,
      }))
      .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));

    const scores = sortedResults.map((r) => r.totalMarks);
    const percentages = sortedResults.map((r) => r.percentage);
    const evaluatedCount = sortedResults.length;
    const classAverage =
      evaluatedCount > 0
        ? Math.round((scores.reduce((sum, s) => sum + s, 0) / evaluatedCount) * 100) / 100
        : 0;
    const averagePercentage =
      evaluatedCount > 0
        ? Math.round((percentages.reduce((sum, p) => sum + p, 0) / evaluatedCount) * 10) / 10
        : 0;
    const highestScore = evaluatedCount > 0 ? Math.max(...scores) : 0;
    const lowestScore = evaluatedCount > 0 ? Math.min(...scores) : 0;

    // Question-wise accuracy counts
    const answerByScanAndQ = new Map<string, { detectedOption: string | null; state: AnswerState }>();
    for (const a of scanAnswers) {
      answerByScanAndQ.set(`${a.scanId}:${a.questionNumber}`, {
        detectedOption: a.detectedOption,
        state: a.state,
      });
    }

    const questionStats = exam.questions.map((q) => {
      let correctCount = 0;
      let incorrectCount = 0;
      let blankCount = 0;

      for (const r of exam.results) {
        const ans = answerByScanAndQ.get(`${r.scanId}:${q.questionNumber}`);
        if (!ans || ans.state === AnswerState.BLANK || !ans.detectedOption) {
          blankCount += 1;
        } else if (ans.detectedOption.toUpperCase() === q.correctOption.toUpperCase()) {
          correctCount += 1;
        } else {
          incorrectCount += 1;
        }
      }

      const denom = evaluatedCount > 0 ? evaluatedCount : 1;
      return {
        questionNumber: q.questionNumber,
        label: `Q${q.questionNumber}`,
        correctCount,
        incorrectCount,
        blankCount,
        accuracyPercent: evaluatedCount > 0 ? Math.round((correctCount / denom) * 1000) / 10 : 0,
      };
    });

    return reply.code(200).send({
      exam: {
        id: exam.id,
        examCode: exam.examCode,
        name: exam.name,
        status: exam.status,
        totalQuestions: exam.totalQuestions,
        totalMarks: exam.totalMarks,
        classSection: {
          id: exam.classSection.id,
          standardNumber: exam.classSection.standardNumber,
          division: exam.classSection.division,
        },
      },
      summary: {
        classAverage,
        averagePercentage,
        highestScore,
        lowestScore,
        evaluatedCount,
        participationCount: evaluatedCount,
        totalEnrolled,
        manualReviewsCompleted,
      },
      scoreDistribution: buildScoreBuckets(percentages),
      questionStats,
      results: sortedResults,
    });
  });

  // GET /exams/:id/reports/class.pdf — Streams clean Class Result PDF & logs export
  app.get("/exams/:id/reports/class.pdf", { preHandler: staffGuard }, async (request, reply) => {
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
        institution: { select: { institutionName: true, institutionCode: true } },
        classSection: { select: { standardNumber: true, division: true } },
        results: {
          include: {
            enrollment: {
              include: { student: { select: { studentName: true } } },
            },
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

    const maxMarks = exam.totalMarks > 0 ? exam.totalMarks : 1;
    const rows = exam.results
      .map((r) => ({
        rollNumber: r.enrollment.rollNumber,
        studentName: r.enrollment.student.studentName,
        totalMarks: r.totalMarks,
        percentage: (r.totalMarks / maxMarks) * 100,
        correctCount: r.correctCount,
        incorrectCount: r.incorrectCount,
        blankCount: r.blankCount,
      }))
      .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));

    const scores = rows.map((r) => r.totalMarks);
    const evaluatedCount = rows.length;
    const classAverage = evaluatedCount > 0 ? scores.reduce((s, v) => s + v, 0) / evaluatedCount : 0;
    const highestScore = evaluatedCount > 0 ? Math.max(...scores) : 0;
    const lowestScore = evaluatedCount > 0 ? Math.min(...scores) : 0;
    const generatedAt = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";

    const pdf = await buildClassResultPdf({
      institutionName: exam.institution.institutionName,
      institutionCode: exam.institution.institutionCode,
      examId: exam.id,
      examName: exam.name,
      examCode: exam.examCode,
      examDate: exam.createdAt.toISOString().slice(0, 10),
      standardNumber: exam.classSection.standardNumber,
      division: exam.classSection.division,
      maxMarks: exam.totalMarks,
      generatedAt,
      summary: { evaluatedCount, classAverage, highestScore, lowestScore },
      rows,
    });

    await writeAuditLog({
      institutionId: request.auth.institutionId,
      userId: request.auth.userId,
      action: "CLASS_REPORT_EXPORTED",
      entityType: "Examination",
      entityId: exam.id,
      details: { examCode: exam.examCode, rowCount: evaluatedCount },
    });

    const safeCode = sanitizeFilename(exam.examCode);
    reply
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", `attachment; filename="class-result-${safeCode}.pdf"`)
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff");

    return reply.code(200).send(pdf);
  });

  // GET /exams/:id/reports/student/:enrollmentId.pdf — Streams Individual Student Result PDF & logs export
  app.get(
    "/exams/:id/reports/student/:enrollmentId.pdf",
    { preHandler: staffGuard },
    async (request, reply) => {
      if (!request.auth) {
        return reply.code(401).send({ error: "Authentication required" });
      }

      const parsedParams = studentReportParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.code(400).send({ error: "Invalid exam or enrollment ID" });
      }

      const exam = await prisma.examination.findUnique({
        where: { id: parsedParams.data.id },
        include: {
          institution: { select: { institutionName: true, institutionCode: true } },
          classSection: { select: { standardNumber: true, division: true } },
          questions: {
            orderBy: { questionNumber: "asc" },
            select: { questionNumber: true, correctOption: true, marks: true },
          },
        },
      });

      if (!exam) {
        return reply.code(404).send({ error: "Exam not found" });
      }

      if (!assertTenantScope(request.auth, exam.institutionId, reply)) {
        return;
      }

      const result = await prisma.examinationResult.findUnique({
        where: {
          examId_enrollmentId: {
            examId: exam.id,
            enrollmentId: parsedParams.data.enrollmentId,
          },
        },
        include: {
          enrollment: {
            include: {
              student: {
                select: { studentName: true, internalStudentCode: true },
              },
            },
          },
        },
      });

      if (!result) {
        return reply.code(404).send({ error: "Finalized result not found for this student" });
      }

      if (!assertTenantScope(request.auth, result.enrollment.institutionId, reply)) {
        return;
      }

      const scanAnswers = await prisma.omrScanAnswer.findMany({
        where: { scanId: result.scanId },
        select: { questionNumber: true, detectedOption: true, state: true },
      });
      const answerMap = new Map(scanAnswers.map((a) => [a.questionNumber, a]));

      const questionResponses = exam.questions.map((q) => {
        const ans = answerMap.get(q.questionNumber);
        const isBlank = !ans || ans.state === AnswerState.BLANK || !ans.detectedOption;
        const isCorrect =
          !isBlank && ans!.detectedOption!.toUpperCase() === q.correctOption.toUpperCase();
        return {
          questionNumber: q.questionNumber,
          topic: `Mathematics — Std ${exam.classSection.standardNumber}`,
          selectedOption: isBlank ? null : ans!.detectedOption!.toUpperCase(),
          correctOption: q.correctOption.toUpperCase(),
          status: isBlank ? ("BLANK" as const) : isCorrect ? ("CORRECT" as const) : ("INCORRECT" as const),
          marksAwarded: isCorrect ? q.marks : 0,
          maxMarks: q.marks,
        };
      });

      const maxMarks = exam.totalMarks > 0 ? exam.totalMarks : 1;
      const generatedAt = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";

      const pdf = await buildStudentResultPdf({
        institutionName: exam.institution.institutionName,
        institutionCode: exam.institution.institutionCode,
        examId: exam.id,
        examName: exam.name,
        examCode: exam.examCode,
        examDate: exam.createdAt.toISOString().slice(0, 10),
        standardNumber: exam.classSection.standardNumber,
        division: exam.classSection.division,
        maxMarks: exam.totalMarks,
        generatedAt,
        student: {
          studentName: result.enrollment.student.studentName,
          rollNumber: result.enrollment.rollNumber,
          omrCode: result.enrollment.omrCode,
          internalStudentCode: result.enrollment.student.internalStudentCode,
        },
        result: {
          totalMarks: result.totalMarks,
          percentage: (result.totalMarks / maxMarks) * 100,
          correctCount: result.correctCount,
          incorrectCount: result.incorrectCount,
          blankCount: result.blankCount,
        },
        questionResponses,
      });

      await writeAuditLog({
        institutionId: request.auth.institutionId,
        userId: request.auth.userId,
        action: "STUDENT_REPORT_EXPORTED",
        entityType: "Examination",
        entityId: exam.id,
        details: {
          examCode: exam.examCode,
          enrollmentId: result.enrollmentId,
          rollNumber: result.enrollment.rollNumber,
        },
      });

      const safeCode = sanitizeFilename(exam.examCode);
      const safeRoll = sanitizeFilename(result.enrollment.rollNumber);
      reply
        .header("Content-Type", "application/pdf")
        .header("Content-Disposition", `attachment; filename="student-result-${safeCode}-roll-${safeRoll}.pdf"`)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff");

      return reply.code(200).send(pdf);
    },
  );
}
