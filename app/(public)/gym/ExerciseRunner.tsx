"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Clock,
  Code2,
  Lightbulb,
  LoaderCircle,
  RotateCcw,
  XCircle,
} from "lucide-react";
import {
  GYM_DIFFICULTY_LABELS,
  GYM_KIND_LABELS,
  type GymPublicExercise,
  type GymSource,
} from "@/lib/gym";

interface AttemptResponse {
  ok?: boolean;
  error?: string;
  correct?: boolean;
  correctAnswer?: string;
  acceptedAnswers?: string[];
  explanation?: string;
  saved?: boolean;
}

interface AttemptResult {
  correct: boolean;
  correctAnswer: string;
  explanation: string;
  saved: boolean;
}

export default function ExerciseRunner({
  exercise,
  source,
  signedIn,
  timeZone,
  onAttempted,
}: {
  exercise: GymPublicExercise | null;
  source: GymSource;
  signedIn: boolean;
  timeZone: string;
  onAttempted: (input: { exerciseId: string; correct: boolean }) => void;
}) {
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [textAnswer, setTextAnswer] = useState("");
  const [revealedHints, setRevealedHints] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [error, setError] = useState("");
  const startedAtRef = useRef<number>(Date.now());

  if (!exercise) {
    return (
      <section className="panel flex min-h-[280px] flex-col items-center justify-center p-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-panel-2 text-signal">
          <Code2 className="h-4 w-4" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-base font-semibold tracking-tight">Practice desk</h2>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted">
          Pick an exercise from Daily Radar or the library. Answers are checked on the
          server — you&apos;ll see the explanation right after your first attempt.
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
      const response = await fetch("/api/gym/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseId: exercise.id,
          response:
            exercise.responseMode === "choice" ? String(selectedOption) : textAnswer,
          hintsUsed: revealedHints,
          elapsedSeconds: Math.min(
            7200,
            Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000))
          ),
          source,
          timeZone,
        }),
      });
      const payload = (await response.json()) as AttemptResponse;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not check your answer.");
      }
      const nextResult: AttemptResult = {
        correct: Boolean(payload.correct),
        correctAnswer: payload.correctAnswer ?? "",
        explanation: payload.explanation ?? "",
        saved: Boolean(payload.saved),
      };
      setResult(nextResult);
      onAttempted({ exerciseId: exercise.id, correct: nextResult.correct });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not check your answer.");
    } finally {
      setSubmitting(false);
    }
  };

  const tryAgain = () => {
    setResult(null);
    setError("");
  };

  const revealHint = () => {
    setRevealedHints((count) => Math.min(exercise.hints.length, count + 1));
  };

  const locked = result !== null;

  return (
    <section className="panel overflow-hidden" aria-labelledby="runner-heading">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-2">
            <Code2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Practice desk
          </p>
          <h2 id="runner-heading" className="mt-1.5 text-base font-semibold tracking-tight">
            {exercise.title}
          </h2>
        </div>
        <span className="chip shrink-0">
          <Clock className="h-3 w-3" aria-hidden="true" />
          ~{Math.max(1, Math.round(exercise.estimatedSeconds / 60))} min
        </span>
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-1.5">
          <span className="chip">{GYM_KIND_LABELS[exercise.kind]}</span>
          <span className="chip">{GYM_DIFFICULTY_LABELS[exercise.difficulty]}</span>
          <span className="chip">{exercise.topic}</span>
          {source === "daily" && <span className="chip border-signal/40 text-signal">Daily Radar</span>}
        </div>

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

          {exercise.hints.length > 0 && (
            <div className="rounded-xl border border-line bg-panel-2/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow flex items-center gap-1.5">
                  <Lightbulb className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                  Hints
                </p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={revealHint}
                  disabled={revealedHints >= exercise.hints.length || result?.correct}
                >
                  {revealedHints >= exercise.hints.length
                    ? "All hints shown"
                    : `Reveal hint (${revealedHints}/${exercise.hints.length})`}
                </button>
              </div>
              {revealedHints > 0 && (
                <ul className="mt-2 space-y-1.5">
                  {exercise.hints.slice(0, revealedHints).map((hint) => (
                    <li key={hint} className="text-xs leading-relaxed text-muted">
                      · {hint}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="border-l-2 border-hot pl-3 text-xs leading-relaxed text-hot">
              {error}
            </p>
          )}

          {!result && (
            <button type="submit" className="btn btn-signal btn-sm" disabled={submitting}>
              {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Check answer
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
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {result.correct ? "Correct — nice work." : "Not quite yet."}
                </p>
                {!result.correct && result.correctAnswer && (
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    Correct answer: <span className="font-semibold text-ink">{result.correctAnswer}</span>
                  </p>
                )}
                <p className="mt-2 text-xs leading-relaxed text-muted">{result.explanation}</p>
                <p className="mt-2 text-[11px] text-muted">
                  {result.saved
                    ? "Saved to your attempt history."
                    : "Guest attempt — sign in to save streaks and receipts."}
                </p>
                {!result.correct && (
                  <button type="button" className="btn btn-outline btn-sm mt-3" onClick={tryAgain}>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Try again
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {!signedIn && !result && (
          <p className="text-[11px] leading-relaxed text-muted">
            You can try every exercise as a guest. Sign in to keep your streak, topic mastery,
            and signed Daily Radar receipts.
          </p>
        )}
      </div>
    </section>
  );
}
