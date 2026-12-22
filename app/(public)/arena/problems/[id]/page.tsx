import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock, Code2, ShieldCheck } from "lucide-react";
import { arenaCodePointsForDifficulty, arenaProblemPublicView } from "@/lib/arenaCode";
import { loadArenaCodeProblemById, loadArenaProblemSamples } from "@/lib/arenaCodeStore";
import { GYM_DIFFICULTY_LABELS } from "@/lib/gym";

export const metadata: Metadata = {
  title: "Code problem - Radar Arena - ContestRadar",
  description: "Owned ContestRadar code problem statement, samples, constraints, and starter code.",
};

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export default async function ArenaProblemDetailPage({ params }: PageProps) {
  const { id } = await params;
  let problem = null;
  try {
    const record = await loadArenaCodeProblemById(String(id ?? ""));
    if (record && record.active) {
      const samples = await loadArenaProblemSamples([record.id]);
      problem = arenaProblemPublicView(record, {
        points: arenaCodePointsForDifficulty(record.difficulty),
        position: 0,
        samples: samples.get(record.id) ?? [],
      });
    }
  } catch (error) {
    console.error(
      "[arena/problem detail] load failed:",
      error instanceof Error ? error.message : error
    );
  }

  if (!problem) {
    return (
      <div className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:px-8">
        <div className="panel p-8 text-center">
          <Code2 className="mx-auto h-6 w-6 text-signal" aria-hidden="true" />
          <h1 className="display mt-4 text-3xl font-bold tracking-[-0.04em]">Problem not found.</h1>
          <p className="mt-2 text-sm text-muted">This owned problem may have been retired.</p>
          <Link href="/arena/problems" className="btn btn-outline btn-sm mt-5">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to archive
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 py-9 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/arena/problems" className="btn btn-ghost btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Problem archive
        </Link>
        <Link href="/arena#host-contest" className="btn btn-signal btn-sm">
          Host a contest with this problem
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
      <article className="panel mt-4 overflow-hidden">
        <div className="border-b border-line p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip border-signal/40 text-signal">+{problem.points} pts</span>
            <span className="chip">{GYM_DIFFICULTY_LABELS[problem.difficulty]}</span>
            <span className="chip">{problem.topic}</span>
            <span className="chip">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {problem.timeLimitMs} ms
            </span>
            <span className="chip">{problem.memoryLimitMb} MB</span>
          </div>
          <h1 className="display mt-3 text-3xl font-bold tracking-[-0.045em] sm:text-4xl">
            {problem.title}
          </h1>
          <p className="mono mt-1.5 text-[10px] text-muted">{problem.id}</p>
        </div>
        <div className="space-y-5 p-5 sm:p-6">
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Problem statement</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{problem.statement}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <p className="eyebrow">Input</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{problem.inputFormat}</p>
              </div>
              <div>
                <p className="eyebrow">Output</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{problem.outputFormat}</p>
              </div>
            </div>
            <div className="mt-3">
              <p className="eyebrow">Constraints</p>
              <p className="mono mt-1 text-[11px] leading-relaxed text-muted">{problem.constraints}</p>
            </div>
          </div>
          <section>
            <p className="eyebrow">Public samples</p>
            <div className="mt-2 space-y-2">
              {problem.samples.map((sample, index) => (
                <div key={`detail-sample-${index}`} className="grid gap-2 rounded-xl border border-line bg-panel-2 p-3 sm:grid-cols-2">
                  <div>
                    <p className="mono text-[10px] text-muted">Input {index + 1}</p>
                    <pre className="mono mt-1 overflow-x-auto rounded-lg border border-line bg-panel p-2.5 text-[11px]">{sample.input}</pre>
                  </div>
                  <div>
                    <p className="mono text-[10px] text-muted">Output {index + 1}</p>
                    <pre className="mono mt-1 overflow-x-auto rounded-lg border border-line bg-panel p-2.5 text-[11px]">{sample.output}</pre>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section>
            <p className="eyebrow">Starter code</p>
            <div className="mt-2 grid gap-3 lg:grid-cols-3">
              {Object.entries(problem.starterCode).map(([language, code]) => (
                <div key={language} className="min-w-0 rounded-xl border border-line bg-[#282c34] p-3">
                  <p className="mono text-[10px] uppercase tracking-wider text-emerald-400">{language}</p>
                  <pre className="mono mt-2 overflow-x-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed text-[#d7dae0]">{code}</pre>
                </div>
              ))}
            </div>
          </section>
          <p className="flex items-start gap-2 rounded-xl border border-line bg-panel-2 p-3.5 text-[11px] leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
            Hidden tests, expected outputs, and reference solutions stay server-side. Problems are
            judged in a network-isolated Docker sandbox in Arena Studio contests.
          </p>
        </div>
      </article>
    </div>
  );
}
