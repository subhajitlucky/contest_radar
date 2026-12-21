import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Bot,
  Check,
  Link2,
  Sparkles,
  Waypoints,
} from "lucide-react";
import type {
  ActivationState,
  ActivationStep,
  ActivationStepId,
} from "@/lib/activation";

const STEP_ICONS: Record<ActivationStepId, typeof Check> = {
  "codeforces-handle": Link2,
  "platform-handles": Waypoints,
  alerts: Bell,
  "agent-plan": Bot,
};

export default function ActivationPanel({ state }: { state: ActivationState }) {
  if (state.allComplete) {
    return (
      <section
        className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
        aria-labelledby="activation-complete-heading"
        data-activation="complete"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-signal/40 bg-signal/10 text-signal">
            <Check className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="eyebrow">
              First-run setup · {state.completed} of {state.total} complete
            </p>
            <h2
              id="activation-complete-heading"
              className="mt-0.5 text-sm font-semibold tracking-tight"
            >
              You&apos;re set up. Rating-aware briefs and alerts are live.
            </h2>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip border-signal/40 text-signal">All steps done</span>
          <Link href="/agent" className="btn btn-outline btn-sm">
            Agent Core
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      className="panel overflow-hidden border-signal/35"
      aria-labelledby="activation-heading"
      data-activation="pending"
    >
      <div className="px-4 pb-4 pt-5 sm:px-6 sm:pb-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              First-run setup
            </p>
            <h2
              id="activation-heading"
              className="display mt-2 text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              Activate your contest signal.
            </h2>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted sm:text-sm">
              Four quick steps connect your handles, alerts, and agent so the weekly
              brief, skill graph, and passport have something to work with.
            </p>
          </div>
          <span className="chip shrink-0" data-activation-remaining>
            {state.remaining} step{state.remaining === 1 ? "" : "s"} left
          </span>
        </div>

        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span className="font-semibold text-ink" data-activation-summary>
              {state.completed} of {state.total} complete
            </span>
            <span className="mono text-[11px] tabular-nums">{state.percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="First-run setup progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={state.percent}
            aria-valuetext={`${state.completed} of ${state.total} steps complete`}
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-panel-2"
          >
            <div
              className="h-full rounded-full bg-signal transition-[width] duration-300"
              style={{ width: `${state.percent}%` }}
            />
          </div>
        </div>
      </div>

      {state.needsHandle && (
        <div
          className="border-y border-line bg-panel-2/60 px-4 py-4 sm:px-6"
          data-activation-empty
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 max-w-2xl">
              <p className="eyebrow text-signal">Start with a handle</p>
              <p className="mt-1.5 text-sm font-semibold tracking-tight">
                Rating-aware features need a handle first.
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Your weekly brief, skill graph, performance history, and
                post-contest coaching stay empty until we know who to follow.
                Link Codeforces first, or add another platform you compete on.
              </p>
            </div>
            <Link
              href="/profile#link-codeforces"
              className="btn btn-signal btn-sm shrink-0 self-start sm:self-center"
            >
              Link your first handle
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      <ol className="divide-y divide-line" aria-label="Setup steps">
        {state.steps.map((step, index) => (
          <ActivationStepRow key={step.id} step={step} index={index} />
        ))}
      </ol>
    </section>
  );
}

function ActivationStepRow({
  step,
  index,
}: {
  step: ActivationStep;
  index: number;
}) {
  const Icon = STEP_ICONS[step.id];
  const statusId = `activation-status-${step.id}`;

  return (
    <li
      className="flex min-w-0 flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:gap-3.5 sm:px-6"
      data-step={step.id}
      data-done={step.done ? "true" : "false"}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
            step.done
              ? "border-signal/40 bg-signal/10 text-signal"
              : "border-line bg-panel-2 text-muted"
          }`}
          aria-hidden="true"
        >
          {step.done ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Icon className="h-3.5 w-3.5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold leading-snug tracking-tight">
              <span className="mono mr-1.5 text-[10px] font-medium text-muted">
                {String(index + 1).padStart(2, "0")}
              </span>
              {step.title}
            </h3>
            <span
              id={statusId}
              className={`chip px-2 py-0.5 text-[10px] ${
                step.done ? "border-signal/40 text-signal" : ""
              }`}
            >
              {step.done ? "Done" : "Pending"}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted">{step.description}</p>
        </div>
      </div>
      <Link
        href={step.href}
        className={`btn btn-sm w-full shrink-0 sm:w-auto ${
          step.done ? "btn-ghost" : "btn-signal"
        }`}
        aria-describedby={statusId}
      >
        {step.cta}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </li>
  );
}
