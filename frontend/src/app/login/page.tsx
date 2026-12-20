"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Calculator, Lock, Mail, ArrowRight, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError, type AuthSessionResponse } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await apiFetch<AuthSessionResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });
      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to reach the GanitSathi server. Please check that the backend is running.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-background">
      {/* Left Classroom Hero Panel */}
      <section className="lg:col-span-7 relative min-h-[320px] lg:min-h-screen bg-primary overflow-hidden flex flex-col justify-between p-8 lg:p-12">
        <img
          src="/images/login-hero.png"
          alt="Indian school teacher with students in a bright mathematics classroom"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-primary/80" />

        {/* Brand Mark */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white shadow-sm">
            <Calculator className="h-6 w-6 text-primary" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-xl font-bold tracking-tight text-white">GanitSathi</span>
            <span className="text-xs font-medium text-blue-100">
              Maharashtra State Board &bull; Standards 1&ndash;10
            </span>
          </div>
        </div>

        {/* Hero Tagline */}
        <div className="relative z-10 max-w-xl py-8 lg:py-0">
          <h1 className="text-3xl lg:text-4xl font-bold leading-tight text-white">
            Focused Mathematics learning &amp; reliable OMR exams for your school.
          </h1>
          <p className="mt-4 text-base text-blue-100 leading-relaxed">
            Manage classes, teach verified English Maths lessons, generate printable A4 OMR
            sheets, and review exam results accurately from one uncluttered staff portal.
          </p>
        </div>

        {/* Security Notice */}
        <div className="relative z-10 flex items-center gap-2 text-xs font-medium text-blue-100">
          <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <span>Authorized school staff only &bull; Role-protected multi-school platform</span>
        </div>
      </section>

      {/* Right Staff Login Card */}
      <section className="lg:col-span-5 flex items-center justify-center bg-card p-6 sm:p-10 lg:p-12">
        <div className="w-full max-w-md rounded-xl border border-border bg-white p-8 shadow-sm">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-foreground">Staff Sign In</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Sign in with your school administrator or faculty account.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-foreground mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@school.edu.in"
                  className="w-full rounded-lg border border-border bg-white pl-10 pr-3.5 py-2.5 text-sm text-foreground placeholder:text-slate-400 focus:border-primary-accent focus:outline-none focus:ring-2 focus:ring-primary-accent/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-foreground mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-border bg-white pl-10 pr-3.5 py-2.5 text-sm text-foreground placeholder:text-slate-400 focus:border-primary-accent focus:outline-none focus:ring-2 focus:ring-primary-accent/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-primary-accent/40 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{submitting ? "Signing in..." : "Sign In"}</span>
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>

          <p className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
            GanitSathi v1.0 is for school staff (<strong className="font-medium">Admin</strong> and{" "}
            <strong className="font-medium">Faculty</strong>). Student accounts and logins are not
            enabled.
          </p>
        </div>
      </section>
    </main>
  );
}
