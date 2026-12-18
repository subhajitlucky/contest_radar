import type { Metadata } from "next";
import { BrainCircuit, CalendarClock, MoonStar } from "lucide-react";
import { getTimeZone } from "@/lib/timezoneServer";
import TimefoldClient from "./TimefoldClient";

export const metadata: Metadata = {
  title: "Timefold — Personal Contest Planner - ContestRadar",
  description:
    "Fold your week around the rounds that actually fit: Timefold builds a clash-free contest plan respecting your weekly cap, daily minute budget, sleep window, rest day, and upsolve buffer. Free, no login, with .ics export and an agent API.",
};

export const dynamic = "force-dynamic";

const STEPS = [
  {
    icon: CalendarClock,
    title: "Scores every round",
    body: "Upcoming rounds inside your window are scored for weekend timing, round length, and platform rarity — transparently, with the score printed on every pick.",
  },
  {
    icon: MoonStar,
    title: "Applies real-life guardrails",
    body: "Sleep window, protected rest day, maximum rounds per day, daily minutes including an upsolve buffer, and a weekly round cap are enforced in order.",
  },
  {
    icon: BrainCircuit,
    title: "Explains every omission",
    body: "Every clash, cap hit, budget overflow, and guarded round is listed with its reason. Export the clash-free plan as .ics, JSON, or call it through MCP.",
  },
] as const;

export default async function TimefoldPage() {
  const timeZone = await getTimeZone();

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-56 right-[-12%] h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_64%)] blur-2xl"
        />
        <div className="relative mx-auto w-full max-w-[1320px] px-5 pb-9 pt-9 sm:px-8 sm:pb-11 sm:pt-12 lg:px-11">
          <p className="cr-kicker cr-rise">Timefold planner</p>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <h1 className="display cr-rise cr-rise-1 text-[clamp(2.6rem,8.5vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              <span className="block sm:inline">Every round you can</span>{" "}
              <span className="block text-signal sm:inline">actually fit.</span>
            </h1>
            <p className="cr-lede cr-rise cr-rise-2 max-w-md text-[0.98rem] leading-relaxed lg:pb-2 lg:text-right">
              A clash-free contest plan built around your real week — sleep,
              rest day, daily minutes, upsolve buffer, and weekly cap included.
            </p>
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            <span className="chip">Clash-free by construction</span>
            <span className="chip">Sleep + rest-day guard</span>
            <span className="chip">.ics export</span>
            <span className="chip">API + MCP tool</span>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11 lg:py-11">
        <TimefoldClient initialTimeZone={timeZone} />

        <div className="mt-12 grid gap-4 border-t border-line pt-10 md:grid-cols-3">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <article key={step.title} className="panel p-5">
                <div className="flex items-center justify-between">
                  <Icon className="h-4 w-4 text-signal" aria-hidden="true" />
                  <span className="mono text-[11px] text-muted">
                    0{index + 1}
                  </span>
                </div>
                <h2 className="display mt-5 text-xl font-bold leading-tight tracking-[-0.035em]">
                  {step.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {step.body}
                </p>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
