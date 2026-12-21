"use client";

import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Clock,
  Code2,
  LoaderCircle,
  RotateCcw,
  XCircle,
} from "lucide-react";
import {
  GYM_DIFFICULTY_LABELS,
  GYM_KIND_LABELS,
  type GymKind,
  type GymDifficulty,
} from "@/lib/gym";

export interface ArenaExercise {
  id: string;
  title: string;
  kind: GymKind;
  difficulty: GymDifficulty;
  topic: string;
  prompt: string;
  code: string | null;
  language: string | null;
  responseMode: "choice" | "text";
  options: string[];
  estimatedSeconds: number;
  points: number;
  position: number;
}

export default function ArenaExerciseRunner({
  exercise,
  slug,
  live,
  joined,
  solved,
  onSubmitted,
}: {
  exercise: ArenaExercise | null;
  slug: string;
  live: boolean;
  joined: boolean;
  solved: boolean;
  onSubmitted: (input: { exerciseId: string; correct: boolean }) => void;
}) {
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [textAnswer, setTextAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ correct: boolean } | null>(null);
  const [error, setError] = useState("");

  if (!exercise) {
    return (
      <section className="panel flex min-h-[260px] flex-col items-center justify-center p-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-panel-2 text-signal">
          <Code2 className="h-4 w-4" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-base font-semibold tracking-tight">Contest desk</h2>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted">
          Pick an exercise from the contest list when the round is live and you have joined.
          Answers are checked on the server; hints and explanations stay hidden for fairness.
        </p>
      </section>
    );
  }

  if (!joined) {
    return (
      <section className="panel p-5" aria-labelledby="arena-runner-heading">
        <p className="eyebrow">Contest desk</p>
        <h2 id="arena-runner-heading" className="mt-1.5 text-base font-semibold">
          {exercise.title}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Join this contest to submit answers. You can still read the exercise list while signed
          out or before joining.
        </p>
      </section>
    );
  }

  if (!live && !solved) {
    return (
      <section className="panel p-5" aria-labelledby="arena-runner-heading">
        <p className="eyebrow">Contest desk</p>
        <h2 id="arena-runner-heading" className="mt-1.5 text-base font-semibold">
          {exercise.title}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          This contest is not live right now. Submissions open during the contest window and close
          when it ends.
        </p>
      </section>
    );
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (exercise.responseMode === "choice") {
      if (selectedOption === null) {
        setError("Choose one option first.");
        return;
      }
    } else if (!textAnswer.trim()) {
      setError("Type your answer first.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(`/api/arena/contests/${encodeURIComponent(slug)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseId: exercise.id,
          response:
            exercise.responseMode === "choice" ? String(selectedOption) : textAnswer,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        correct?: boolean;
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not submit your answer.");
      }
      const next = { correct: Boolean(payload.correct) };
      setResult(next);
      onSubmitted({ exerciseId: exercise.id, correct: next.correct });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not submit your answer.");
    } finally {
      setSubmitting(false);
    }
  };

  const locked = result !== null;

  return (
    <section className="panel overflow-hidden" aria-labelledby="arena-runner-heading">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-2">
            <Code2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Contest desk
          </p>
          <h2 id="arena-runner-heading" className="mt-1.5 text-base font-semibold tracking-tight">
            {exercise.title}
          </h2>
        </div>
        <span className="chip shrink-0 border-signal/40 text-signal">+{exercise.points} pts</span>
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-1.5">
          <span className="chip">{GYM_KIND_LABELS[exercise.kind]}</span>
          <span className="chip">{GYM_DIFFICULTY_LABELS[exercise.difficulty]}</span>
          <span className="chip">{exercise.topic}</span>
        </div>

        {solved ? (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Solved in this contest · +{exercise.points} points
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Only your first correct submission counts toward score and time. Answers and
              explanations stay hidden for fairness.
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm leading-relaxed">{exercise.prompt}</p>
            {exercise.code && (
              <pre className="mono overflow-x-auto rounded-xl border border-line bg-panel-2 p-4 text-[12px] leading-relaxed text-ink">
                <code>{exercise.code}</code>
              </pre>
            )}

            <form onSubmit={submit} className="space-y-3">
              {exercise.responseMode === "choice" ? (
                <fieldset className="space-y-2" disabled={locked || submitting}>
                  <legend className="eyebrow mb-1.5">Choose your answer</legend>
                  {exercise.options.map((option, index) => {
                    const selected = selectedOption === index;
                    return (
                      <button
                        key={`${exercise.id}-opt-${index}`}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setSelectedOption(index)}
                        className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-xs leading-relaxed transition-colors ${
                          selected
                            ? "border-signal/60 bg-signal/10 text-ink"
                            : "border-line bg-panel-2 text-muted hover:border-ink/30 hover:text-ink"
                        } ${locked ? "cursor-default opacity-80" : ""}`}
                      >
                        <span
                          className={`mono mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                            selected ? "border-signal text-signal" : "border-line"
                          }`}
                          aria-hidden="true"
                        >
                          {String.fromCharCode(65 + index)}
                        </span>
                        <span>{option}</span>
                      </button>
                    );
                  })}
                </fieldset>
              ) : (
                <label className="block">
                  <span className="eyebrow">Your answer</span>
                  <input
                    className="field mt-1.5"
                    value={textAnswer}
                    onChange={(event) => setTextAnswer(event.target.value)}
                    placeholder="Type the exact answer"
                    disabled={locked || submitting}
                    autoComplete="off"
                  />
                </label>
              )}

              {error && (
                <p role="alert" className="border-l-2 border-hot pl-3 text-xs leading-relaxed text-hot">
                  {error}
                </p>
              )}

              {!result && (
                <button type="submit" className="btn btn-signal btn-sm" disabled={submitting || !live}>
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  Submit answer
                </button>
              )}
            </form>

            {result && (
              <div
                role="status"
                className={`rounded-xl border p-4 ${
                  result.correct
                    ? "border-emerald-500/40 bg-emerald-500/10"
                    : "border-amber-500/40 bg-amber-500/10"
                }`}
              >
                <div className="flex items-start gap-2">
                  {result.correct ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  )}
                  <div>
                    <p className="text-sm font-semibold">
                      {result.correct ? "Accepted!" : "Wrong answer."}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {result.correct
                        ? "First correct submission recorded. Leaderboard will update shortly."
                        : "No score change, but this adds a 60-second tie-break penalty. Try again."}
                    </p>
                    {!result.correct && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm mt-3"
                        onClick={() => {
                          setResult(null);
                          setError("");
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Try again
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
          <Clock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          No hints, answer keys, or explanations during or after Arena contests. Server time and
          first-correct submissions determine scoring.
        </p>
      </div>
    </section>
  );
}
