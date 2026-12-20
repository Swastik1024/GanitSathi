"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  LayoutDashboard,
  FileCheck2,
  LogOut,
  Plus,
  Trash2,
  Lock,
  Download,
  FileText,
  QrCode,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Layers,
  AlertTriangle,
  BarChart3,
  BookOpen,
} from "lucide-react";
import {
  apiDownloadPdf,
  apiFetch,
  ApiError,
  type AuthSessionResponse,
  type ClassSectionItem,
  type ExamQuestionInput,
  type ExamSummary,
} from "@/lib/api";

type StepNumber = 1 | 2 | 3;

const EMPTY_QUESTION = (): ExamQuestionInput => ({
  questionText: "",
  optionA: "",
  optionB: "",
  optionC: "",
  optionD: "",
  correctOption: "A",
  marks: 1,
});

function OmrSheetPreview({
  institutionName,
  examTitle,
  examCode,
  classLabel,
  totalQuestions,
  sheetSerial,
}: {
  institutionName: string;
  examTitle: string;
  examCode: string;
  classLabel: string;
  totalQuestions: number;
  sheetSerial: string;
}) {
  const clampedCount = Math.min(Math.max(totalQuestions || 1, 1), 60);
  const previewRows = Math.min(clampedCount, 20);
  const extraCols = Math.ceil(clampedCount / 20);

  return (
    <div className="rounded-xl border border-border bg-white p-5 shadow-sm lg:sticky lg:top-6">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">A4 Blank OMR Preview</h2>
          <p className="text-xs text-muted-foreground">Template v1.0 &bull; Fixed coordinates</p>
        </div>
        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
          210 &times; 297 mm
        </span>
      </div>

      {/* Crisp A4 Portrait Miniature */}
      <div className="relative mx-auto aspect-[210/297] w-full max-w-[340px] rounded-md border border-slate-300 bg-white p-3 shadow-inner text-[8px] text-slate-800 select-none">
        {/* 4 Corner Black Fiducial Markers */}
        <span className="absolute left-2 top-2 h-3 w-3 bg-slate-950" aria-hidden="true" />
        <span className="absolute right-2 top-2 h-3 w-3 bg-slate-950" aria-hidden="true" />
        <span className="absolute left-2 bottom-2 h-3 w-3 bg-slate-950" aria-hidden="true" />
        <span className="absolute right-2 bottom-2 h-3 w-3 bg-slate-950" aria-hidden="true" />

        <div className="flex h-full flex-col gap-2 px-3 py-3">
          {/* Header */}
          <div className="rounded border border-slate-700 overflow-hidden">
            <div className="px-2 py-1.5 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-primary text-[9px]">GanitSathi</span>
                <span className="truncate font-semibold text-slate-800">{institutionName}</span>
              </div>
              <p className="truncate font-bold text-slate-900">
                {examTitle || "Untitled Mathematics Exam"}
              </p>
              <p className="truncate text-[7px] text-slate-600">
                {examCode || "EXAM-CODE"} &bull; {classLabel || "Std —"} &bull; {clampedCount} MCQs
              </p>
            </div>
            <div className="bg-slate-100 py-0.5 text-center text-[6.5px] font-bold tracking-wide text-slate-900 border-t border-slate-300">
              PRINT AT 100% ACTUAL SIZE &mdash; DO NOT FIT TO PAGE
            </div>
          </div>

          {/* Control Row: Roll Grid + Instructions + QR */}
          <div className="grid grid-cols-12 gap-1.5">
            {/* 3-Column Roll Number Grid (0-9) */}
            <div className="col-span-4 rounded border border-slate-700 p-1">
              <p className="text-center font-bold text-[6.5px] mb-0.5">ROLL NO.</p>
              <div className="grid grid-cols-3 gap-1">
                {[0, 1, 2].map((col) => (
                  <div key={col} className="flex flex-col items-center gap-[2px]">
                    <div className="h-2.5 w-2.5 border border-slate-700" />
                    {Array.from({ length: 10 }, (_, d) => (
                      <span
                        key={d}
                        className="flex h-2 w-2 items-center justify-center rounded-full border border-slate-600 text-[4.5px] leading-none text-slate-600"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {/* Instructions */}
            <div className="col-span-4 rounded border border-slate-400 p-1.5 space-y-1 text-[6px] text-slate-600">
              <p className="font-bold text-slate-900">INSTRUCTIONS</p>
              <p>&bull; Darken one bubble fully.</p>
              <p>&bull; Fill leading zeroes (e.g. 015).</p>
              <p>&bull; Do not mark corner squares.</p>
              <div className="flex items-center gap-1 pt-1">
                <span className="h-2 w-2 rounded-full bg-slate-900" />
                <span>Valid</span>
              </div>
            </div>

            {/* Signed QR Box */}
            <div className="col-span-4 rounded border border-slate-700 p-1 flex flex-col items-center justify-center text-center gap-1">
              <div className="flex h-12 w-12 items-center justify-center rounded border border-dashed border-slate-400 bg-slate-50">
                <QrCode className="h-9 w-9 text-slate-900" aria-hidden="true" />
              </div>
              <p className="text-[5.5px] font-bold text-primary leading-tight break-all">
                {sheetSerial}
              </p>
              <p className="text-[5px] text-slate-500 leading-tight">Signed QR &bull; No PII</p>
            </div>
          </div>

          {/* MCQ Answer Bubbles */}
          <div className="flex-1 rounded border border-slate-700 p-1.5 overflow-hidden">
            <div className={`grid gap-2 h-full ${extraCols === 1 ? "grid-cols-1" : extraCols === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
              {Array.from({ length: extraCols }, (_, colIdx) => {
                const startQ = colIdx * 20 + 1;
                const endQ = Math.min((colIdx + 1) * 20, clampedCount);
                return (
                  <div key={colIdx} className="flex flex-col gap-[2.5px]">
                    <div className="flex items-center justify-between border-b border-slate-300 pb-0.5 text-[6px] font-bold text-slate-700">
                      <span className="w-4">Q#</span>
                      <span>A</span>
                      <span>B</span>
                      <span>C</span>
                      <span>D</span>
                    </div>
                    {Array.from({ length: endQ - startQ + 1 }, (_, rIdx) => {
                      const qNum = startQ + rIdx;
                      return (
                        <div key={qNum} className="flex items-center justify-between text-[5.5px]">
                          <span className="w-4 font-semibold text-slate-700">
                            {String(qNum).padStart(2, "0")}
                          </span>
                          {(["A", "B", "C", "D"] as const).map((opt) => (
                            <span
                              key={opt}
                              className="flex h-[9px] w-[9px] items-center justify-center rounded-full border border-slate-700 text-[4.5px] leading-none text-slate-500"
                            >
                              {opt}
                            </span>
                          ))}
                        </div>
                      );
                    })}
                    {colIdx === 0 && previewRows > 20 && <span className="sr-only" />}
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-center text-[5.5px] text-slate-500">
            GanitSathi &bull; Template v1.0 &bull; Print at 100% scale
          </p>
        </div>
      </div>
    </div>
  );
}

export default function FacultyExamsPage() {
  const router = useRouter();
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [classSections, setClassSections] = useState<ClassSectionItem[]>([]);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [step, setStep] = useState<StepNumber>(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Draft exam form state
  const [classSectionId, setClassSectionId] = useState("");
  const [examTitle, setExamTitle] = useState("");
  const [examCode, setExamCode] = useState("");
  const [questions, setQuestions] = useState<ExamQuestionInput[]>([EMPTY_QUESTION()]);

  // Active persisted exam state (after create or selecting from list)
  const [activeExam, setActiveExam] = useState<ExamSummary | null>(null);
  const [batchCount, setBatchCount] = useState("10");
  const [latestSerial, setLatestSerial] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [me, sectionsRes, examsRes] = await Promise.all([
        apiFetch<AuthSessionResponse>("/auth/me"),
        apiFetch<{ classSections: ClassSectionItem[] }>("/class-sections"),
        apiFetch<{ exams: ExamSummary[] }>("/exams"),
      ]);
      setSession(me);
      setClassSections(sectionsRes.classSections);
      setExams(examsRes.exams);
      if (!classSectionId && sectionsRes.classSections[0]) {
        setClassSectionId(sectionsRes.classSections[0].id);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      if (err instanceof ApiError && err.status === 403) {
        setError("Only FACULTY accounts can access the Exam & OMR Generator (403 Forbidden).");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load exam workspace.");
    } finally {
      setLoading(false);
    }
  }, [classSectionId, router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedClassLabel = useMemo(() => {
    if (activeExam) {
      return `Std ${activeExam.classSection.standardNumber} – Div ${activeExam.classSection.division}`;
    }
    const found = classSections.find((s) => s.id === classSectionId);
    return found ? `Std ${found.standardNumber} – Div ${found.division}` : "";
  }, [activeExam, classSectionId, classSections]);

  function updateQuestion(index: number, patch: Partial<ExamQuestionInput>) {
    setQuestions((prev) => prev.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  }

  function addQuestion() {
    if (questions.length >= 60) return;
    setQuestions((prev) => [...prev, EMPTY_QUESTION()]);
  }

  function removeQuestion(index: number) {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSaveDraftExam() {
    setError(null);
    setNotice(null);

    if (!classSectionId || !examTitle.trim() || !examCode.trim()) {
      setError("Please select a class section, enter an exam title, and enter an exam code.");
      setStep(1);
      return;
    }

    for (let i = 0; i < questions.length; i += 1) {
      const q = questions[i];
      if (!q || !q.questionText.trim() || !q.optionA.trim() || !q.optionB.trim() || !q.optionC.trim() || !q.optionD.trim()) {
        setError(`Please complete Question ${i + 1} and all four options (A–D).`);
        setStep(2);
        return;
      }
    }

    setBusy(true);
    try {
      const res = await apiFetch<{ exam: ExamSummary }>("/exams", {
        method: "POST",
        body: JSON.stringify({
          classSectionId,
          examCode: examCode.trim().toUpperCase(),
          name: examTitle.trim(),
          questions,
        }),
      });
      setActiveExam(res.exam);
      setLatestSerial(null);
      setStep(3);
      setNotice(`Draft exam "${res.exam.name}" saved. Review and finalize to lock the answer key.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save draft exam.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalizeExam() {
    if (!activeExam) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ exam: ExamSummary }>(`/exams/${activeExam.id}/finalize`, {
        method: "POST",
      });
      setActiveExam((prev) => (prev ? { ...prev, ...res.exam } : res.exam));
      setNotice("Exam finalized and answer key permanently locked.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to finalize exam.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateBatch() {
    if (!activeExam) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const count = Math.min(Math.max(Number(batchCount) || 1, 1), 200);
      const res = await apiFetch<{
        templateVersion: string;
        generatedCount: number;
        sheets: Array<{ sheetSerial: string }>;
      }>(`/exams/${activeExam.id}/omr-sheets/generate`, {
        method: "POST",
        body: JSON.stringify({ count }),
      });
      const firstSerial = res.sheets[0]?.sheetSerial ?? null;
      setLatestSerial(firstSerial);
      setNotice(
        `Generated ${res.generatedCount} signed OMR sheet serials (Template ${res.templateVersion}, zero PII in QR).`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate OMR print batch.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(kind: "omr" | "question-paper") {
    if (!activeExam) return;
    setError(null);
    setBusy(true);
    try {
      if (kind === "omr") {
        const query = latestSerial ? `?sheetSerial=${encodeURIComponent(latestSerial)}` : "";
        await apiDownloadPdf(
          `/exams/${activeExam.id}/omr-sheet.pdf${query}`,
          `omr-sheet-${activeExam.examCode}-v1.0.pdf`,
        );
      } else {
        await apiDownloadPdf(
          `/exams/${activeExam.id}/question-paper.pdf`,
          `question-paper-${activeExam.examCode}.pdf`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF download failed.");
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

  const steps: Array<{ num: StepNumber; label: string }> = [
    { num: 1, label: "Exam Details" },
    { num: 2, label: "Pick / Add Questions" },
    { num: 3, label: "Finalize & Download PDFs" },
  ];

  const previewTitle = activeExam ? activeExam.name : examTitle;
  const previewCode = activeExam ? activeExam.examCode : examCode;
  const previewTotalQuestions = activeExam ? activeExam.totalQuestions : questions.length;
  const previewSerial = latestSerial ?? `${(previewCode || "EXAM").toUpperCase()}-PREVIEW-0001`;

  return (
    <div className="min-h-screen flex bg-card">
      {/* Left Sidebar */}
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
              className="w-full flex items-center gap-3 rounded-lg bg-blue-50 px-3 py-2.5 text-sm font-medium text-primary"
            >
              <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Exams &amp; OMR</span>
            </button>
            <button
              type="button"
              onClick={() => router.push("/faculty/omr-review")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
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
      <main className="flex-1 min-w-0 p-6 lg:p-8 space-y-6">
        <header className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Exam &amp; OMR Generator</h1>
            <p className="text-sm text-muted-foreground">
              Create single-correct MCQ exams, lock answer keys, and download printable A4 PDFs.
            </p>
          </div>
          {activeExam && (
            <button
              type="button"
              onClick={() => {
                setActiveExam(null);
                setLatestSerial(null);
                setExamTitle("");
                setExamCode("");
                setQuestions([EMPTY_QUESTION()]);
                setStep(1);
                setNotice(null);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-3.5 py-2 text-sm font-medium text-foreground hover:bg-slate-50 w-fit"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Exam</span>
            </button>
          )}
        </header>

        {/* Simple 3-Step Visual Bar */}
        <nav aria-label="Exam builder steps" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {steps.map((s) => {
            const isActive = step === s.num;
            const isDone = step > s.num || (s.num === 3 && activeExam?.answerKeyLocked);
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                  isActive
                    ? "border-primary bg-blue-50 text-primary"
                    : isDone
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-border bg-white text-muted-foreground hover:text-foreground"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isActive
                      ? "bg-primary text-white"
                      : isDone
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {isDone ? <CheckCircle2 className="h-4 w-4" /> : s.num}
                </span>
                <span className="text-sm font-semibold">{s.label}</span>
              </button>
            );
          })}
        </nav>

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

        {/* Split Workspace: Left Builder Form | Right A4 OMR Preview */}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
          {/* Left Panel */}
          <div className="xl:col-span-7 space-y-6">
            {step === 1 && (
              <section className="rounded-xl border border-border bg-white p-6 shadow-sm space-y-5">
                <h2 className="text-base font-semibold text-foreground">1. Exam Details</h2>

                <div>
                  <label htmlFor="classSection" className="block text-sm font-medium text-foreground mb-1.5">
                    Class &amp; Division
                  </label>
                  <select
                    id="classSection"
                    value={classSectionId}
                    disabled={Boolean(activeExam)}
                    onChange={(e) => setClassSectionId(e.target.value)}
                    className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-foreground focus:border-primary-accent focus:outline-none focus:ring-2 focus:ring-primary-accent/20 disabled:bg-slate-50"
                  >
                    {classSections.length === 0 && (
                      <option value="">No classes available</option>
                    )}
                    {classSections.map((section) => (
                      <option key={section.id} value={section.id}>
                        Std {section.standardNumber} &ndash; Division {section.division} ({section.academicYear.label})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="examTitle" className="block text-sm font-medium text-foreground mb-1.5">
                      Exam Title
                    </label>
                    <input
                      id="examTitle"
                      type="text"
                      disabled={Boolean(activeExam)}
                      value={examTitle}
                      onChange={(e) => setExamTitle(e.target.value)}
                      placeholder="Unit Test 1 — Linear Equations"
                      className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-foreground focus:border-primary-accent focus:outline-none focus:ring-2 focus:ring-primary-accent/20 disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label htmlFor="examCode" className="block text-sm font-medium text-foreground mb-1.5">
                      Exam Code
                    </label>
                    <input
                      id="examCode"
                      type="text"
                      disabled={Boolean(activeExam)}
                      value={examCode}
                      onChange={(e) => setExamCode(e.target.value.toUpperCase())}
                      placeholder="MATH10-UT1"
                      className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm font-mono text-foreground focus:border-primary-accent focus:outline-none focus:ring-2 focus:ring-primary-accent/20 disabled:bg-slate-50"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
                  >
                    <span>Next: Add Questions</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </section>
            )}

            {step === 2 && (
              <section className="rounded-xl border border-border bg-white p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">2. Pick / Add Questions</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Single-correct MCQs (A&ndash;D) only &bull; Max 60 per A4 v1.0 sheet
                    </p>
                  </div>
                  {!activeExam && (
                    <button
                      type="button"
                      onClick={addQuestion}
                      disabled={questions.length >= 60}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Question</span>
                    </button>
                  )}
                </div>

                <div className="space-y-4">
                  {questions.map((q, idx) => (
                    <div key={idx} className="rounded-lg border border-border bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-foreground">Question {idx + 1}</span>
                        {!activeExam && questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeQuestion(idx)}
                            className="text-xs text-red-600 hover:text-red-800 inline-flex items-center gap-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        disabled={Boolean(activeExam)}
                        value={q.questionText}
                        onChange={(e) => updateQuestion(idx, { questionText: e.target.value })}
                        placeholder="Enter MCQ question text..."
                        className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground disabled:bg-slate-50"
                      />

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {(["A", "B", "C", "D"] as const).map((opt) => {
                          const key = `option${opt}` as "optionA" | "optionB" | "optionC" | "optionD";
                          return (
                            <input
                              key={opt}
                              type="text"
                              disabled={Boolean(activeExam)}
                              value={q[key]}
                              onChange={(e) => updateQuestion(idx, { [key]: e.target.value })}
                              placeholder={`Option ${opt}`}
                              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground disabled:bg-slate-50"
                            />
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 pt-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-muted-foreground">Correct Option:</span>
                          {(["A", "B", "C", "D"] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              disabled={Boolean(activeExam)}
                              onClick={() => updateQuestion(idx, { correctOption: opt })}
                              className={`h-7 w-7 rounded-full text-xs font-bold border transition-colors ${
                                q.correctOption === opt
                                  ? "border-emerald-600 bg-emerald-600 text-white"
                                  : "border-border bg-white text-foreground hover:bg-slate-50"
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <label htmlFor={`marks-${idx}`} className="text-xs font-medium text-muted-foreground">
                            Marks:
                          </label>
                          <input
                            id={`marks-${idx}`}
                            type="number"
                            min={0.5}
                            max={100}
                            step={0.5}
                            disabled={Boolean(activeExam)}
                            value={q.marks}
                            onChange={(e) => updateQuestion(idx, { marks: Number(e.target.value) || 1 })}
                            className="w-20 rounded-lg border border-border bg-white px-2.5 py-1 text-xs text-foreground disabled:bg-slate-50"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium text-foreground hover:bg-slate-50"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Back</span>
                  </button>

                  {activeExam ? (
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
                    >
                      <span>Go to PDFs</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveDraftExam()}
                      className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
                    >
                      <span>{busy ? "Saving..." : "Save Draft & Continue"}</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </section>
            )}

            {step === 3 && (
              <section className="rounded-xl border border-border bg-white p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-foreground">
                    3. Finalize &amp; Download PDFs
                  </h2>
                  {activeExam && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        activeExam.answerKeyLocked
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {activeExam.answerKeyLocked && <Lock className="h-3 w-3" aria-hidden="true" />}
                      {activeExam.status}
                    </span>
                  )}
                </div>

                {!activeExam ? (
                  <div className="rounded-lg border border-dashed border-border bg-card p-6 text-center space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Save your draft exam in Step 2 (or select an existing exam below) to lock the
                      answer key and download PDFs.
                    </p>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
                    >
                      <span>Go to Questions</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="rounded-lg border border-border bg-card p-4 text-sm space-y-1">
                      <p className="font-semibold text-foreground">{activeExam.name}</p>
                      <p className="text-muted-foreground">
                        Code: <span className="font-mono">{activeExam.examCode}</span> &bull;{" "}
                        {selectedClassLabel} &bull; {activeExam.totalQuestions} MCQs &bull;{" "}
                        {activeExam.totalMarks} marks
                      </p>
                    </div>

                    {!activeExam.answerKeyLocked ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-amber-900">Lock Answer Key</p>
                          <p className="text-xs text-amber-800">
                            Finalizing locks all A&ndash;D answer keys permanently and logs the
                            action in audit logs.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleFinalizeExam()}
                          className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 shrink-0 disabled:opacity-60"
                        >
                          <Lock className="h-4 w-4" aria-hidden="true" />
                          <span>Finalize Exam</span>
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                          <span>Generate Signed OMR Print Batch</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <input
                            type="number"
                            min={1}
                            max={200}
                            value={batchCount}
                            onChange={(e) => setBatchCount(e.target.value)}
                            className="w-28 rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleGenerateBatch()}
                            className="inline-flex items-center gap-2 rounded-lg border border-primary bg-white px-4 py-2 text-sm font-semibold text-primary hover:bg-blue-50 disabled:opacity-60"
                          >
                            <QrCode className="h-4 w-4" aria-hidden="true" />
                            <span>Generate Sheet Serials</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Two Clear Download Buttons */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDownload("question-paper")}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-4 py-3 text-sm font-semibold text-foreground shadow-sm hover:bg-slate-50 disabled:opacity-60"
                      >
                        <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
                        <span>Download Question Paper PDF</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDownload("omr")}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-900 disabled:opacity-60"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span>Download OMR PDF</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Existing Exams List */}
            <section className="rounded-xl border border-border bg-white shadow-sm overflow-hidden">
              <div className="border-b border-border px-6 py-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">Your School&apos;s Exams</h2>
                <span className="text-xs text-muted-foreground">{exams.length} total</span>
              </div>
              <div className="divide-y divide-border">
                {loading ? (
                  <p className="px-6 py-6 text-sm text-muted-foreground text-center">
                    Loading exams...
                  </p>
                ) : exams.length === 0 ? (
                  <p className="px-6 py-6 text-sm text-muted-foreground text-center">
                    No exams created yet. Start with Step 1 above.
                  </p>
                ) : (
                  exams.map((exam) => (
                    <button
                      key={exam.id}
                      type="button"
                      onClick={() => {
                        setActiveExam(exam);
                        setLatestSerial(null);
                        setStep(3);
                        setError(null);
                      }}
                      className={`w-full px-6 py-3.5 text-left flex items-center justify-between gap-4 hover:bg-card ${
                        activeExam?.id === exam.id ? "bg-blue-50/60" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{exam.name}</p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-mono">{exam.examCode}</span> &bull; Std{" "}
                          {exam.classSection.standardNumber}&ndash;{exam.classSection.division}{" "}
                          &bull; {exam.totalQuestions} MCQs
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          exam.answerKeyLocked
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {exam.status}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Right Panel — Live A4 Blank OMR Sheet Visual Preview */}
          <div className="xl:col-span-5">
            <OmrSheetPreview
              institutionName={session?.institution.institutionName ?? "Your School"}
              examTitle={previewTitle}
              examCode={previewCode}
              classLabel={selectedClassLabel}
              totalQuestions={previewTotalQuestions}
              sheetSerial={previewSerial}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
