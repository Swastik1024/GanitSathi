"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Calculator, CheckCircle2, Clock, ShieldCheck, AlertTriangle } from "lucide-react";
import { apiFetch, type PublicDisplayLessonResponse } from "@/lib/api";

export default function ClassroomDisplayPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [data, setData] = useState<PublicDisplayLessonResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    apiFetch<PublicDisplayLessonResponse>(`/display/${encodeURIComponent(token)}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Pairing token is invalid or expired.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (error) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-950 p-6 text-white">
        <div className="max-w-md rounded-xl border border-slate-800 bg-slate-900 p-8 text-center space-y-3">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" aria-hidden="true" />
          <h1 className="text-xl font-semibold">Classroom Display Expired</h1>
          <p className="text-sm text-slate-300">{error}</p>
          <p className="text-xs text-slate-400">
            Ask your teacher to generate a fresh TV pairing QR code from the Maths Lessons Library.
          </p>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
        Connecting to classroom display...
      </main>
    );
  }

  return (
    <main className="min-h-screen flex flex-col bg-slate-950 text-white">
      <header className="flex items-center justify-between border-b border-slate-800 px-8 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Calculator className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-base font-bold leading-tight">{data.lesson.title}</p>
            <p className="text-xs text-slate-300">
              Std {data.lesson.standardNumber}
              {data.lesson.chapterName ? ` • ${data.lesson.chapterName}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-950 border border-emerald-700 px-3 py-1 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            English &bull; Verified
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 border border-slate-700 px-3 py-1 text-xs font-medium text-slate-300">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Read-only Session
          </span>
        </div>
      </header>

      <section className="flex-1 flex flex-col items-center justify-center p-6 lg:p-10">
        <video
          key={data.lesson.videoUrl}
          controls
          autoPlay
          playsInline
          preload="metadata"
          poster={data.lesson.thumbnailUrl ?? undefined}
          className="w-full max-w-6xl aspect-video rounded-2xl border border-slate-800 bg-black shadow-2xl"
        >
          <source
            src={
              data.lesson.videoUrl.startsWith("https://example.org/ganitsathi/")
                ? `/videos/${data.lesson.videoUrl.slice("https://example.org/ganitsathi/".length)}`
                : data.lesson.videoUrl
            }
            type="video/mp4"
          />
          Your browser does not support HTML5 MP4 video playback.
        </video>
        {data.lesson.summary && (
          <p className="mt-5 max-w-3xl text-center text-sm text-slate-300">{data.lesson.summary}</p>
        )}
      </section>

      <footer className="flex items-center justify-center gap-2 border-t border-slate-800 py-3 text-xs text-slate-400">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
        <span>GanitSathi Classroom Display &bull; Lesson media only &bull; Zero student or exam access</span>
      </footer>
    </main>
  );
}
