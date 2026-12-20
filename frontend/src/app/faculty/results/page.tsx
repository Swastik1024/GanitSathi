"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  LayoutDashboard,
  FileCheck2,
  ScanLine,
  BarChart3,
  LogOut,
  Download,
  Send,
  Trophy,
  Users,
  ClipboardCheck,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  BookOpen,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  apiDownloadPdf,
  apiFetch,
  ApiError,
  type AuthSessionResponse,
  type ExamAnalyticsResponse,
  type ExamSummary,
} from "@/lib/api";

export default function ResultsAnalyticsPage() {
  const router = useRouter();
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [analytics, setAnalytics] = useState<ExamAnalyticsResponse | null>(null);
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
      const preferred =
        examsRes.exams.find((e) => e.status === "PUBLISHED") ??
        examsRes.exams.find((e) => e.answerKeyLocked) ??
        examsRes.exams[0];
      if (preferred) setSelectedExamId(preferred.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load exams.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadAnalytics = useCallback(async (examId: string) => {
    if (!examId) {
      setAnalytics(null);
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<ExamAnalyticsResponse>(`/exams/${examId}/analytics`);
      setAnalytics(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load analytics.");
    }
  }, [router]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    void loadAnalytics(selectedExamId);
  }, [selectedExamId, loadAnalytics]);

  async function handlePublishResults() {
    if (!selectedExamId) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ evaluatedCount: number }>(
        `/exams/${selectedExamId}/results/publish`,
        { method: "POST" },
      );
      setNotice(`Published results for ${res.evaluatedCount} student(s). Audit log recorded.`);
      await loadAnalytics(selectedExamId);
      await loadInitial();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish results.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadClassPdf() {
    if (!analytics) return;
    setError(null);
    setBusy(true);
    try {
      await apiDownloadPdf(
        `/exams/${analytics.exam.id}/reports/class.pdf`,
        `class-result-${analytics.exam.examCode}.pdf`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download class report PDF.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadStudentPdf(enrollmentId: string, rollNumber: string) {
    if (!analytics) return;
    setError(null);
    setBusy(true);
    try {
      await apiDownloadPdf(
        `/exams/${analytics.exam.id}/reports/student/${enrollmentId}.pdf`,
        `student-result-${analytics.exam.examCode}-roll-${rollNumber}.pdf`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download student report PDF.");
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

  const statCards = [
    {
      label: "Class Average",
      value: analytics
        ? `${analytics.summary.classAverage.toFixed(1)} / ${analytics.exam.totalMarks}`
        : "—",
      sub: analytics ? `${analytics.summary.averagePercentage.toFixed(1)}%` : "",
      icon: TrendingUp,
      accent: "bg-blue-50 text-primary",
    },
    {
      label: "Highest Score",
      value: analytics ? `${analytics.summary.highestScore}` : "—",
      sub: analytics ? `Lowest: ${analytics.summary.lowestScore}` : "",
      icon: Trophy,
      accent: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Students Evaluated",
      value: analytics ? `${analytics.summary.evaluatedCount}` : "—",
      sub: analytics ? `of ${analytics.summary.totalEnrolled} enrolled` : "",
      icon: Users,
      accent: "bg-indigo-50 text-indigo-700",
    },
    {
      label: "Manual Reviews Completed",
      value: analytics ? `${analytics.summary.manualReviewsCompleted}` : "—",
      sub: "Audited corrections",
      icon: ClipboardCheck,
      accent: "bg-amber-50 text-amber-700",
    },
  ];

  const isPublished = analytics?.exam.status === "PUBLISHED";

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
              <p className="text-xs text-muted-foreground truncate">Staff Portal</p>
            </div>
          </div>

          <nav aria-label="Results navigation" className="space-y-1">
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
              onClick={() => router.push("/faculty/omr-review")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <ScanLine className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Manual Review</span>
            </button>
            <button
              type="button"
              className="w-full flex items-center gap-3 rounded-lg bg-blue-50 px-3 py-2.5 text-sm font-medium text-primary"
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
        {/* Top Action Bar */}
        <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Results &amp; Analytics</h1>
            <p className="text-sm text-muted-foreground">
              Publish verified scores, review class performance, and export printable PDF reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Select exam"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
            >
              {exams.length === 0 && <option value="">No exams available</option>}
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.examCode} &mdash; {exam.name} ({exam.status})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!analytics || isPublished || busy}
              onClick={() => void handlePublishResults()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{isPublished ? "Published" : "Publish Results"}</span>
            </button>

            <button
              type="button"
              disabled={!analytics || busy}
              onClick={() => void handleDownloadClassPdf()}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-900 disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Class Result PDF</span>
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

        {/* 4 Summary Stat Cards */}
        <section
          aria-label="Exam summary statistics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-xl border border-border bg-white p-5 shadow-sm flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-muted-foreground">{card.label}</p>
                  <p className="mt-1 text-2xl font-bold text-foreground truncate">
                    {loading ? "—" : card.value}
                  </p>
                  {card.sub && <p className="mt-0.5 text-xs text-muted-foreground">{card.sub}</p>}
                </div>
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${card.accent}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </section>

        {/* 2 Clean Recharts Visualizations */}
        <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-foreground">Score Distribution</h2>
            <p className="text-xs text-muted-foreground mb-4">Students per percentage band</p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics?.scoreDistribution ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="bucket" tick={{ fontSize: 12, fill: "#475569" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#475569" }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Students" fill="#1E3A8A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-foreground">Question-wise Accuracy (%)</h2>
            <p className="text-xs text-muted-foreground mb-4">
              Percentage of evaluated students answering correctly
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics?.questionStats ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#475569" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#475569" }} />
                  <Tooltip />
                  <Bar
                    dataKey="accuracyPercent"
                    name="Accuracy %"
                    fill="#10B981"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* Clean Results Table */}
        <section className="rounded-xl border border-border bg-white shadow-sm overflow-hidden">
          <div className="border-b border-border px-6 py-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-foreground">Student Results</h2>
              {analytics && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Std {analytics.exam.classSection.standardNumber} &ndash; Division{" "}
                  {analytics.exam.classSection.division} &bull; {analytics.exam.examCode}
                </p>
              )}
            </div>
            <span className="text-xs font-medium text-muted-foreground">
              {analytics?.results.length ?? 0} evaluated
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-card text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-6 py-3">Roll No.</th>
                  <th className="px-6 py-3">Student Name</th>
                  <th className="px-6 py-3">Marks</th>
                  <th className="px-6 py-3">Percentage</th>
                  <th className="px-6 py-3">Correct / Incorrect / Blank</th>
                  <th className="px-6 py-3 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {!analytics || analytics.results.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-muted-foreground">
                      No finalized student results available for this exam yet.
                    </td>
                  </tr>
                ) : (
                  analytics.results.map((row) => (
                    <tr key={row.resultId} className="hover:bg-card/60">
                      <td className="px-6 py-3.5 font-mono font-semibold text-foreground">
                        {row.rollNumber}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-foreground">
                        {row.studentName}
                      </td>
                      <td className="px-6 py-3.5 text-foreground">
                        {row.totalMarks} / {analytics.exam.totalMarks}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-foreground">
                        {row.percentage.toFixed(1)}%
                      </td>
                      <td className="px-6 py-3.5 text-xs">
                        <span className="font-semibold text-emerald-700">{row.correctCount}</span>
                        {" / "}
                        <span className="font-semibold text-red-700">{row.incorrectCount}</span>
                        {" / "}
                        <span className="font-semibold text-slate-500">{row.blankCount}</span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleDownloadStudentPdf(row.enrollmentId, row.rollNumber)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-slate-50 disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          <span>Download PDF</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
