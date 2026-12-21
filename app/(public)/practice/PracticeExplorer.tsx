"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Boxes,
  ChevronDown,
  ChevronUp,
  ListChecks,
  RotateCcw,
  Route,
  Search,
  Terminal,
} from "lucide-react";
import {
  PRACTICE_PROGRESS_STORAGE_KEY,
  parsePracticeProgress,
  practiceSetProgress,
  practiceSetTitle,
  type PracticeSet,
  type PracticeTier,
} from "@/lib/practiceSets";

interface Resource {
  name: string;
  url: string;
}

interface LearningPath {
  id: number;
  title: string;
  description: string;
  duration: string;
  level: string;
  topics: string[];
}

interface TopicModule {
  id: number;
  title: string;
  description: string;
  topics: string[];
  difficulty: string;
  resources: Resource[];
}

interface PracticePlatform {
  name: string;
  description: string;
  url: string;
  level: string;
  specialties: string[];
}

type Tab = "sets" | "paths" | "reference" | "platforms";

const TABS: Array<{ id: Tab; label: string; icon: typeof Route }> = [
  { id: "sets", label: "Practice sets", icon: ListChecks },
  { id: "paths", label: "Tracks", icon: Route },
  { id: "reference", label: "Reference", icon: Boxes },
  { id: "platforms", label: "Platforms", icon: BookOpen },
];

const TIER_FILTERS: Array<{ id: "all" | PracticeTier; label: string }> = [
  { id: "all", label: "All sets" },
  { id: "core", label: "Core" },
  { id: "advanced", label: "Advanced" },
];

const PROGRESS_EVENT = "contestradar:practice-progress-updated";

function subscribeProgress(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(PROGRESS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(PROGRESS_EVENT, callback);
  };
}

function getProgressSnapshot(): string {
  try {
    return window.localStorage.getItem(PRACTICE_PROGRESS_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function getServerProgressSnapshot(): string {
  return "";
}

function notifyProgressChanged(): void {
  window.dispatchEvent(new Event(PROGRESS_EVENT));
}

function difficultyClass(value: string): string {
  const normalized = value.toLowerCase();
  if (normalized.includes("hard")) return "text-[var(--signal)]";
  if (normalized.includes("medium")) return "text-[var(--cyan)]";
  return "text-[var(--muted)]";
}

function platformBadgeClass(platformKey: string): string {
  switch (platformKey) {
    case "codeforces":
      return "border-[var(--cyan)]/40 text-[var(--cyan)]";
    case "cses":
      return "border-[var(--signal)]/40 text-[var(--signal)]";
    case "atcoder":
      return "border-[var(--ink)]/25 text-ink";
    default:
      return "border-line text-muted";
  }
}

function SetCard({
  set,
  completedIds,
  open,
  onToggleOpen,
  onToggleProblem,
}: {
  set: PracticeSet;
  completedIds: ReadonlySet<string>;
  open: boolean;
  onToggleOpen: () => void;
  onToggleProblem: (problemId: string) => void;
}) {
  const solved = practiceSetProgress(set, completedIds);
  const total = set.problems.length;
  const complete = solved === total;
  const percent = total > 0 ? Math.round((solved / total) * 100) : 0;
  const panelId = `practice-set-panel-${set.id}`;

  return (
    <article id={`set-${set.id}`} className="panel scroll-mt-24 overflow-hidden">
      <div className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
                {String(set.order).padStart(2, "0")}
              </span>
              <span
                className={`chip px-2 py-0.5 text-[10px] uppercase tracking-wider ${
                  set.tier === "advanced"
                    ? "border-[var(--signal)]/40 text-[var(--signal)]"
                    : "border-[var(--cyan)]/40 text-[var(--cyan)]"
                }`}
              >
                {set.tier}
              </span>
              <span className="mono text-[10px] uppercase tracking-wider text-muted">
                Target {set.targetRating} · {set.estimatedHours}
              </span>
              {complete && (
                <span className="chip px-2 py-0.5 text-[10px] text-signal">Complete</span>
              )}
            </div>

            <h3 className="display mt-3 text-xl font-semibold tracking-tight sm:text-2xl">
              {set.title}
            </h3>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">{set.summary}</p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {set.topics.map((topic) => (
                <span key={topic} className="chip">
                  {topic}
                </span>
              ))}
            </div>

            {set.prerequisites.length > 0 && (
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                <span className="font-semibold uppercase tracking-wider text-ink/80">
                  Prerequisites:
                </span>{" "}
                {set.prerequisites.map(practiceSetTitle).join(" · ")}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleOpen}
            aria-expanded={open}
            aria-controls={panelId}
            className="btn btn-outline btn-sm shrink-0"
          >
            {open ? "Hide problems" : complete ? "Review set" : "Open problem set"}
            {open ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-label={`${set.title} progress`}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={solved}
          >
            <div
              className="h-full rounded-full bg-signal transition-[width]"
              style={{ width: `${percent}%` }}
            />
          </div>
          <span className="mono text-[10px] tabular-nums text-muted">
            {solved}/{total} solved
          </span>
        </div>
      </div>

      {open && (
        <div id={panelId} className="border-t border-line bg-panel-2/40">
          <ol className="divide-y divide-line">
            {set.problems.map((problem, index) => {
              const done = completedIds.has(problem.id);
              return (
                <li
                  key={problem.id}
                  className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => onToggleProblem(problem.id)}
                      aria-label={`Mark ${problem.title} solved`}
                      className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--signal)]"
                    />
                    <span className="mono mt-1 w-4 shrink-0 text-[10px] text-muted" aria-hidden="true">
                      {index + 1}
                    </span>

                    <div className="min-w-0">
                      <a
                        href={problem.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1.5 text-[14px] font-medium leading-snug hover:text-signal ${
                          done ? "text-muted line-through decoration-line" : "text-ink"
                        }`}
                      >
                        {problem.title}
                        <ArrowUpRight
                          className="h-3 w-3 shrink-0 opacity-60"
                          aria-hidden="true"
                        />
                      </a>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span
                          className={`chip px-2 py-0.5 text-[10px] ${platformBadgeClass(
                            problem.platformKey,
                          )}`}
                        >
                          {problem.platform}
                        </span>
                        <span
                          className={`mono px-1 text-[10px] uppercase tracking-wider ${difficultyClass(
                            problem.difficulty,
                          )}`}
                        >
                          {problem.difficulty}
                        </span>
                        {problem.meta && (
                          <span className="mono text-[10px] uppercase tracking-wider text-muted">
                            {problem.meta}
                          </span>
                        )}
                        {problem.checkpoint && (
                          <span className="chip border-[var(--signal)]/40 px-2 py-0.5 text-[10px] text-[var(--signal)]">
                            Checkpoint
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="mono shrink-0 text-[10px] uppercase tracking-wider text-muted">
                    {done ? "Solved" : "Open ↗"}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-muted">
            Solve in order. If the checkpoint takes longer than roughly double the previous
            problem, revisit the prerequisite set before moving on.
          </p>
        </div>
      )}
    </article>
  );
}

export default function PracticeExplorer({
  sets,
  paths,
  dataStructures,
  algorithms,
  platforms,
}: {
  sets: PracticeSet[];
  paths: LearningPath[];
  dataStructures: TopicModule[];
  algorithms: TopicModule[];
  platforms: PracticePlatform[];
}) {
  const [tab, setTab] = useState<Tab>("sets");
  const [tierFilter, setTierFilter] = useState<"all" | PracticeTier>("all");
  const [query, setQuery] = useState("");
  const [openIds, setOpenIds] = useState<Set<string>>(() =>
    sets.length > 0 ? new Set([sets[0].id]) : new Set(),
  );
  const progressRaw = useSyncExternalStore(
    subscribeProgress,
    getProgressSnapshot,
    getServerProgressSnapshot,
  );
  const completedIds = useMemo(
    () => new Set(parsePracticeProgress(progressRaw)),
    [progressRaw],
  );

  const persistProgress = (ids: string[]) => {
    try {
      window.localStorage.setItem(PRACTICE_PROGRESS_STORAGE_KEY, JSON.stringify(ids));
    } catch {
      // Persisting progress is best-effort.
    }
    notifyProgressChanged();
  };

  const toggleProblem = (problemId: string) => {
    const next = new Set(completedIds);
    if (next.has(problemId)) next.delete(problemId);
    else next.add(problemId);
    persistProgress(Array.from(next));
  };

  const clearProgress = () => {
    if (completedIds.size === 0) return;
    if (typeof window !== "undefined" && !window.confirm("Clear all saved practice progress?")) {
      return;
    }
    persistProgress([]);
  };

  const toggleOpen = (setId: string) => {
    setOpenIds((previous) => {
      const next = new Set(previous);
      if (next.has(setId)) next.delete(setId);
      else next.add(setId);
      return next;
    });
  };

  const totalProblems = useMemo(
    () => sets.reduce((sum, set) => sum + set.problems.length, 0),
    [sets],
  );
  const coreSets = useMemo(() => sets.filter((set) => set.tier === "core"), [sets]);
  const advancedSets = useMemo(() => sets.filter((set) => set.tier === "advanced"), [sets]);
  const coreProblems = useMemo(
    () => coreSets.reduce((sum, set) => sum + set.problems.length, 0),
    [coreSets],
  );
  const advancedProblems = useMemo(
    () => advancedSets.reduce((sum, set) => sum + set.problems.length, 0),
    [advancedSets],
  );
  const coreSolved = useMemo(
    () =>
      coreSets.reduce((sum, set) => sum + practiceSetProgress(set, completedIds), 0),
    [coreSets, completedIds],
  );
  const advancedSolved = useMemo(
    () =>
      advancedSets.reduce((sum, set) => sum + practiceSetProgress(set, completedIds), 0),
    [advancedSets, completedIds],
  );

  const filteredSets = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return sets.filter((set) => {
      if (tierFilter !== "all" && set.tier !== tierFilter) return false;
      if (!normalized) return true;
      const haystack = [
        set.title,
        set.summary,
        set.topics.join(" "),
        set.problems.map((problem) => `${problem.title} ${problem.platform}`).join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalized);
    });
  }, [sets, tierFilter, query]);

  const openTrack = (tier: "core" | "advanced") => {
    setTierFilter(tier);
    setTab("sets");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const solvedPercent = totalProblems > 0 ? Math.round((completedIds.size / totalProblems) * 100) : 0;

  return (
    <div>
      <div className="sticky top-16 z-20 -mx-4 border-b border-line bg-background/95 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex gap-1 overflow-x-auto py-2" role="tablist" aria-label="Practice sections">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-[12px] font-medium transition-colors ${
                  active ? "bg-panel-2 text-ink" : "text-muted hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-6">
        {tab === "sets" && (
          <section aria-label="Practice sets">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="eyebrow">Curated problem sequences</p>
                <h2 className="display mt-2 text-2xl font-semibold tracking-tight">
                  Pick a set, work in order, hit the checkpoint
                </h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-muted">
                Core sets cover what every competitive programmer and interview candidate
                needs. Advanced sets cover Div. 1 / ICPC topics. Progress is saved only in
                this browser.
              </p>
            </div>

            <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-stretch">
              <div className="panel p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="eyebrow">Your progress</p>
                  <span className="mono text-[10px] uppercase tracking-wider text-muted">
                    Saved locally
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="display text-3xl font-semibold tabular-nums">
                    {completedIds.size}
                  </span>
                  <span className="text-sm text-muted">/ {totalProblems} problems solved</span>
                  <span className="mono text-[10px] uppercase tracking-wider text-signal">
                    {solvedPercent}%
                  </span>
                </div>
                <div
                  className="mt-3 h-2 overflow-hidden rounded-full bg-line"
                  role="progressbar"
                  aria-label="Overall practice progress"
                  aria-valuemin={0}
                  aria-valuemax={totalProblems}
                  aria-valuenow={completedIds.size}
                >
                  <div
                    className="h-full rounded-full bg-signal transition-[width]"
                    style={{ width: `${solvedPercent}%` }}
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-muted">
                  <span>
                    Core: <span className="font-medium text-ink">{coreSolved}</span>/
                    {coreProblems}
                  </span>
                  <span>
                    Advanced: <span className="font-medium text-ink">{advancedSolved}</span>/
                    {advancedProblems}
                  </span>
                  <span>
                    Sets complete:{" "}
                    <span className="font-medium text-ink">
                      {sets.filter((set) => practiceSetProgress(set, completedIds) === set.problems.length).length}
                    </span>
                    /{sets.length}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2 lg:w-64">
                <button
                  type="button"
                  onClick={() => {
                    const next =
                      sets.find((set) => practiceSetProgress(set, completedIds) < set.problems.length) ??
                      sets[0];
                    if (!next) return;
                    setTierFilter("all");
                    setQuery("");
                    setOpenIds((previous) => new Set(previous).add(next.id));
                    window.setTimeout(() => {
                      document
                        .getElementById(`set-${next.id}`)
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }, 50);
                  }}
                  className="btn btn-signal btn-sm w-full justify-center"
                >
                  Continue next unsolved set
                </button>
                <button
                  type="button"
                  onClick={clearProgress}
                  disabled={completedIds.size === 0}
                  className="btn btn-outline btn-sm w-full justify-center disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear saved progress
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter practice sets by tier">
                {TIER_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={tierFilter === item.id}
                    onClick={() => setTierFilter(item.id)}
                    className={`rounded-md border px-3 py-1.5 text-[11px] font-medium transition-colors ${
                      tierFilter === item.id
                        ? "border-signal/50 bg-signal/10 text-signal"
                        : "border-line text-muted hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <label htmlFor="practice-set-search" className="sr-only">
                  Search practice sets
                </label>
                <input
                  id="practice-set-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search sets, topics, problems…"
                  className="field py-2 pl-9 text-xs"
                />
              </div>
            </div>

            <p className="mt-3 mono text-[10px] uppercase tracking-wider text-muted">
              Showing {filteredSets.length} of {sets.length} sets · ordered by learning sequence
            </p>

            {filteredSets.length === 0 ? (
              <div className="panel mt-5 px-6 py-10 text-center">
                <p className="text-sm font-medium">No practice sets match that filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setTierFilter("all");
                    setQuery("");
                  }}
                  className="btn btn-outline btn-sm mt-4"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {filteredSets.map((set) => (
                  <SetCard
                    key={set.id}
                    set={set}
                    completedIds={completedIds}
                    open={openIds.has(set.id)}
                    onToggleOpen={() => toggleOpen(set.id)}
                    onToggleProblem={toggleProblem}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "paths" && (
          <section aria-label="Learning tracks">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="eyebrow">Structured routes</p>
                <h2 className="display mt-2 text-2xl font-semibold tracking-tight">
                  Pick a track, then follow its sets in order
                </h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-muted">
                Tracks group the practice sets into a sequence. Start with the core sets, then
                move to the advanced sets once checkpoints feel comfortable.
              </p>
            </div>

            <div className="grid gap-3 pt-5 lg:grid-cols-3">
              {paths.map((path, index) => (
                <article key={path.id} className="panel flex flex-col p-5">
                  <div className="flex items-center justify-between">
                    <span className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
                      0{index + 1}
                    </span>
                    <span className="chip">{path.level}</span>
                  </div>
                  <h3 className="display mt-5 text-xl font-semibold tracking-tight">{path.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{path.description}</p>

                  <div className="mt-5 flex flex-wrap gap-1.5">
                    {path.topics.map((topic) => (
                      <span key={topic} className="chip">
                        {topic}
                      </span>
                    ))}
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-line pt-3">
                    <span className="mono text-[10px] uppercase tracking-wider text-muted">
                      {path.duration}
                    </span>
                    <button
                      type="button"
                      onClick={() => openTrack(path.id === 3 ? "advanced" : "core")}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-signal"
                    >
                      Browse {path.id === 3 ? "advanced" : "core"} sets
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {tab === "reference" && (
          <section aria-label="Reference index">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="eyebrow">Reference index</p>
                <h2 className="display mt-2 text-2xl font-semibold tracking-tight">
                  Topic notes beyond the practice sets
                </h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-muted">
                A lookup index for data structures and algorithms. Practice sets are the
                primary path; use these external references when you need another explanation.
              </p>
            </div>

            {[
              { title: "Data structures", modules: dataStructures, icon: Boxes },
              { title: "Algorithms", modules: algorithms, icon: Terminal },
            ].map((group) => {
              const Icon = group.icon;
              return (
                <div key={group.title} className="pt-6">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Icon className="h-4 w-4 text-signal" aria-hidden="true" />
                    {group.title}
                  </h3>
                  <div className="mt-2 divide-y divide-line">
                    {group.modules.map((module) => (
                      <article
                        key={module.id}
                        className="grid gap-4 py-5 lg:grid-cols-[1fr_260px] lg:gap-8"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-[15px] font-semibold">{module.title}</h4>
                            <span
                              className={`mono text-[10px] uppercase tracking-wider ${difficultyClass(
                                module.difficulty,
                              )}`}
                            >
                              {module.difficulty}
                            </span>
                          </div>
                          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
                            {module.description}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {module.topics.map((topic) => (
                              <span key={topic} className="chip">
                                {topic}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          {module.resources.map((resource) => (
                            <a
                              key={resource.url}
                              href={resource.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group flex items-center justify-between gap-2 border-b border-line/70 py-1.5 text-[12px] text-muted transition-colors hover:text-ink"
                            >
                              {resource.name}
                              <ArrowUpRight
                                className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100"
                                aria-hidden="true"
                              />
                            </a>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {tab === "platforms" && (
          <section aria-label="Practice platforms">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="eyebrow">External practice</p>
                <h2 className="display mt-2 text-2xl font-semibold tracking-tight">
                  Where to solve
                </h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-muted">
                ContestRadar links out. We do not host problems or judge submissions.
              </p>
            </div>

            <div className="divide-y divide-line">
              {platforms.map((platform) => (
                <article
                  key={platform.name}
                  className="grid gap-3 py-5 lg:grid-cols-[180px_1fr_auto] lg:items-start lg:gap-6"
                >
                  <div>
                    <h3 className="text-[14px] font-semibold">{platform.name}</h3>
                    <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                      {platform.level}
                    </p>
                  </div>
                  <div>
                    <p className="max-w-2xl text-sm leading-relaxed text-muted">
                      {platform.description}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {platform.specialties.map((item) => (
                        <span key={item} className="chip">
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                  <a
                    href={platform.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline btn-sm w-fit"
                  >
                    Visit
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
