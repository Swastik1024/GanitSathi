"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  LayoutDashboard,
  BookOpen,
  FileCheck2,
  ScanLine,
  BarChart3,
  LogOut,
  Play,
  Tv,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Copy,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  apiFetch,
  ApiError,
  type AuthSessionResponse,
  type CurriculumChapter,
  type DisplayPairingResponse,
  type LessonItem,
} from "@/lib/api";

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export default function MathsLessonsLibraryPage() {
  const router = useRouter();
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [standardFilter, setStandardFilter] = useState("10");
  const [chapterFilter, setChapterFilter] = useState("");
  const [chapters, setChapters] = useState<CurriculumChapter[]>([]);
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Player modal & TV pairing modal state
  const [playingLesson, setPlayingLesson] = useState<LessonItem | null>(null);
  const [pairingLesson, setPairingLesson] = useState<LessonItem | null>(null);
  const [pairing, setPairing] = useState<DisplayPairingResponse | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const loadLibrary = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (standardFilter) qs.set("standardNumber", standardFilter);
      if (chapterFilter) qs.set("chapterId", chapterFilter);

      const chapterQs = standardFilter ? `?standardNumber=${standardFilter}` : "";
      const [me, chaptersRes, lessonsRes] = await Promise.all([
        apiFetch<AuthSessionResponse>("/auth/me"),
        apiFetch<{ chapters: CurriculumChapter[] }>(`/curriculum/chapters${chapterQs}`),
        apiFetch<{ lessons: LessonItem[] }>(`/lessons?${qs.toString()}`),
      ]);
      setSession(me);
      setChapters(chaptersRes.chapters);
      setLessons(lessonsRes.lessons);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load maths lessons.");
    } finally {
      setLoading(false);
    }
  }, [chapterFilter, router, standardFilter]);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    if (!pairing) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.floor((new Date(pairing.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [pairing]);

  async function handleOpenTvPairing(lesson: LessonItem) {
    setError(null);
    setPairingLesson(lesson);
    setPairing(null);
    setCopied(false);
    setPairingBusy(true);
    try {
      const res = await apiFetch<DisplayPairingResponse>(`/lessons/${lesson.id}/display-pairing`, {
        method: "POST",
        body: JSON.stringify({ ttlMinutes: 10 }),
      });
      setPairing(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate TV pairing QR.");
      setPairingLesson(null);
    } finally {
      setPairingBusy(false);
    }
  }

  async function handleCopyUrl() {
    if (!pairing) return;
    await navigator.clipboard.writeText(pairing.displayUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleLogout() {
    try {
      await apiFetch<{ ok: boolean }>("/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
    }
  }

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
              <p className="text-xs text-muted-foreground truncate">Maharashtra Board</p>
            </div>
          </div>

          <nav aria-label="Lessons navigation" className="space-y-1">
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
              className="w-full flex items-center gap-3 rounded-lg bg-blue-50 px-3 py-2.5 text-sm font-medium text-primary"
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
        <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Maths Lessons Library</h1>
            <p className="text-sm text-muted-foreground">
              English-only, teacher-verified Mathematics lessons with read-only classroom TV pairing.
            </p>
          </div>

          {/* Standard & Chapter Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by Standard"
              value={standardFilter}
              onChange={(e) => {
                setStandardFilter(e.target.value);
                setChapterFilter("");
              }}
              className="rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
            >
              {Array.from({ length: 10 }, (_, i) => i + 1).map((std) => (
                <option key={std} value={std}>
                  Standard {std}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Chapter"
              value={chapterFilter}
              onChange={(e) => setChapterFilter(e.target.value)}
              className="rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground max-w-xs"
            >
              <option value="">All Chapters</option>
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name}
                </option>
              ))}
            </select>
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

        {/* Lesson Card Grid */}
        {loading ? (
          <div className="rounded-xl border border-border bg-white p-12 text-center text-sm text-muted-foreground">
            Loading lessons...
          </div>
        ) : lessons.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-white p-12 text-center space-y-2">
            <BookOpen className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">No lessons found for this filter</p>
            <p className="text-xs text-muted-foreground">
              Choose another Standard or Chapter to view verified English Mathematics lessons.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
            {lessons.map((lesson, idx) => {
              const thumb = lesson.thumbnailUrl ?? `/images/lesson-${(idx % 3) + 1}.png`;
              return (
                <article
                  key={lesson.id}
                  className="rounded-xl border border-border bg-white shadow-sm overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-video bg-slate-100 overflow-hidden">
                    <img
                      src={thumb}
                      alt={lesson.title}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-900/80 px-2 py-0.5 text-xs font-medium text-white">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatDuration(lesson.durationSeconds)}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                          Std {lesson.standardNumber} &bull; English
                        </span>
                        {lesson.isTeacherVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Verified
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            Pending Verification
                          </span>
                        )}
                      </div>

                      <h2 className="text-base font-semibold text-foreground leading-snug">
                        {lesson.title}
                      </h2>
                      {lesson.chapter && (
                        <p className="text-xs font-medium text-primary">{lesson.chapter.name}</p>
                      )}
                      {lesson.summary && (
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {lesson.summary}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setPlayingLesson(lesson)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-blue-900"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Play Lesson</span>
                      </button>

                      <button
                        type="button"
                        disabled={!lesson.isTeacherVerified}
                        onClick={() => void handleOpenTvPairing(lesson)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 text-xs font-semibold text-foreground hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Tv className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        <span>Display on TV</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Play Lesson Modal */}
      {playingLesson && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-3xl rounded-xl border border-border bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-foreground">{playingLesson.title}</h2>
                <p className="text-xs text-muted-foreground">
                  Std {playingLesson.standardNumber} &bull; English &bull;{" "}
                  {formatDuration(playingLesson.durationSeconds)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlayingLesson(null)}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Close lesson player"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <video
              controls
              poster={playingLesson.thumbnailUrl ?? undefined}
              src={playingLesson.videoUrl}
              className="w-full aspect-video rounded-lg bg-slate-950"
            />
            {playingLesson.summary && (
              <p className="text-sm text-muted-foreground">{playingLesson.summary}</p>
            )}
          </div>
        </div>
      )}

      {/* Classroom Display (TV) Pairing QR Modal */}
      {pairingLesson && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-white p-6 shadow-xl space-y-4 text-center">
            <div className="flex items-start justify-between gap-4 text-left">
              <div>
                <h2 className="text-lg font-semibold text-foreground">Display on Classroom TV</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{pairingLesson.title}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPairingLesson(null);
                  setPairing(null);
                }}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Close TV pairing modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {pairingBusy || !pairing ? (
              <p className="py-10 text-sm text-muted-foreground">Generating expiring QR token...</p>
            ) : (
              <>
                <div className="mx-auto w-fit rounded-xl border border-border bg-white p-3 shadow-sm">
                  <img
                    src={pairing.qrDataUrl}
                    alt="Classroom TV pairing QR code"
                    className="h-52 w-52"
                  />
                </div>

                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Expires in {secondsLeft !== null ? formatDuration(secondsLeft) : `${pairing.ttlMinutes}:00`}
                  </span>
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left">
                  <span className="flex-1 truncate font-mono text-[11px] text-foreground">
                    {pairing.displayUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="shrink-0 inline-flex items-center gap-1 rounded-md bg-white border border-border px-2 py-1 text-xs font-semibold text-foreground hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>

                <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>Read-only lesson media only &bull; Zero access to student records or answer keys</span>
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
