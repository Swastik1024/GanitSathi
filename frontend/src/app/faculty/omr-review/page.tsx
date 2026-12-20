"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  LayoutDashboard,
  FileCheck2,
  ScanLine,
  LogOut,
  Upload,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  UserCheck,
  BarChart3,
  BookOpen,
} from "lucide-react";
import {
  API_BASE_URL,
  apiFetch,
  apiUploadFile,
  ApiError,
  type AuthSessionResponse,
  type ExamSummary,
  type OmrScanDetail,
  type OmrScanListItem,
} from "@/lib/api";

const OPTIONS = ["A", "B", "C", "D"] as const;

function statusBadgeClass(status: OmrScanListItem["status"]): string {
  switch (status) {
    case "APPROVED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "MANUAL_REVIEW":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "RESCAN_REQUIRED":
    case "REJECTED":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-blue-50 text-primary border-blue-200";
  }
}

export default function ManualOmrReviewPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [scans, setScans] = useState<OmrScanListItem[]>([]);
  const [selectedScanId, setSelectedScanId] = useState("");
  const [detail, setDetail] = useState<OmrScanDetail | null>(null);

  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState("");
  const [overrides, setOverrides] = useState<Record<number, "A" | "B" | "C" | "D" | null>>({});
  const [showAllQuestions, setShowAllQuestions] = useState(false);
  const [reason, setReason] = useState("");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setError(null);
    try {
      const [me, examsRes] = await Promise.all([
        apiFetch<AuthSessionResponse>("/auth/me"),
        apiFetch<{ exams: ExamSummary[] }>("/exams"),
      ]);
      setSession(me);
      setExams(examsRes.exams);
      const firstFinalized = examsRes.exams.find((e) => e.answerKeyLocked) ?? examsRes.exams[0];
      if (firstFinalized) {
        setSelectedExamId(firstFinalized.id);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      if (err instanceof ApiError && err.status === 403) {
        setError("Only FACULTY accounts can access Manual OMR Review (403 Forbidden).");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load review workspace.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadScans = useCallback(async (examId: string) => {
    if (!examId) return;
    try {
      const res = await apiFetch<{ scans: OmrScanListItem[] }>(`/exams/${examId}/omr-scans`);
      setScans(res.scans);
      setSelectedScanId((prev) =>
        prev && res.scans.some((s) => s.id === prev) ? prev : (res.scans[0]?.id ?? ""),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load OMR scans.");
    }
  }, []);

  const loadScanDetail = useCallback(async (scanId: string) => {
    if (!scanId) {
      setDetail(null);
      return;
    }
    try {
      const res = await apiFetch<{ scan: OmrScanDetail }>(`/omr-scans/${scanId}`);
      setDetail(res.scan);
      setSelectedEnrollmentId(res.scan.matchedEnrollmentId ?? "");
      setOverrides({});
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load scan details.");
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    void loadScans(selectedExamId);
  }, [selectedExamId, loadScans]);

  useEffect(() => {
    void loadScanDetail(selectedScanId);
  }, [selectedScanId, loadScanDetail]);

  const flaggedQuestions = useMemo(() => {
    if (!detail) return [];
    return detail.answers.filter(
      (a) => a.state === "AMBIGUOUS" || a.state === "MULTIPLE_MARK" || a.state === "BLANK",
    );
  }, [detail]);

  const displayedQuestions = useMemo(() => {
    if (!detail) return [];
    if (showAllQuestions || flaggedQuestions.length === 0) {
      return detail.answers;
    }
    return flaggedQuestions;
  }, [detail, flaggedQuestions, showAllQuestions]);

  async function handleUploadScan(file: File | null) {
    if (!file || !selectedExamId) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiUploadFile<{ scan: { id: string; status: string } }>(
        `/exams/${selectedExamId}/omr-scans`,
        file,
      );
      setNotice(`Scan queued (${res.scan.status}). Processing in background...`);
      await loadScans(selectedExamId);
      setSelectedScanId(res.scan.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan upload failed.");
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleApproveAndSave() {
    if (!detail) return;
    setError(null);
    setNotice(null);

    if (!selectedEnrollmentId) {
      setError("Please confirm or select the student before approving.");
      return;
    }
    if (reason.trim().length < 5) {
      setError("A review reason (at least 5 characters) is mandatory before approving.");
      return;
    }

    setBusy(true);
    try {
      const answersPayload = Object.entries(overrides).map(([qNum, selectedOption]) => ({
        questionNumber: Number(qNum),
        selectedOption,
      }));

      const res = await apiFetch<{
        scan: { id: string; status: string };
        result: { totalMarks: number; correctCount: number; incorrectCount: number; blankCount: number };
      }>(`/omr-scans/${detail.id}/review`, {
        method: "POST",
        body: JSON.stringify({
          enrollmentId: selectedEnrollmentId,
          answers: answersPayload,
          reason: reason.trim(),
        }),
      });

      setNotice(
        `Approved & saved! Score: ${res.result.totalMarks} (${res.result.correctCount} correct, ${res.result.incorrectCount} incorrect, ${res.result.blankCount} blank). Audit log recorded.`,
      );
      await loadScans(selectedExamId);
      await loadScanDetail(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save manual review.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    try {
      await apiFetch<{ ok: boolean }>("/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
    }
  }

  const overlayUrl = detail?.overlaySignedUrl ? `${API_BASE_URL}${detail.overlaySignedUrl}` : null;

  return (
    <div className="min-h-screen flex bg-card">
      {/* Simple Left Sidebar */}
      <aside className="w-60 shrink-0 bg-white border-r border-border flex flex-col justify-between p-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2 py-1">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
              <Calculator className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-base font-bold text-foreground truncate">GanitSathi</p>
              <p className="text-xs text-muted-foreground truncate">Faculty Portal</p>
            </div>
          </div>

          <nav aria-label="Faculty navigation" className="space-y-1">
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => router.push("/faculty/lessons")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Maths Lessons</span>
            </button>
            <button
              type="button"
              onClick={() => router.push("/faculty/exams")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Exams &amp; OMR</span>
            </button>
            <button
              type="button"
              className="w-full flex items-center gap-3 rounded-lg bg-blue-50 px-3 py-2.5 text-sm font-medium text-primary"
            >
              <ScanLine className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Manual Review</span>
            </button>
            <button
              type="button"
              onClick={() => router.push("/faculty/results")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Results &amp; Analytics</span>
            </button>
          </nav>
        </div>

        <div className="border-t border-border pt-4 space-y-3">
          {session && (
            <div className="px-2">
              <p className="text-sm font-semibold text-foreground truncate">{session.user.name}</p>
              <p className="text-xs text-muted-foreground truncate">{session.role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-6 lg:p-8 space-y-5">
        {/* Top Toolbar */}
        <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Manual OMR Review</h1>
            <p className="text-sm text-muted-foreground">
              Verify uncertain marks, confirm roll identity, and approve with an audit reason.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Select exam"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
            >
              {exams.length === 0 && <option value="">No exams found</option>}
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.examCode} &mdash; {exam.name}
                </option>
              ))}
            </select>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              className="hidden"
              onChange={(e) => void handleUploadScan(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              disabled={!selectedExamId || busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload Scan</span>
            </button>
            <button
              type="button"
              disabled={!selectedExamId}
              onClick={() => {
                void loadScans(selectedExamId);
                if (selectedScanId) void loadScanDetail(selectedScanId);
              }}
              aria-label="Refresh scans"
              className="inline-flex items-center justify-center rounded-lg border border-border bg-white p-2 text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {/* Scan Queue Strip */}
        {scans.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {scans.map((scan) => (
              <button
                key={scan.id}
                type="button"
                onClick={() => setSelectedScanId(scan.id)}
                className={`shrink-0 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  selectedScanId === scan.id
                    ? "border-primary bg-white text-foreground shadow-sm"
                    : "border-border bg-white/70 text-muted-foreground hover:bg-white"
                }`}
              >
                <span className="font-mono font-semibold">{scan.detectedOmrCode ?? "???"}</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(scan.status)}`}
                >
                  {scan.status}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Distraction-Free Split-Screen Review */}
        {loading ? (
          <div className="rounded-xl border border-border bg-white p-12 text-center text-sm text-muted-foreground">
            Loading OMR review workspace...
          </div>
        ) : !detail ? (
          <div className="rounded-xl border border-dashed border-border bg-white p-12 text-center space-y-2">
            <ScanLine className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">No OMR scan selected</p>
            <p className="text-xs text-muted-foreground">
              Upload a JPEG, PNG, or PDF scan (max 10 MB) for a finalized exam to review detected bubbles.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
            {/* Left Half — Annotated OMR Sheet Preview */}
            <section className="xl:col-span-6 rounded-xl border border-border bg-white p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">Annotated OMR Sheet</h2>
                <div className="flex items-center gap-3 text-[11px] font-medium text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Detected
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Unsure / Review
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Multiple / Invalid
                  </span>
                </div>
              </div>

              {overlayUrl ? (
                <div className="overflow-auto rounded-lg border border-slate-200 bg-slate-50 max-h-[760px]">
                  <img
                    src={overlayUrl}
                    alt="Scanned OMR sheet with bubble detection overlay"
                    className="w-full h-auto block"
                  />
                </div>
              ) : (
                <div className="flex h-96 items-center justify-center rounded-lg border border-dashed border-border bg-card text-sm text-muted-foreground">
                  Overlay image is not available yet ({detail.status}).
                </div>
              )}
            </section>

            {/* Right Half — Roll Identity, Flagged Questions, Reason & Approve */}
            <section className="xl:col-span-6 rounded-xl border border-border bg-white p-6 shadow-sm space-y-5">
              {/* Header + Status */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Detected Roll Number
                  </p>
                  <p className="mt-0.5 font-mono text-3xl font-bold tracking-wider text-foreground">
                    {detail.detectedOmrCode ?? "???"}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass(detail.status)}`}
                >
                  {detail.status}
                </span>
              </div>

              {detail.reviewReason && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <strong>Review note:</strong> {detail.reviewReason}
                </div>
              )}

              {/* Student Identity Verification */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Matched Student</span>
                </div>
                {detail.matchedStudent ? (
                  <p className="text-sm text-emerald-700 font-medium">
                    Roll <span className="font-mono">{detail.matchedStudent.rollNumber}</span> &mdash;{" "}
                    {detail.matchedStudent.studentName}
                  </p>
                ) : (
                  <p className="text-xs font-medium text-amber-800">
                    Unmatched or ambiguous roll code. Select the verified student manually:
                  </p>
                )}
                <select
                  aria-label="Assign student enrollment"
                  value={selectedEnrollmentId}
                  onChange={(e) => setSelectedEnrollmentId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
                >
                  <option value="">-- Select student --</option>
                  {detail.classStudents.map((s) => (
                    <option key={s.enrollmentId} value={s.enrollmentId}>
                      Roll {s.rollNumber} &mdash; {s.studentName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Flagged / Ambiguous Questions with One-Click A/B/C/D Correction */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-foreground">
                    {showAllQuestions
                      ? `All Questions (${detail.answers.length})`
                      : `Flagged Questions (${flaggedQuestions.length})`}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAllQuestions((v) => !v)}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {showAllQuestions ? "Show flagged only" : "Show all questions"}
                  </button>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-border rounded-lg border border-border">
                  {displayedQuestions.length === 0 ? (
                    <p className="p-4 text-xs text-muted-foreground text-center">
                      No questions detected yet.
                    </p>
                  ) : (
                    displayedQuestions.map((ans) => {
                      const hasOverride = Object.prototype.hasOwnProperty.call(
                        overrides,
                        ans.questionNumber,
                      );
                      const currentOpt = hasOverride
                        ? overrides[ans.questionNumber]
                        : ans.detectedOption;
                      const isFlagged =
                        ans.state === "AMBIGUOUS" || ans.state === "MULTIPLE_MARK";

                      return (
                        <div
                          key={ans.questionNumber}
                          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 ${
                            isFlagged ? "bg-amber-50/60" : "bg-white"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-foreground w-8">
                              Q{String(ans.questionNumber).padStart(2, "0")}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                isFlagged
                                  ? "bg-amber-100 text-amber-800"
                                  : ans.state === "BLANK"
                                    ? "bg-slate-100 text-slate-600"
                                    : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {ans.state}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {OPTIONS.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setOverrides((prev) => ({
                                    ...prev,
                                    [ans.questionNumber]: opt,
                                  }))
                                }
                                className={`h-8 w-8 rounded-full border text-xs font-bold transition-colors ${
                                  currentOpt === opt
                                    ? "border-emerald-600 bg-emerald-600 text-white"
                                    : "border-border bg-white text-foreground hover:bg-slate-50"
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                setOverrides((prev) => ({
                                  ...prev,
                                  [ans.questionNumber]: null,
                                }))
                              }
                              className={`ml-1 rounded-md border px-2 py-1 text-[10px] font-semibold ${
                                currentOpt === null
                                  ? "border-slate-500 bg-slate-200 text-slate-800"
                                  : "border-border bg-white text-muted-foreground hover:bg-slate-50"
                              }`}
                            >
                              Blank
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Mandatory Reason */}
              <div>
                <label htmlFor="reviewReason" className="block text-sm font-medium text-foreground mb-1.5">
                  Reason for Approval / Correction <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="reviewReason"
                  rows={2}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Faint pencil mark on Q4 clearly intended option D; roll confirmed from signature."
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground focus:border-primary-accent focus:outline-none focus:ring-2 focus:ring-primary-accent/20"
                />
              </div>

              {/* Green Approve & Save Button */}
              <button
                type="button"
                disabled={busy || detail.status === "APPROVED"}
                onClick={() => void handleApproveAndSave()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? "Saving..." : "Approve & Save"}</span>
              </button>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
