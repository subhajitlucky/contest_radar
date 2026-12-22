"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Code2, Search } from "lucide-react";
import type { ArenaProblemPublicView } from "@/lib/arenaCode";
import { GYM_DIFFICULTIES, GYM_DIFFICULTY_LABELS } from "@/lib/gym";

export default function ProblemArchiveClient({
  problems,
}: {
  problems: ArenaProblemPublicView[];
}) {
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState("all");
  const [topic, setTopic] = useState("all");
  const topics = useMemo(
    () => Array.from(new Set(problems.map((problem) => problem.topic))).sort(),
    [problems]
  );
  const filtered = problems.filter((problem) => {
    if (difficulty !== "all" && problem.difficulty !== difficulty) return false;
    if (topic !== "all" && problem.topic !== topic) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      problem.title.toLowerCase().includes(q) ||
      problem.topic.toLowerCase().includes(q) ||
      problem.statement.toLowerCase().includes(q) ||
      problem.id.includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="panel flex flex-wrap items-end gap-3 p-4 sm:p-5">
        <label className="min-w-[220px] flex-1">
          <span className="eyebrow">Search problems</span>
          <span className="relative mt-1.5 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Title, topic, statement, or id…"
              className="field pl-9 text-xs"
            />
          </span>
        </label>
        <label>
          <span className="eyebrow">Difficulty</span>
          <select
            className="field mt-1.5 text-xs"
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
          >
            <option value="all">All difficulties</option>
            {GYM_DIFFICULTIES.map((item) => (
              <option key={item} value={item}>
                {GYM_DIFFICULTY_LABELS[item]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="eyebrow">Topic</span>
          <select
            className="field mt-1.5 text-xs"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
          >
            <option value="all">All topics</option>
            {topics.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <span className="chip ml-auto">{filtered.length} of {problems.length} problems</span>
      </div>

      {filtered.length === 0 ? (
        <div className="panel p-8 text-center text-sm text-muted">
          No owned problems match those filters. Try clearing the search or topic.
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {filtered.map((problem) => (
            <li key={problem.id} className="panel flex min-w-0 flex-col p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="chip border-signal/35 text-signal">{GYM_DIFFICULTY_LABELS[problem.difficulty]}</span>
                <span className="chip">{problem.topic}</span>
                <span className="chip">{problem.timeLimitMs} ms</span>
                <span className="chip">{problem.memoryLimitMb} MB</span>
                <span className="chip ml-auto">{problem.samples.length} samples</span>
              </div>
              <h2 className="mt-3 text-base font-semibold tracking-tight">{problem.title}</h2>
              <p className="mono mt-0.5 text-[10px] text-muted">{problem.id}</p>
              <p className="mt-2 line-clamp-3 flex-1 text-xs leading-relaxed text-muted">
                {problem.statement}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link href={`/arena/problems/${problem.id}`} className="btn btn-outline btn-sm">
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                  View problem
                </Link>
                <Link href="/arena#host-contest" className="btn btn-ghost btn-sm">
                  Host with this problem
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
