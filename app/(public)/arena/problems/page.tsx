import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Code2, Layers } from "lucide-react";
import { arenaCodePointsForDifficulty, arenaProblemPublicView } from "@/lib/arenaCode";
import { loadArenaCodeProblems, loadArenaProblemSamples } from "@/lib/arenaCodeStore";
import ProblemArchiveClient from "./ProblemArchiveClient";

export const metadata: Metadata = {
  title: "Code Problem Archive - Radar Arena - ContestRadar",
  description:
    "Browse ContestRadar's owned code problem archive: original statements, samples, constraints, and C++17 / Python 3 / JavaScript support. Host a club contest with any problem.",
};

export const dynamic = "force-dynamic";

export default async function ArenaProblemArchivePage() {
  let problems = [] as ReturnType<typeof arenaProblemPublicView>[];
  try {
    const all = await loadArenaCodeProblems();
    const samples = await loadArenaProblemSamples(all.map((problem) => problem.id));
    problems = all.map((problem, index) =>
      arenaProblemPublicView(problem, {
        points: arenaCodePointsForDifficulty(problem.difficulty),
        position: index,
        samples: samples.get(problem.id) ?? [],
      })
    );
  } catch (error) {
    console.error(
      "[arena/problems page] load failed:",
      error instanceof Error ? error.message : error
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1320px] px-5 py-9 sm:px-8 lg:px-11">
      <Link href="/arena" className="btn btn-ghost btn-sm">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Radar Arena
      </Link>
      <header className="mt-4 border-b border-line pb-7">
        <p className="eyebrow flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
          Owned code archive
        </p>
        <h1 className="display mt-4 text-4xl font-bold leading-[0.95] tracking-[-0.05em] sm:text-5xl">
          Every code problem. <span className="text-signal">Zero borrowed statements.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
          {problems.length} original problems across strings, math, graphs, DP, greedy, binary
          search, and heaps. Every contest runs in Arena Studio with CodeMirror 6, sandboxed
          sample/custom runs, and Docker-judged hidden tests.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <span className="chip">C++17 · Python 3 · JavaScript</span>
          <span className="chip">2 public samples each</span>
          <span className="chip">Hidden tests server-side</span>
          <Link href="/arena" className="btn btn-signal btn-sm">
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            Host a code contest
          </Link>
        </div>
      </header>
      <div className="mt-6">
        <ProblemArchiveClient problems={problems} />
      </div>
    </div>
  );
}
