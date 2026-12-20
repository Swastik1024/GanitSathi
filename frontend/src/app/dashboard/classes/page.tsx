"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  LayoutDashboard,
  BookOpen,
  Users,
  FileCheck2,
  BarChart3,
  LogOut,
  Plus,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  X,
} from "lucide-react";
import {
  apiFetch,
  ApiError,
  type AuthSessionResponse,
  type ClassSectionItem,
} from "@/lib/api";

export default function ClassesManagementPage() {
  const router = useRouter();
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [classSections, setClassSections] = useState<ClassSectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showAddClass, setShowAddClass] = useState(false);
  const [standardNumber, setStandardNumber] = useState("10");
  const [division, setDivision] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    setError(null);
    try {
      const [me, sectionsRes] = await Promise.all([
        apiFetch<AuthSessionResponse>("/auth/me"),
        apiFetch<{ classSections: ClassSectionItem[] }>("/class-sections"),
      ]);
      setSession(me);
      setClassSections(sectionsRes.classSections);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load classes.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  async function handleAddClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);
    setSaving(true);
    try {
      const div = division.trim().toUpperCase();
      await apiFetch("/class-sections", {
        method: "POST",
        body: JSON.stringify({
          standardNumber: Number(standardNumber),
          division: div,
        }),
      });
      setShowAddClass(false);
      setDivision("");
      setNotice(`Created Class Std ${standardNumber} – Division ${div}.`);
      await loadClasses();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not create class section.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    try {
      await apiFetch<{ ok: boolean }>("/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
    }
  }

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
              <span>Classes</span>
            </button>
            <button
              type="button"
              onClick={() => router.push("/dashboard/students")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Students</span>
            </button>
            <button
              type="button"
              onClick={() => router.push("/faculty/exams")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Exams</span>
            </button>
            <button
              type="button"
              onClick={() => router.push("/faculty/results")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Results</span>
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
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Classes &amp; Divisions</h1>
            <p className="text-sm text-muted-foreground">
              {session
                ? `${session.institution.institutionName} (${session.institution.institutionCode})`
                : "Manage Standards 1–10 and divisions for your school"}
            </p>
          </div>
          <button
            type="button"
            disabled={!isAdmin}
            onClick={() => {
              setModalError(null);
              setShowAddClass(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50 w-fit"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Class</span>
          </button>
        </header>

        {error && (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {notice}
            </span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!isAdmin && session && (
          <p className="text-xs text-muted-foreground">
            Viewing in read-only mode. Only <strong className="font-medium">INSTITUTION_ADMIN</strong> accounts can create new classes.
          </p>
        )}

        <section className="rounded-xl border border-border bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-card text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-6 py-3">Class &amp; Division</th>
                  <th className="px-6 py-3">Academic Year</th>
                  <th className="px-6 py-3">Active Students</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Roster</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-muted-foreground">
                      Loading classes...
                    </td>
                  </tr>
                ) : classSections.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-muted-foreground">
                      No classes created yet. Click &ldquo;Add Class&rdquo; to create your first division.
                    </td>
                  </tr>
                ) : (
                  classSections.map((section) => (
                    <tr key={section.id} className="hover:bg-card/60">
                      <td className="px-6 py-4 font-semibold text-foreground">
                        Std {section.standardNumber} &ndash; Division {section.division}
                      </td>
                      <td className="px-6 py-4 text-muted-foreground">{section.academicYear.label}</td>
                      <td className="px-6 py-4 font-medium text-foreground">{section.studentCount}</td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            section.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {section.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => router.push(`/dashboard/students?classSectionId=${section.id}`)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-primary hover:bg-blue-50"
                        >
                          <span>View Students</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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

      {/* Add Class Modal */}
      {showAddClass && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-white p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Add Class / Division</h2>
              <button type="button" onClick={() => setShowAddClass(false)} className="text-muted-foreground hover:text-foreground" aria-label="Close modal">
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleAddClass} className="space-y-4">
              <div>
                <label htmlFor="cls-std" className="block text-sm font-medium text-foreground mb-1">
                  Standard (1&ndash;10)
                </label>
                <select
                  id="cls-std"
                  value={standardNumber}
                  onChange={(e) => setStandardNumber(e.target.value)}
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
                >
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((std) => (
                    <option key={std} value={std}>
                      Standard {std}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cls-div" className="block text-sm font-medium text-foreground mb-1">
                  Division
                </label>
                <input
                  id="cls-div"
                  type="text"
                  required
                  maxLength={5}
                  value={division}
                  onChange={(e) => setDivision(e.target.value)}
                  placeholder="e.g. A or B"
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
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
                  disabled={saving}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Class"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
