"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Calculator,
  LayoutDashboard,
  BookOpen,
  Users,
  FileCheck2,
  BarChart3,
  LogOut,
  Plus,
  Search,
  CheckCircle2,
  AlertTriangle,
  X,
} from "lucide-react";
import {
  apiFetch,
  ApiError,
  type AuthSessionResponse,
  type ClassSectionItem,
  type ClassStudentItem,
} from "@/lib/api";

function StudentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialClassParam = searchParams.get("classSectionId") ?? "";

  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [classSections, setClassSections] = useState<ClassSectionItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState(initialClassParam);
  const [students, setStudents] = useState<ClassStudentItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Student modal state
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [studentName, setStudentName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [omrCode, setOmrCode] = useState("");
  const [internalStudentCode, setInternalStudentCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setError(null);
    try {
      const [me, sectionsRes] = await Promise.all([
        apiFetch<AuthSessionResponse>("/auth/me"),
        apiFetch<{ classSections: ClassSectionItem[] }>("/class-sections"),
      ]);
      setSession(me);
      setClassSections(sectionsRes.classSections);
      setSelectedClassId((prev) => {
        if (prev && sectionsRes.classSections.some((s) => s.id === prev)) return prev;
        if (initialClassParam && sectionsRes.classSections.some((s) => s.id === initialClassParam)) {
          return initialClassParam;
        }
        return sectionsRes.classSections[0]?.id ?? "";
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load classes.");
    } finally {
      setLoading(false);
    }
  }, [initialClassParam, router]);

  const loadStudents = useCallback(async (classId: string) => {
    if (!classId) {
      setStudents([]);
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ students: ClassStudentItem[] }>(
        `/class-sections/${classId}/students`,
      );
      setStudents(res.students);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load students.");
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    void loadStudents(selectedClassId);
  }, [selectedClassId, loadStudents]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.omrCode.toLowerCase().includes(q),
    );
  }, [search, students]);

  async function handleAddStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedClassId) return;
    setModalError(null);

    const trimmedRoll = rollNumber.trim();
    if (!/^\d{1,20}$/.test(trimmedRoll)) {
      setModalError("Roll number must be numeric digits only (e.g. 006 or 015).");
      return;
    }

    const trimmedOmr = omrCode.trim() || trimmedRoll;
    if (!/^\d{1,20}$/.test(trimmedOmr)) {
      setModalError("OMR code must be numeric digits only (e.g. 006 or 015).");
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/students", {
        method: "POST",
        body: JSON.stringify({
          studentName: studentName.trim(),
          classSectionId: selectedClassId,
          rollNumber: trimmedRoll,
          omrCode: trimmedOmr,
          ...(internalStudentCode.trim() ? { internalStudentCode: internalStudentCode.trim() } : {}),
        }),
      });
      setShowAddStudent(false);
      setStudentName("");
      setRollNumber("");
      setOmrCode("");
      setInternalStudentCode("");
      setNotice(`Enrolled student with Roll "${trimmedRoll}" (leading zeroes preserved).`);
      await loadStudents(selectedClassId);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not enroll student.");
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

  const canAddStudent = session?.role === "INSTITUTION_ADMIN" || session?.role === "SUPER_ADMIN";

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
              onClick={() => router.push("/dashboard/classes")}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Classes</span>
            </button>
            <button
              type="button"
              className="w-full flex items-center gap-3 rounded-lg bg-blue-50 px-3 py-2.5 text-sm font-medium text-primary"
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
        <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Students</h1>
            <p className="text-sm text-muted-foreground">
              Enrollment records only &mdash; student logins are disabled in GanitSathi v1.0.
            </p>
          </div>
          <button
            type="button"
            disabled={!canAddStudent || !selectedClassId}
            onClick={() => {
              setModalError(null);
              setShowAddStudent(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50 w-fit"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Student</span>
          </button>
        </header>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by Class Section"
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="rounded-lg border border-border bg-white px-3.5 py-2 text-sm text-foreground"
          >
            {classSections.length === 0 && <option value="">No classes available</option>}
            {classSections.map((section) => (
              <option key={section.id} value={section.id}>
                Std {section.standardNumber} &ndash; Division {section.division} ({section.academicYear.label})
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by roll number or name..."
              className="w-full rounded-lg border border-border bg-white pl-9 pr-3 py-2 text-sm text-foreground"
            />
          </div>
        </div>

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

        <section className="rounded-xl border border-border bg-white shadow-sm overflow-hidden">
          <div className="border-b border-border px-6 py-3.5 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Class Roster</h2>
            <span className="text-xs font-medium text-muted-foreground">
              {filteredStudents.length} {filteredStudents.length === 1 ? "student" : "students"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-card text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-6 py-3">Roll No.</th>
                  <th className="px-6 py-3">OMR Code</th>
                  <th className="px-6 py-3">Student Name</th>
                  <th className="px-6 py-3">Internal Code</th>
                  <th className="px-6 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-muted-foreground">
                      Loading students...
                    </td>
                  </tr>
                ) : filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-muted-foreground">
                      No students found in this class.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((student) => (
                    <tr key={student.enrollmentId} className="hover:bg-card/60">
                      <td className="px-6 py-3.5 font-mono font-semibold text-foreground">
                        {student.rollNumber}
                      </td>
                      <td className="px-6 py-3.5 font-mono text-muted-foreground">
                        {student.omrCode}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-foreground">
                        {student.studentName}
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs text-muted-foreground">
                        {student.internalStudentCode ?? "—"}
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            student.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {student.status}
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

      {/* Add Student Modal */}
      {showAddStudent && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-white p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Enroll Student</h2>
              <button type="button" onClick={() => setShowAddStudent(false)} className="text-muted-foreground hover:text-foreground" aria-label="Close modal">
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleAddStudent} className="space-y-4">
              <div>
                <label htmlFor="stu-name" className="block text-sm font-medium text-foreground mb-1">
                  Student Full Name
                </label>
                <input
                  id="stu-name"
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Aarav Kulkarni"
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="stu-roll" className="block text-sm font-medium text-foreground mb-1">
                    Roll Number (VARCHAR)
                  </label>
                  <input
                    id="stu-roll"
                    type="text"
                    required
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="006"
                    className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="stu-omr" className="block text-sm font-medium text-foreground mb-1">
                    OMR Code (Optional)
                  </label>
                  <input
                    id="stu-omr"
                    type="text"
                    value={omrCode}
                    onChange={(e) => setOmrCode(e.target.value)}
                    placeholder="Defaults to roll"
                    className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="stu-code" className="block text-sm font-medium text-foreground mb-1">
                  Internal Student Code (Optional)
                </label>
                <input
                  id="stu-code"
                  type="text"
                  value={internalStudentCode}
                  onChange={(e) => setInternalStudentCode(e.target.value)}
                  placeholder="e.g. PILOT-10A-006"
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm font-mono text-foreground"
                />
              </div>

              <p className="text-[11px] text-muted-foreground">
                Leading zeroes (such as <span className="font-mono">006</span> or <span className="font-mono">015</span>) are preserved as text for OMR bubble matching.
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddStudent(false)}
                  className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-foreground hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  {saving ? "Enrolling..." : "Enroll Student"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function StudentsManagementPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-card text-sm text-muted-foreground">
          Loading students...
        </div>
      }
    >
      <StudentsContent />
    </Suspense>
  );
}
