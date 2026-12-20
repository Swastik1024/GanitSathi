export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "http://localhost:4000";

export type UserRole = "SUPER_ADMIN" | "INSTITUTION_ADMIN" | "FACULTY";

export interface AuthSessionResponse {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
  };
  institution: {
    id: string;
    institutionName: string;
    institutionCode: string;
  };
  role: UserRole;
}

export interface DashboardStatsResponse {
  totalStudents: number;
  totalFaculty: number;
  activeClasses: number;
  examsHeld: number;
}

export interface ClassSectionItem {
  id: string;
  standardNumber: number;
  division: string;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  academicYear: {
    id: string;
    label: string;
    isActive: boolean;
  };
  studentCount: number;
}

export interface ClassStudentItem {
  enrollmentId: string;
  studentId: string;
  studentName: string;
  internalStudentCode: string | null;
  rollNumber: string; // VARCHAR string preserving leading zeroes
  omrCode: string; // VARCHAR string preserving leading zeroes
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
}

export interface ExamQuestionInput {
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: "A" | "B" | "C" | "D";
  marks: number;
}

export interface ExamSummary {
  id: string;
  examCode: string;
  name: string;
  totalQuestions: number;
  totalMarks: number;
  status: "DRAFT" | "FINALIZED" | "PUBLISHED" | "ARCHIVED";
  answerKeyLocked: boolean;
  finalizedAt: string | null;
  createdAt: string;
  classSection: {
    id: string;
    standardNumber: number;
    division: string;
  };
  questionCount?: number;
  generatedSheetCount?: number;
}

export interface OmrScanListItem {
  id: string;
  sheetSerial: string | null;
  detectedOmrCode: string | null;
  matchedEnrollmentId: string | null;
  reviewReason: string | null;
  status: "QUEUED" | "PROCESSING" | "MANUAL_REVIEW" | "RESCAN_REQUIRED" | "APPROVED" | "REJECTED";
  createdAt: string;
  updatedAt: string;
}

export interface OmrScanAnswerItem {
  id: string;
  questionNumber: number;
  detectedOption: string | null;
  state: "SINGLE_MARK" | "BLANK" | "MULTIPLE_MARK" | "AMBIGUOUS";
  confidenceScore: number;
}

export interface OmrClassStudent {
  enrollmentId: string;
  studentName: string;
  rollNumber: string;
  omrCode: string;
}

export interface OmrScanDetail {
  id: string;
  examId: string;
  sheetSerial: string | null;
  detectedOmrCode: string | null;
  matchedEnrollmentId: string | null;
  matchedStudent: OmrClassStudent | null;
  reviewReason: string | null;
  status: "QUEUED" | "PROCESSING" | "MANUAL_REVIEW" | "RESCAN_REQUIRED" | "APPROVED" | "REJECTED";
  overlaySignedUrl: string | null;
  exam: {
    id: string;
    examCode: string;
    name: string;
    totalQuestions: number;
    totalMarks: number;
    standardNumber: number;
    division: string;
  };
  answers: OmrScanAnswerItem[];
  classStudents: OmrClassStudent[];
}

export interface ExamAnalyticsResponse {
  exam: {
    id: string;
    examCode: string;
    name: string;
    status: "DRAFT" | "FINALIZED" | "PUBLISHED" | "ARCHIVED";
    totalQuestions: number;
    totalMarks: number;
    classSection: {
      id: string;
      standardNumber: number;
      division: string;
    };
  };
  summary: {
    classAverage: number;
    averagePercentage: number;
    highestScore: number;
    lowestScore: number;
    evaluatedCount: number;
    participationCount: number;
    totalEnrolled: number;
    manualReviewsCompleted: number;
  };
  scoreDistribution: Array<{ bucket: string; count: number }>;
  questionStats: Array<{
    questionNumber: number;
    label: string;
    correctCount: number;
    incorrectCount: number;
    blankCount: number;
    accuracyPercent: number;
  }>;
  results: Array<{
    resultId: string;
    enrollmentId: string;
    rollNumber: string;
    studentName: string;
    totalMarks: number;
    percentage: number;
    correctCount: number;
    incorrectCount: number;
    blankCount: number;
    approvedAt: string | null;
  }>;
}

export interface CurriculumTopic {
  id: string;
  topicNumber: number;
  title: string;
}

export interface CurriculumChapter {
  id: string;
  standardNumber: number;
  part: string;
  chapterNumber: number;
  name: string;
  topics?: CurriculumTopic[];
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface LessonItem {
  id: string;
  title: string;
  summary: string | null;
  standardNumber: number;
  language: string;
  videoUrl: string;
  thumbnailUrl: string | null;
  durationSeconds: number;
  isTeacherVerified: boolean;
  verifiedAt: string | null;
  chapter: {
    id: string;
    name: string;
    part: string;
    chapterNumber: number;
  } | null;
}

export interface DisplayPairingResponse {
  pairingId: string;
  scope: "READ_ONLY_LESSON_MEDIA";
  displayUrl: string;
  qrDataUrl: string;
  expiresAt: string;
  ttlMinutes: number;
}

export interface PublicDisplayLessonResponse {
  scope: "READ_ONLY_LESSON_MEDIA";
  expiresAt: string;
  lesson: {
    title: string;
    summary: string | null;
    language: string;
    standardNumber: number;
    chapterName: string | null;
    chapterPart: string | null;
    videoUrl: string;
    thumbnailUrl: string | null;
    durationSeconds: number;
  };
}

export async function apiUploadFile<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    body: form,
    credentials: "include",
    cache: "no-store",
  });

  const contentType = response.headers.get("content-type") ?? "";
  const data = contentType.includes("application/json")
    ? ((await response.json()) as Record<string, unknown>)
    : null;

  if (!response.ok) {
    const message =
      data && typeof data.error === "string"
        ? data.error
        : `Upload failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export async function apiDownloadPdf(path: string, fallbackFilename: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Download failed with status ${response.status}`;
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const data = (await response.json()) as Record<string, unknown>;
      if (typeof data.error === "string") {
        message = data.error;
      }
    }
    throw new ApiError(message, response.status);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] ?? fallbackFilename;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    // Always send/receive HttpOnly session cookies — never store tokens in localStorage.
    credentials: "include",
    cache: "no-store",
  });

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? ((await response.json()) as Record<string, unknown>) : null;

  if (!response.ok) {
    const message =
      data && typeof data.error === "string"
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}
