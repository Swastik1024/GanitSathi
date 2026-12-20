import { AnswerState, RecordStatus, ScanStatus } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "./prisma.js";
import { detectScanMagicBytes, mimeTypeForKind, readPrivateFile, savePrivateOverlayFile } from "./storage.js";

export interface OmrServiceAnswer {
  question_number: number;
  detected_option: string | null;
  state: "SINGLE_MARK" | "BLANK" | "MULTIPLE_MARK" | "AMBIGUOUS";
  confidence_score: number;
}

export interface OmrServiceResponse {
  status: "READY_FOR_SCORING" | "MANUAL_REVIEW" | "RESCAN_REQUIRED";
  template_version: string;
  review_reasons: string[];
  qr: {
    found: boolean;
    valid: boolean;
    template_version: string | null;
    exam_id: string | null;
    sheet_serial: string | null;
    error: string | null;
  };
  roll_number: {
    code: string | null;
    needs_review: boolean;
  };
  answers: OmrServiceAnswer[];
  overlay_png_base64: string | null;
}

function mapAnswerState(state: OmrServiceAnswer["state"]): AnswerState {
  switch (state) {
    case "SINGLE_MARK":
      return AnswerState.SINGLE_MARK;
    case "BLANK":
      return AnswerState.BLANK;
    case "MULTIPLE_MARK":
      return AnswerState.MULTIPLE_MARK;
    default:
      return AnswerState.AMBIGUOUS;
  }
}

export async function callOmrService(params: {
  fileBuffer: Buffer;
  filename: string;
  mimeType: string;
  totalQuestions: number;
  expectedExamId: string;
}): Promise<OmrServiceResponse> {
  const form = new FormData();
  const blobBytes = new Uint8Array(params.fileBuffer);
  form.append("file", new Blob([blobBytes], { type: params.mimeType }), params.filename);
  form.append("total_questions", String(params.totalQuestions));
  form.append("expected_exam_id", params.expectedExamId);

  const response = await fetch(`${env.OMR_SERVICE_URL.replace(/\/$/, "")}/process-scan`, {
    method: "POST",
    body: form,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`OMR service failed (${response.status}): ${errText.slice(0, 300)}`);
  }

  return (await response.json()) as OmrServiceResponse;
}

export function computeScoreFromAnswers(
  questions: Array<{ questionNumber: number; correctOption: string; marks: number }>,
  answers: Array<{ questionNumber: number; detectedOption: string | null; state: AnswerState }>,
): { totalMarks: number; correctCount: number; incorrectCount: number; blankCount: number } {
  const answerMap = new Map(answers.map((a) => [a.questionNumber, a]));
  let totalMarks = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let blankCount = 0;

  for (const q of questions) {
    const ans = answerMap.get(q.questionNumber);
    if (!ans || ans.state === AnswerState.BLANK || !ans.detectedOption) {
      blankCount += 1;
      continue;
    }
    if (ans.detectedOption.toUpperCase() === q.correctOption.toUpperCase()) {
      correctCount += 1;
      totalMarks += q.marks;
    } else {
      // Default: no negative marking
      incorrectCount += 1;
    }
  }

  return { totalMarks, correctCount, incorrectCount, blankCount };
}

/**
 * Processes a queued OMR scan asynchronously:
 * QUEUED -> PROCESSING -> RESCAN_REQUIRED | MANUAL_REVIEW | APPROVED
 * Enforces zero silent auto-assignment: any doubt, invalid QR, duplicate, or unmatched roll
 * routes strictly to MANUAL_REVIEW.
 */
export async function processOmrScanJob(scanId: string): Promise<void> {
  const scan = await prisma.omrScan.findUnique({
    where: { id: scanId },
    include: {
      exam: {
        include: {
          classSection: { select: { id: true, academicYearId: true, institutionId: true } },
          questions: { orderBy: { questionNumber: "asc" } },
        },
      },
    },
  });

  if (!scan) return;

  await prisma.omrScan.update({
    where: { id: scan.id },
    data: { status: ScanStatus.PROCESSING },
  });

  try {
    const fileBuffer = readPrivateFile(scan.fileUri);
    if (!fileBuffer) {
      await prisma.omrScan.update({
        where: { id: scan.id },
        data: {
          status: ScanStatus.RESCAN_REQUIRED,
          reviewReason: "Stored scan file could not be read. Please upload again.",
        },
      });
      return;
    }

    const kind = detectScanMagicBytes(fileBuffer);
    if (!kind) {
      await prisma.omrScan.update({
        where: { id: scan.id },
        data: {
          status: ScanStatus.RESCAN_REQUIRED,
          reviewReason: "Invalid file magic bytes.",
        },
      });
      return;
    }

    const omrResult = await callOmrService({
      fileBuffer,
      filename: `${scan.id}.${kind === "jpeg" ? "jpg" : kind}`,
      mimeType: mimeTypeForKind(kind),
      totalQuestions: scan.exam.totalQuestions,
      expectedExamId: scan.exam.id,
    });

    let overlayUri: string | null = null;
    if (omrResult.overlay_png_base64) {
      const overlayBuf = Buffer.from(omrResult.overlay_png_base64, "base64");
      overlayUri = savePrivateOverlayFile(scan.id, overlayBuf);
    }

    if (omrResult.status === "RESCAN_REQUIRED") {
      await prisma.omrScan.update({
        where: { id: scan.id },
        data: {
          status: ScanStatus.RESCAN_REQUIRED,
          overlayUri,
          reviewReason: omrResult.review_reasons.join(" "),
        },
      });
      return;
    }

    const reasons = [...omrResult.review_reasons];
    const detectedRoll = omrResult.roll_number.code;
    let matchedEnrollmentId: string | null = null;

    // Duplicate sheet-serial protection within the same exam
    if (omrResult.qr.sheet_serial) {
      const dupSheet = await prisma.omrScan.findFirst({
        where: {
          examId: scan.exam.id,
          sheetSerial: omrResult.qr.sheet_serial,
          id: { not: scan.id },
          status: { in: [ScanStatus.MANUAL_REVIEW, ScanStatus.APPROVED, ScanStatus.PROCESSING] },
        },
        select: { id: true },
      });
      if (dupSheet) {
        reasons.push(`Duplicate sheet serial detected (${omrResult.qr.sheet_serial}).`);
      }
    }

    // Strict VARCHAR roll-code matching scoped to exam's institution, academic year, and class section
    if (!omrResult.roll_number.needs_review && detectedRoll && !detectedRoll.includes("?")) {
      const enrollment = await prisma.studentEnrollment.findFirst({
        where: {
          institutionId: scan.exam.institutionId,
          academicYearId: scan.exam.classSection.academicYearId,
          classSectionId: scan.exam.classSectionId,
          omrCode: detectedRoll,
          status: RecordStatus.ACTIVE,
        },
        select: { id: true },
      });

      if (!enrollment) {
        reasons.push(`No active student found with roll/OMR code "${detectedRoll}" in this class.`);
      } else {
        matchedEnrollmentId = enrollment.id;
        // Prevent duplicate finalized results unless authorized retake
        const existingResult = await prisma.examinationResult.findUnique({
          where: {
            examId_enrollmentId: {
              examId: scan.exam.id,
              enrollmentId: enrollment.id,
            },
          },
          select: { id: true },
        });
        if (existingResult) {
          reasons.push(`A finalized result already exists for roll "${detectedRoll}" in this exam.`);
        }
      }
    }

    const answerRows = omrResult.answers.map((a) => ({
      scanId: scan.id,
      questionNumber: a.question_number,
      detectedOption: a.detected_option,
      state: mapAnswerState(a.state),
      confidenceScore: a.confidence_score,
    }));

    const canAutoApprove =
      omrResult.status === "READY_FOR_SCORING" &&
      omrResult.qr.valid &&
      matchedEnrollmentId !== null &&
      reasons.length === 0;

    await prisma.$transaction(async (tx) => {
      await tx.omrScanAnswer.deleteMany({ where: { scanId: scan.id } });
      if (answerRows.length > 0) {
        await tx.omrScanAnswer.createMany({ data: answerRows });
      }

      await tx.omrScan.update({
        where: { id: scan.id },
        data: {
          sheetSerial: omrResult.qr.sheet_serial ?? scan.sheetSerial,
          overlayUri,
          detectedOmrCode: detectedRoll,
          matchedEnrollmentId,
          status: canAutoApprove ? ScanStatus.APPROVED : ScanStatus.MANUAL_REVIEW,
          reviewReason: reasons.length > 0 ? reasons.join(" ") : null,
        },
      });

      if (canAutoApprove && matchedEnrollmentId) {
        const scores = computeScoreFromAnswers(scan.exam.questions, answerRows);
        await tx.examinationResult.create({
          data: {
            examId: scan.exam.id,
            enrollmentId: matchedEnrollmentId,
            scanId: scan.id,
            totalMarks: scores.totalMarks,
            correctCount: scores.correctCount,
            incorrectCount: scores.incorrectCount,
            blankCount: scores.blankCount,
            approvedAt: new Date(),
          },
        });
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OMR processing failed";
    await prisma.omrScan.update({
      where: { id: scan.id },
      data: {
        status: ScanStatus.MANUAL_REVIEW,
        reviewReason: `Automated OMR processing error — routed to manual review: ${message}`,
      },
    });
  }
}
