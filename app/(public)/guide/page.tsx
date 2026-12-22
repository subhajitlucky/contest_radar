import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Download,
  Flag,
  Info,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Users,
  Waypoints,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import {
  GUIDE_ADVANCED_ENDPOINTS,
  GUIDE_CHEAT_SHEET,
  GUIDE_FAQ,
  GUIDE_GROUPS,
  GUIDE_LIMITS,
  GUIDE_PLAYBOOK,
  GUIDE_QUICK_START,
} from "@/lib/guideContent";
import PrintGuideButton from "./PrintGuideButton";

export const metadata: Metadata = {
  title: "ContestRadar Guide — How to use every feature",
  description:
    "A simple, complete guide to ContestRadar: schedules and alerts, Timefold and Autopilot planning, contest-day Companion and Copilot, practice, post-mortems, Ghost Coach, Agent Core, integrity passports, Verified Skill Passport Network, Agent Arena, teams, registrations, and developer APIs.",
};

export const dynamic = "force-dynamic";

const TOC = [
  { id: "quick-start", label: "Quick start" },
  { id: "cheat-sheet", label: "Cheat sheet" },
  { id: "features", label: "Feature guide" },
  ...GUIDE_GROUPS.map((group) => ({
    id: group.id,
    label: group.title.split(",")[0],
  })),
  { id: "playbook", label: "Contest week playbook" },
  { id: "limits", label: "What it does not do" },
  { id: "advanced", label: "Agent endpoints" },
  { id: "faq", label: "FAQ" },
];

const GROUP_ICONS: Record<string, typeof BookOpen> = {
  plan: Waypoints,
  arena: Flag,
  "contest-day": Flag,
  improve: BookOpen,
  agent: Sparkles,
  teams: Users,
  account: ShieldCheck,
};

export default async function GuidePage() {
  let signedIn = false;
  try {
    signedIn = Boolean(await getSessionUser());
  } catch {
    signedIn = false;
  }

  return (
    <div className="mx-auto w-full max-w-[1320px] px-5 pb-16 pt-9 sm:px-8 sm:pt-12 lg:px-11">
      <header className="relative overflow-hidden border-b border-line pb-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-48 right-[-10%] h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_64%)] blur-2xl print:hidden"
        />
        <div className="relative">
          <p className="cr-kicker cr-rise flex items-center gap-2">
            <BookOpen className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            ContestRadar guide
          </p>
          <h1 className="display cr-rise cr-rise-1 mt-5 max-w-4xl text-[clamp(2.5rem,7vw,4.7rem)] font-bold leading-[0.92] tracking-[-0.06em]">
            Everything ContestRadar does —{" "}
            <span className="text-signal">and how to use it.</span>
          </h1>
          <p className="cr-lede cr-rise cr-rise-2 mt-5 max-w-2xl text-[0.98rem] leading-relaxed text-muted">
            One simple guide for the whole product. Start with the five-minute quick start,
            jump to a feature by job, or follow the contest-week playbook from planning to
            post-round review.
          </p>
          <div className="mt-7 flex flex-wrap gap-2">
            <span className="chip">5 platforms, one schedule</span>
            <span className="chip">Free forever</span>
            <span className="chip">Beginner-friendly</span>
            <span className="chip">No fake payments or submissions</span>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2 print:hidden">
            {signedIn ? (
              <Link href="/dashboard" className="btn btn-signal btn-sm">
                Open dashboard
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <Link href="/login" className="btn btn-signal btn-sm">
                Create a free account
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
            <Link href="/contests" className="btn btn-outline btn-sm">
              Browse schedule
            </Link>
            <PrintGuideButton />
            <a href="/guide.md" download="contestradar-guide.md" className="btn btn-ghost btn-sm">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download Markdown
            </a>
          </div>
        </div>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-10">
        <aside className="hidden lg:block print:hidden">
          <nav
            aria-label="Guide contents"
            className="sticky top-24 space-y-1 rounded-2xl border border-line bg-panel p-4"
          >
            <p className="eyebrow px-2 pb-2">On this page</p>
            {TOC.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="block rounded-lg px-2 py-1.5 text-[12.5px] leading-snug text-muted transition-colors hover:bg-panel-2 hover:text-ink"
              >
                {item.label}
              </a>
            ))}
            <div className="mt-3 border-t border-line px-2 pt-3">
              <Link
                href="/developers"
                className="text-[12px] font-semibold text-signal underline-offset-4 hover:underline"
              >
                Developer docs →
              </Link>
            </div>
          </nav>
        </aside>

        <main className="min-w-0 space-y-14">
          <details className="rounded-2xl border border-line bg-panel p-4 lg:hidden print:hidden">
            <summary className="cursor-pointer text-sm font-semibold">
              Jump to a section
            </summary>
            <nav aria-label="Guide contents" className="mt-3 grid grid-cols-2 gap-1.5">
              {TOC.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-panel-2 hover:text-ink"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </details>

          <section id="quick-start" className="scroll-mt-24" aria-labelledby="quick-start-heading">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="eyebrow">Start here</p>
                <h2
                  id="quick-start-heading"
                  className="display mt-2 text-3xl font-bold tracking-[-0.04em]"
                >
                  Your first five minutes.
                </h2>
              </div>
              <span className="chip">About 5 minutes</span>
            </div>
            <ol className="mt-5 grid gap-3 md:grid-cols-2">
              {GUIDE_QUICK_START.map((step, index) => (
                <li
                  key={step.title}
                  className="panel flex min-w-0 flex-col p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border border-signal/40 bg-signal/10 text-xs font-semibold text-signal">
                      {index + 1}
                    </span>
                    <span className="mono text-[10px] uppercase tracking-wider text-muted">
                      Step 0{index + 1}
                    </span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold tracking-tight">{step.title}</h3>
                  <p className="mt-2 flex-1 text-xs leading-relaxed text-muted">{step.body}</p>
                  <Link href={step.href} className="btn btn-outline btn-sm mt-4 self-start">
                    {step.cta}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-panel-2 px-4 py-3 text-xs leading-relaxed text-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
              <span>
                You do not need an account to browse the schedule, build a Timefold plan, use
                Companion, or run a Post-Mortem. Sign in when you want ContestRadar to remember
                your handles, alerts, favorites, plans, and passports.
              </span>
            </p>
          </section>

          <section id="cheat-sheet" className="scroll-mt-24" aria-labelledby="cheat-sheet-heading">
            <div className="border-b border-line pb-3">
              <p className="eyebrow">At a glance</p>
              <h2
                id="cheat-sheet-heading"
                className="display mt-2 text-3xl font-bold tracking-[-0.04em]"
              >
                I want to…
              </h2>
            </div>
            <div className="mt-4 overflow-hidden rounded-2xl border border-line">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-panel-2 text-[11px] uppercase tracking-wider text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Goal
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Start here
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-medium sm:table-cell">
                      Link
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-panel">
                  {GUIDE_CHEAT_SHEET.map((row) => (
                    <tr key={row.goal}>
                      <td className="px-4 py-3 text-xs leading-relaxed sm:text-sm">{row.goal}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={row.href}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-signal underline-offset-4 hover:underline sm:text-sm"
                        >
                          {row.start}
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        <code className="mono text-[11px] text-muted">{row.href}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="features" className="scroll-mt-24" aria-labelledby="features-heading">
            <div className="border-b border-line pb-3">
              <p className="eyebrow">Feature guide</p>
              <h2
                id="features-heading"
                className="display mt-2 text-3xl font-bold tracking-[-0.04em]"
              >
                Every feature, explained simply.
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                Each card follows the same structure: what it is, who it is for, how to use it,
                and the honest limit you should know.
              </p>
            </div>

            <div className="mt-8 space-y-12">
              {GUIDE_GROUPS.map((group) => {
                const Icon = GROUP_ICONS[group.id] ?? BookOpen;
                return (
                  <section
                    key={group.id}
                    id={group.id}
                    className="scroll-mt-24"
                    aria-labelledby={`${group.id}-heading`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-signal/35 bg-signal/10 text-signal">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h3
                          id={`${group.id}-heading`}
                          className="display text-2xl font-bold tracking-[-0.04em]"
                        >
                          {group.title}
                        </h3>
                        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
                          {group.intro}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-4">
                      {group.features.map((feature) => (
                        <article
                          key={feature.id}
                          id={feature.id}
                          className="panel scroll-mt-24 p-5 sm:p-6"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <h4 className="text-lg font-semibold tracking-tight">
                              {feature.name}
                            </h4>
                            <Link
                              href={feature.href}
                              className="btn btn-outline btn-sm shrink-0 print:hidden"
                            >
                              {feature.hrefLabel}
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </div>
                          <p className="mt-2 text-sm leading-relaxed text-muted">{feature.what}</p>

                          <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                            <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                              <p className="eyebrow">Who it is for</p>
                              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                                {feature.who}
                              </p>
                              <p className="eyebrow mt-4">Where</p>
                              <code className="mono mt-1 block break-all text-[11px] text-signal">
                                {feature.href}
                              </code>
                            </div>
                            <div>
                              <p className="eyebrow flex items-center gap-1.5">
                                <ListChecks className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                                How to use it
                              </p>
                              <ol className="mt-2 space-y-1.5">
                                {feature.steps.map((step, index) => (
                                  <li
                                    key={step}
                                    className="flex gap-2 text-xs leading-relaxed text-muted"
                                  >
                                    <span className="mono mt-0.5 shrink-0 text-[10px] text-signal">
                                      {index + 1}.
                                    </span>
                                    <span>{step}</span>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          </div>

                          <p className="mt-4 flex items-start gap-2 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
                            <span>
                              <span className="font-semibold text-ink">Good to know: </span>
                              {feature.limit}
                            </span>
                          </p>
                        </article>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          </section>

          <section id="playbook" className="scroll-mt-24" aria-labelledby="playbook-heading">
            <div className="border-b border-line pb-3">
              <p className="eyebrow">Playbook</p>
              <h2
                id="playbook-heading"
                className="display mt-2 text-3xl font-bold tracking-[-0.04em]"
              >
                Contest week, step by step.
              </h2>
            </div>
            <ol className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {GUIDE_PLAYBOOK.map((stage, index) => (
                <li key={stage.when} className="panel flex min-w-0 flex-col p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="chip">{stage.when}</span>
                    <span className="mono text-[10px] text-muted">0{index + 1}</span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold tracking-tight">{stage.title}</h3>
                  <ul className="mt-3 flex-1 space-y-1.5">
                    {stage.checklist.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-xs leading-relaxed text-muted">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3 print:hidden">
                    {stage.tools.map((tool) => (
                      <Link
                        key={`${stage.when}-${tool.href}`}
                        href={tool.href}
                        className="chip transition-colors hover:border-signal/50 hover:text-ink"
                      >
                        {tool.label}
                      </Link>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section id="limits" className="scroll-mt-24" aria-labelledby="limits-heading">
            <div className="border-b border-line pb-3">
              <p className="eyebrow">Honesty first</p>
              <h2
                id="limits-heading"
                className="display mt-2 text-3xl font-bold tracking-[-0.04em]"
              >
                What ContestRadar does not do.
              </h2>
            </div>
            <ul className="mt-5 grid gap-3 md:grid-cols-2">
              {GUIDE_LIMITS.map((limit) => (
                <li
                  key={limit}
                  className="flex items-start gap-2.5 rounded-2xl border border-line bg-panel p-4 text-xs leading-relaxed text-muted"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
                  <span>{limit}</span>
                </li>
              ))}
            </ul>
          </section>

          <section id="advanced" className="scroll-mt-24" aria-labelledby="advanced-heading">
            <details className="panel overflow-hidden">
              <summary className="flex cursor-pointer items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-signal" aria-hidden="true" />
                  <div>
                    <p className="eyebrow">Advanced · agents &amp; developers</p>
                    <h2 id="advanced-heading" className="mt-1 text-base font-semibold tracking-tight">
                      Connect your own AI agent or app
                    </h2>
                  </div>
                </div>
                <span className="chip shrink-0">Optional</span>
              </summary>
              <div className="space-y-3 border-t border-line p-5">
                <p className="text-xs leading-relaxed text-muted">
                  Read the full endpoint list and API-key management on{" "}
                  <Link href="/developers" className="font-semibold text-signal underline-offset-4 hover:underline">
                    /developers
                  </Link>
                  . Personal MCP tools use a scoped `cr_agent_…` bearer token created in Profile →
                  Agent access; read-only schedule tools work without a token.
                </p>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {GUIDE_ADVANCED_ENDPOINTS.map((endpoint) => (
                    <li key={endpoint.value} className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{endpoint.label}</span>
                        <code className="mono break-all text-[11px] text-signal">
                          {endpoint.value}
                        </code>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{endpoint.note}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          </section>

          <section id="faq" className="scroll-mt-24" aria-labelledby="faq-heading">
            <div className="border-b border-line pb-3">
              <p className="eyebrow">Questions</p>
              <h2 id="faq-heading" className="display mt-2 text-3xl font-bold tracking-[-0.04em]">
                Frequently asked questions.
              </h2>
            </div>
            <div className="mt-5 space-y-3">
              {GUIDE_FAQ.map((item) => (
                <details key={item.question} className="panel px-5 py-4">
                  <summary className="cursor-pointer text-sm font-semibold tracking-tight">
                    {item.question}
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-muted">{item.answer}</p>
                </details>
              ))}
            </div>
          </section>

          <section className="panel flex flex-wrap items-center justify-between gap-4 border-signal/30 p-6 print:hidden">
            <div>
              <p className="eyebrow">Ready?</p>
              <h2 className="display mt-1.5 text-2xl font-bold tracking-[-0.04em]">
                Pick one round and plan it now.
              </h2>
              <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted">
                Open the schedule, set alerts, or jump into Timefold — all work without an account.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/contests" className="btn btn-signal btn-sm">
                Browse schedule
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link href="/timefold" className="btn btn-outline btn-sm">
                Try Timefold
              </Link>
              <Link href="/developers" className="btn btn-ghost btn-sm">
                Developer docs
              </Link>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
