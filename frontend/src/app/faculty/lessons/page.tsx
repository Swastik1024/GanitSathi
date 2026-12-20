"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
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
  Plus,
  ListChecks,
  HelpCircle,
  Sparkles,
} from "lucide-react";
import {
  apiFetch,
  ApiError,
  type AuthSessionResponse,
  type CurriculumChapter,
  type DisplayPairingResponse,
  type LessonItem,
} from "@/lib/api";

interface PracticeQuestion {
  standard: number;
  chapter: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

const CLASSROOM_PRACTICE_BANK: PracticeQuestion[] = [
  {
    standard: 10,
    chapter: "Linear Equations in Two Variables",
    question: "If 2x + y = 10 and x - y = 2, what is the value of (x, y)?",
    options: ["(4, 2)", "(3, 4)", "(5, 0)", "(2, 6)"],
    correctIndex: 0,
    explanation: "Adding both equations eliminates y: 3x = 12 ⇒ x = 4. Substituting x = 4 into 2x + y = 10 gives y = 2.",
  },
  {
    standard: 10,
    chapter: "Quadratic Equations",
    question: "What is the discriminant Δ = b² - 4ac of x² - 5x + 6 = 0?",
    options: ["0", "1", "25", "-1"],
    correctIndex: 1,
    explanation: "Here a = 1, b = -5, c = 6. So Δ = (-5)² - 4(1)(6) = 25 - 24 = 1 (> 0, two distinct real roots).",
  },
  {
    standard: 10,
    chapter: "Pythagoras Theorem",
    question: "A ladder rests 3 m from a wall and reaches 4 m high. What is the ladder's length?",
    options: ["4.5 m", "5 m", "6 m", "7 m"],
    correctIndex: 1,
    explanation: "By Pythagoras Theorem, c² = 3² + 4² = 9 + 16 = 25, so c = √25 = 5 m.",
  },
  {
    standard: 10,
    chapter: "Arithmetic Progression",
    question: "In the A.P. 3, 7, 11, 15, ..., what is the 10th term (t₁₀)?",
    options: ["35", "39", "43", "40"],
    correctIndex: 1,
    explanation: "First term a = 3, common difference d = 4. t₁₀ = a + 9d = 3 + 9(4) = 39.",
  },
  {
    standard: 9,
    chapter: "Sets",
    question: "If A = {1, 2, 3, 4} and B = {3, 4, 5, 6}, what is A ∩ B?",
    options: ["{1, 2}", "{3, 4}", "{5, 6}", "{1, 2, 3, 4, 5, 6}"],
    correctIndex: 1,
    explanation: "Intersection (∩) contains only the elements common to both Set A and Set B, which are 3 and 4.",
  },
  {
    standard: 8,
    chapter: "Algebra",
    question: "Using (a + b)² = a² + 2ab + b², what is the value of 102²?",
    options: ["10,204", "10,404", "10,004", "10,400"],
    correctIndex: 1,
    explanation: "102² = (100 + 2)² = 10,000 + 2(100)(2) + 4 = 10,000 + 400 + 4 = 10,404.",
  },
];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function resolveVideoSrc(url: string): string {
  const legacyPrefix = "https://example.org/ganitsathi/";
  if (url.startsWith(legacyPrefix)) {
    return `/videos/${url.slice(legacyPrefix.length)}`;
  }
  return url;
}

const LOCAL_VIDEO_CATALOG: LessonItem[] = [
  {
    id: "local-std10-linear",
    title: "Solving Linear Equations by Elimination",
    summary: "Step-by-step English walkthrough of simultaneous linear equations in two variables (2x + y = 10, x - y = 2).",
    standardNumber: 10,
    language: "ENGLISH",
    videoUrl: "/videos/std10-linear-equations.mp4",
    thumbnailUrl: "/images/lesson-1.png",
    durationSeconds: 44,
    isTeacherVerified: true,
    verifiedAt: new Date().toISOString(),
    chapter: { id: "ch-10-1", name: "Linear Equations in Two Variables", part: "Maths 1 — Algebra", chapterNumber: 1 },
  },
  {
    id: "local-std10-quadratic",
    title: "Quadratic Formula & Discriminant Basics",
    summary: "Understanding roots of quadratic equations using Δ = b² - 4ac and the formula method (Maharashtra Board).",
    standardNumber: 10,
    language: "ENGLISH",
    videoUrl: "/videos/std10-quadratic-formula.mp4",
    thumbnailUrl: "/images/lesson-2.png",
    durationSeconds: 48,
    isTeacherVerified: true,
    verifiedAt: new Date().toISOString(),
    chapter: { id: "ch-10-2", name: "Quadratic Equations", part: "Maths 1 — Algebra", chapterNumber: 2 },
  },
  {
    id: "local-std10-pythagoras",
    title: "Pythagoras Theorem Proof & Applications",
    summary: "Visual right-angled triangle proof and worked ladder example for Pythagorean triplets.",
    standardNumber: 10,
    language: "ENGLISH",
    videoUrl: "/videos/std10-pythagoras.mp4",
    thumbnailUrl: "/images/lesson-3.png",
    durationSeconds: 38,
    isTeacherVerified: true,
    verifiedAt: new Date().toISOString(),
    chapter: { id: "ch-10-3", name: "Pythagoras Theorem", part: "Maths 2 — Geometry", chapterNumber: 2 },
  },
  {
    id: "local-std10-ap",
    title: "Arithmetic Progression: nth Term & Formula",
    summary: "Spotting first term (a) and common difference (d) and applying tₙ = a + (n-1)d to find any term.",
    standardNumber: 10,
    language: "ENGLISH",
    videoUrl: "/videos/std10-arithmetic-progression.mp4",
    thumbnailUrl: "/images/lesson-1.png",
    durationSeconds: 42,
    isTeacherVerified: true,
    verifiedAt: new Date().toISOString(),
    chapter: { id: "ch-10-4", name: "Arithmetic Progression", part: "Maths 1 — Algebra", chapterNumber: 3 },
  },
  {
    id: "local-std9-sets",
    title: "Sets, Subsets & Venn Diagrams",
    summary: "Listing form, rule form, union (∪), and intersection (∩) explained visually with Venn diagrams.",
    standardNumber: 9,
    language: "ENGLISH",
    videoUrl: "/videos/std9-sets-venn.mp4",
    thumbnailUrl: "/images/lesson-2.png",
    durationSeconds: 42,
    isTeacherVerified: true,
    verifiedAt: new Date().toISOString(),
    chapter: { id: "ch-9-1", name: "Sets", part: "Algebra", chapterNumber: 1 },
  },
  {
    id: "local-std8-identities",
    title: "Algebraic Identities & Expansion Formulas",
    summary: "Geometric area proof of (a+b)², (a-b)², and (a+b)(a-b) plus mental arithmetic shortcuts like 102².",
    standardNumber: 8,
    language: "ENGLISH",
    videoUrl: "/videos/std8-algebraic-identities.mp4",
    thumbnailUrl: "/images/lesson-3.png",
    durationSeconds: 45,
    isTeacherVerified: true,
    verifiedAt: new Date().toISOString(),
    chapter: { id: "ch-8-3", name: "Algebra", part: "CORE", chapterNumber: 3 },
  },
];

export default function MathsLessonsLibraryPage() {
  const router = useRouter();
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [standardFilter, setStandardFilter] = useState("");
  const [chapterFilter, setChapterFilter] = useState("");
  const [chapters, setChapters] = useState<CurriculumChapter[]>([]);
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Player modal & TV pairing modal state
  const [playingLesson, setPlayingLesson] = useState<LessonItem | null>(null);
  const [pairingLesson, setPairingLesson] = useState<LessonItem | null>(null);
  const [pairing, setPairing] = useState<DisplayPairingResponse | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  // Add Lesson modal state
  const [showAddLesson, setShowAddLesson] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [newStandard, setNewStandard] = useState("10");
  const [newChapterId, setNewChapterId] = useState("");
  const [newVideoUrl, setNewVideoUrl] = useState("/videos/std10-linear-equations.mp4");
  const [newDuration, setNewDuration] = useState("45");
  const [savingLesson, setSavingLesson] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  // Teacher-Led Group Quiz / Topic Practice state (FR-08)
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);
  const [quizCorrectCount, setQuizCorrectCount] = useState(0);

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
      const normalizedFromApi = lessonsRes.lessons.map((l) => ({
        ...l,
        videoUrl: resolveVideoSrc(l.videoUrl),
      }));
      const seenTitles = new Set(normalizedFromApi.map((l) => l.title.toLowerCase()));
      const selectedChapterName = chapterFilter
        ? chaptersRes.chapters.find((c) => c.id === chapterFilter)?.name
        : null;
      const missingLocal = LOCAL_VIDEO_CATALOG.filter((item) => {
        if (seenTitles.has(item.title.toLowerCase())) return false;
        if (standardFilter && String(item.standardNumber) !== standardFilter) return false;
        if (selectedChapterName && item.chapter?.name !== selectedChapterName) return false;
        return true;
      });
      setLessons([...normalizedFromApi, ...missingLocal]);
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

  async function handleAddLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSavingLesson(true);
    try {
      await apiFetch("/lessons", {
        method: "POST",
        body: JSON.stringify({
          title: newTitle.trim(),
          summary: newSummary.trim() || undefined,
          standardNumber: Number(newStandard),
          chapterId: newChapterId || undefined,
          language: "ENGLISH",
          videoUrl: newVideoUrl.trim(),
          durationSeconds: Math.max(10, Number(newDuration) || 45),
        }),
      });
      setShowAddLesson(false);
      setNewTitle("");
      setNewSummary("");
      setNotice("Lesson added! Click 'Verify Lesson' before displaying on Classroom TV.");
      await loadLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add lesson.");
    } finally {
      setSavingLesson(false);
    }
  }

  async function handleVerifyLesson(lessonId: string) {
    setError(null);
    setVerifyingId(lessonId);
    try {
      await apiFetch(`/lessons/${lessonId}/verify`, { method: "POST" });
      setNotice("Lesson verified by Faculty and enabled for Classroom TV display.");
      await loadLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify lesson.");
    } finally {
      setVerifyingId(null);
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

  const selectedChapterObj = chapters.find((ch) => ch.id === chapterFilter) ?? null;
  const visibleChaptersWithTopics = selectedChapterObj
    ? [selectedChapterObj]
    : chapters.filter((ch) => (ch.topics?.length ?? 0) > 0).slice(0, 6);

  const filteredQuiz = standardFilter
    ? CLASSROOM_PRACTICE_BANK.filter((q) => String(q.standard) === standardFilter)
    : CLASSROOM_PRACTICE_BANK;
  const activeQuizPool = filteredQuiz.length > 0 ? filteredQuiz : CLASSROOM_PRACTICE_BANK;
  const currentQuiz = activeQuizPool[quizIndex % activeQuizPool.length]!;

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
        <header className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Maths Lessons &amp; Topics Library</h1>
            <p className="text-sm text-muted-foreground">
              English-only, teacher-verified Mathematics video lessons, syllabus topics (Std 1&ndash;10), and group practice.
            </p>
          </div>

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
              <option value="">All Standards (1&ndash;10)</option>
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
                  Std {ch.standardNumber}: {ch.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setQuizIndex(0);
                setSelectedOption(null);
                setShowExplanation(false);
                setQuizCorrectCount(0);
                setShowQuiz(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-blue-50 px-3 py-2 text-xs font-semibold text-primary hover:bg-blue-100"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Group Practice Quiz</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddLesson(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Lesson</span>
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
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Syllabus Topics Strip (FR-03) */}
        {visibleChaptersWithTopics.length > 0 && (
          <section className="rounded-xl border border-border bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-foreground">
                  Maharashtra State Board Syllabus Topics
                  {standardFilter ? ` — Standard ${standardFilter}` : " (Preview)"}
                </h2>
              </div>
              <span className="text-xs text-muted-foreground">
                {chapters.length} chapters available
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visibleChaptersWithTopics.map((ch) => (
                <div key={ch.id} className="rounded-lg border border-border bg-slate-50/70 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-foreground truncate">
                      Std {ch.standardNumber} &bull; {ch.name}
                    </p>
                    <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      {ch.part}
                    </span>
                  </div>
                  <ul className="space-y-1">
                    {(ch.topics ?? []).map((t) => (
                      <li key={t.id} className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                        <span className="font-mono text-primary">{t.topicNumber}.</span>
                        <span>{t.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Lesson Card Grid */}
        {loading ? (
          <div className="rounded-xl border border-border bg-white p-12 text-center text-sm text-muted-foreground">
            Loading lessons...
          </div>
        ) : lessons.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-white p-12 text-center space-y-2">
            <BookOpen className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">No video lessons for this filter yet</p>
            <p className="text-xs text-muted-foreground">
              Choose &ldquo;All Standards&rdquo; to view all narrated lessons, or click &ldquo;Add Lesson&rdquo; to upload one.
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
                          <button
                            type="button"
                            disabled={verifyingId === lesson.id}
                            onClick={() => void handleVerifyLesson(lesson.id)}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-200"
                          >
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            {verifyingId === lesson.id ? "Verifying..." : "Verify Lesson"}
                          </button>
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
              key={resolveVideoSrc(playingLesson.videoUrl)}
              controls
              autoPlay
              playsInline
              preload="metadata"
              poster={playingLesson.thumbnailUrl ?? undefined}
              className="w-full aspect-video rounded-lg bg-slate-950"
            >
              <source src={resolveVideoSrc(playingLesson.videoUrl)} type="video/mp4" />
              Your browser does not support HTML5 MP4 video playback.
            </video>
            <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
              <span>{playingLesson.summary ?? ""}</span>
              <a
                href={resolveVideoSrc(playingLesson.videoUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs font-semibold text-primary hover:underline"
              >
                Open MP4 directly
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Add Lesson Modal */}
      {showAddLesson && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <form
            onSubmit={(e) => void handleAddLesson(e)}
            className="w-full max-w-lg rounded-xl border border-border bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Add English Maths Lesson</h2>
              <button type="button" onClick={() => setShowAddLesson(false)} aria-label="Close add lesson modal">
                <X className="h-5 w-5 text-muted-foreground" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Lesson Title</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Cramer's Rule Worked Examples"
                  className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">Standard (1–10)</label>
                  <select
                    value={newStandard}
                    onChange={(e) => setNewStandard(e.target.value)}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((s) => (
                      <option key={s} value={s}>Standard {s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">Duration (seconds)</label>
                  <input
                    type="number"
                    min={10}
                    max={14400}
                    required
                    value={newDuration}
                    onChange={(e) => setNewDuration(e.target.value)}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Chapter (optional)</label>
                <select
                  value={newChapterId}
                  onChange={(e) => setNewChapterId(e.target.value)}
                  className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <option value="">Select chapter...</option>
                  {chapters
                    .filter((ch) => String(ch.standardNumber) === newStandard)
                    .map((ch) => (
                      <option key={ch.id} value={ch.id}>{ch.name}</option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Video Path or HTTPS URL</label>
                <input
                  required
                  value={newVideoUrl}
                  onChange={(e) => setNewVideoUrl(e.target.value)}
                  placeholder="/videos/std10-linear-equations.mp4"
                  className="w-full rounded-lg border border-border px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Summary</label>
                <textarea
                  rows={2}
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Short English summary of concepts covered..."
                  className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddLesson(false)}
                className="rounded-lg border border-border px-4 py-2 text-xs font-semibold text-foreground"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingLesson}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
              >
                {savingLesson ? "Saving..." : "Save Lesson"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Teacher-Led Group Practice Quiz Modal (FR-08) */}
      {showQuiz && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-2xl rounded-xl border border-border bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-primary mb-1">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>Teacher-Led Classroom Practice (Formative Only)</span>
                </div>
                <h2 className="text-lg font-bold text-foreground">
                  Std {currentQuiz.standard} &bull; {currentQuiz.chapter}
                </h2>
              </div>
              <button type="button" onClick={() => setShowQuiz(false)} aria-label="Close quiz">
                <X className="h-5 w-5 text-muted-foreground" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-border p-4">
              <p className="text-xs font-semibold text-muted-foreground mb-1">
                Question {(quizIndex % activeQuizPool.length) + 1} of {activeQuizPool.length} &bull; Class Score: {quizCorrectCount}
              </p>
              <p className="text-base font-semibold text-foreground">{currentQuiz.question}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {currentQuiz.options.map((opt, idx) => {
                const isSelected = selectedOption === idx;
                const isCorrect = idx === currentQuiz.correctIndex;
                let style = "border-border bg-white hover:bg-slate-50 text-foreground";
                if (showExplanation) {
                  if (isCorrect) style = "border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold";
                  else if (isSelected) style = "border-red-400 bg-red-50 text-red-800";
                } else if (isSelected) {
                  style = "border-primary bg-blue-50 text-primary font-semibold";
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      if (!showExplanation) setSelectedOption(idx);
                    }}
                    className={`rounded-lg border px-4 py-3 text-left text-sm transition-colors ${style}`}
                  >
                    <span className="font-mono font-bold mr-2">{String.fromCharCode(65 + idx)}.</span>
                    {opt}
                  </button>
                );
              })}
            </div>

            {showExplanation && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                <p className="font-semibold mb-0.5">Step-by-Step Explanation:</p>
                <p>{currentQuiz.explanation}</p>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-muted-foreground">
                Formal exams remain offline printed A4 OMR only.
              </span>
              <div className="flex gap-2">
                {!showExplanation ? (
                  <button
                    type="button"
                    disabled={selectedOption === null}
                    onClick={() => {
                      if (selectedOption === currentQuiz.correctIndex) {
                        setQuizCorrectCount((c) => c + 1);
                      }
                      setShowExplanation(true);
                    }}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
                  >
                    Reveal Answer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setQuizIndex((i) => i + 1);
                      setSelectedOption(null);
                      setShowExplanation(false);
                    }}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900"
                  >
                    Next Question
                  </button>
                )}
              </div>
            </div>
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

                <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Read-only lesson display &bull; Zero student or exam access</span>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
