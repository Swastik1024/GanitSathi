"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  LayoutDashboard,
  BookOpen,
  Users,
  FileCheck2,
  Settings,
  LogOut,
  Plus,
  Upload,
  UserPlus,
  GraduationCap,
  CheckCircle2,
  X,
  BarChart3,
  PlaySquare,
  ScanLine,
} from "lucide-react";
import {
  apiFetch,
  ApiError,
  type AuthSessionResponse,
  type ClassSectionItem,
  type DashboardStatsResponse,
} from "@/lib/api";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, active: true },
  { id: "classes", label: "Classes", icon: BookOpen, active: false },
  { id: "students", label: "Students", icon: Users, active: false },
  { id: "lessons", label: "Maths Lessons", icon: PlaySquare, active: false },
  { id: "exams", label: "Exams & OMR", icon: FileCheck2, active: false },
  { id: "omr-review", label: "Manual Review", icon: ScanLine, active: false },
  { id: "results", label: "Results & Analytics", icon: BarChart3, active: false },
  { id: "settings", label: "Settings & Audit", icon: Settings, active: false },
] as const;

export default function DashboardPage() {
  const router = useRouter();
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [stats, setStats] = useState<DashboardStatsResponse | null>(null);
  const [classSections, setClassSections] = useState<ClassSectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Class modal state
  const [showAddClass, setShowAddClass] = useState(false);
  const [standardNumber, setStandardNumber] = useState("10");
  const [division, setDivision] = useState("");
  const [addingClass, setAddingClass] = useState(false);
  const [addClassError, setAddClassError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const [me, dashboardStats, sections] = await Promise.all([
        apiFetch<AuthSessionResponse>("/auth/me"),
        apiFetch<DashboardStatsResponse>("/institution/dashboard"),
        apiFetch<{ classSections: ClassSectionItem[] }>("/class-sections"),
      ]);
      setSession(me);
      setStats(dashboardStats);
      setClassSections(sections.classSections);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load dashboard data.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleLogout() {
    try {
      await apiFetch<{ ok: boolean }>("/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
    }
  }

  async function handleAddClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddClassError(null);
    setAddingClass(true);

    try {
      await apiFetch("/class-sections", {
        method: "POST",
        body: JSON.stringify({
          standardNumber: Number(standardNumber),
          division: division.trim().toUpperCase(),
        }),
      });
      setShowAddClass(false);
      setDivision("");
      setNotice(`Added Class Std ${standardNumber} - ${division.trim().toUpperCase()}.`);
      await loadDashboard();
    } catch (err) {
      setAddClassError(err instanceof Error ? err.message : "Could not create class section.");
    } finally {
      setAddingClass(false);
    }
  }

  const statCards = [
    {
      label: "Total Students",
      value: stats?.totalStudents ?? 0,
      icon: GraduationCap,
      accent: "bg-blue-50 text-primary",
    },
    {
      label: "Faculty",
      value: stats?.totalFaculty ?? 0,
      icon: Users,
      accent: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Active Classes",
      value: stats?.activeClasses ?? 0,
      icon: BookOpen,
      accent: "bg-indigo-50 text-indigo-700",
    },
    {
      label: "Exams Held",
      value: stats?.examsHeld ?? 0,
      icon: FileCheck2,
      accent: "bg-amber-50 text-amber-700",
    },
  ];

  const isAdmin = session?.role === "INSTITUTION_ADMIN";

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

          <nav aria-label="Main navigation" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === "classes") {
                      router.push("/dashboard/classes");
                    } else if (item.id === "students") {
                      router.push("/dashboard/students");
                    } else if (item.id === "lessons") {
                      router.push("/faculty/lessons");
                    } else if (item.id === "exams") {
                      router.push("/faculty/exams");
                    } else if (item.id === "omr-review") {
                      router.push("/faculty/omr-review");
                    } else if (item.id === "results") {
                      router.push("/faculty/results");
                    } else if (item.id === "settings") {
                      router.push("/dashboard/settings");
                    }
                  }}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    item.active
                      ? "bg-blue-50 text-primary"
                      : "text-muted-foreground hover:bg-card hover:text-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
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
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-6 lg:p-8 space-y-6">
        {/* Top Greeting */}
        <header className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              {session ? `Welcome, ${session.user.name}` : "Institution Dashboard"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {session
                ? `${session.institution.institutionName} (${session.institution.institutionCode})`
                : "Loading school workspace..."}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 w-fit">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Staff Portal
          </span>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-primary">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="ml-4 text-primary hover:text-blue-900"
              aria-label="Dismiss notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* 4 Stat Cards */}
        <section
          aria-label="Institution overview"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-xl border border-border bg-white p-5 shadow-sm flex items-center justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{card.label}</p>
                  <p className="mt-1.5 text-3xl font-bold text-foreground">
                    {loading ? "—" : card.value}
                  </p>
                </div>
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.accent}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </section>

        {/* Quick Actions */}
        <section className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!isAdmin}
            onClick={() => {
              setAddClassError(null);
              setShowAddClass(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>+ Add Class</span>
          </button>

          <button
            type="button"
            onClick={() => setNotice("CSV student import will be enabled in the next step.")}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-slate-50"
          >
            <Upload className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>+ Import Students</span>
          </button>

          <button
            type="button"
            onClick={() => setNotice("Faculty onboarding will be enabled in the next step.")}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-slate-50"
          >
            <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>+ Add Faculty</span>
          </button>
        </section>

        {/* Clean Classes / Divisions Table */}
        <section className="rounded-xl border border-border bg-white shadow-sm overflow-hidden">
          <div className="border-b border-border px-6 py-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-foreground">Classes &amp; Divisions</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Scoped to your active school institution
              </p>
            </div>
            <span className="text-xs font-medium text-muted-foreground">
              {classSections.length} {classSections.length === 1 ? "class" : "classes"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-card text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-6 py-3">Class</th>
                  <th className="px-6 py-3">Academic Year</th>
                  <th className="px-6 py-3">Students</th>
                  <th className="px-6 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-muted-foreground">
                      Loading classes...
                    </td>
                  </tr>
                ) : classSections.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-muted-foreground">
                      No classes found yet. Use &ldquo;+ Add Class&rdquo; to create your first
                      division.
                    </td>
                  </tr>
                ) : (
                  classSections.map((section) => (
                    <tr key={section.id} className="hover:bg-card/60">
                      <td className="px-6 py-4 font-medium text-foreground">
                        Std {section.standardNumber} &ndash; Division {section.division}
                      </td>
                      <td className="px-6 py-4 text-muted-foreground">
                        {section.academicYear.label}
                      </td>
                      <td className="px-6 py-4 text-foreground font-medium">
                        {section.studentCount}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            section.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {section.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Add Class Modal */}
      {showAddClass && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-class-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-white p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="add-class-title" className="text-lg font-semibold text-foreground">
                Add Class / Division
              </h2>
              <button
                type="button"
                onClick={() => setShowAddClass(false)}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {addClassError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {addClassError}
              </div>
            )}

            <form onSubmit={handleAddClass} className="space-y-4">
              <div>
                <label
                  htmlFor="standardNumber"
                  className="block text-sm font-medium text-foreground mb-1"
                >
                  Standard (1&ndash;10)
                </label>
                <select
                  id="standardNumber"
                  value={standardNumber}
                  onChange={(e) => setStandardNumber(e.target.value)}
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground focus:border-primary-accent focus:outline-none focus:ring-2 focus:ring-primary-accent/20"
                >
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((std) => (
                    <option key={std} value={std}>
                      Standard {std}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="division"
                  className="block text-sm font-medium text-foreground mb-1"
                >
                  Division
                </label>
                <input
                  id="division"
                  type="text"
                  required
                  maxLength={5}
                  value={division}
                  onChange={(e) => setDivision(e.target.value)}
                  placeholder="e.g. A or B"
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground focus:border-primary-accent focus:outline-none focus:ring-2 focus:ring-primary-accent/20"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddClass(false)}
                  className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-foreground hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingClass}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  {addingClass ? "Saving..." : "Save Class"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
