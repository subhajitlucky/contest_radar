import type { Metadata } from "next";
import { Bot } from "lucide-react";
import AgentCoreClient from "./AgentCoreClient";

export const metadata: Metadata = {
  title: "Agent Core - ContestRadar",
  description:
    "A proactive contest agent with persistent memory: set goals and guardrails, generate a clash-free 7-day plan, and approve it before anything changes.",
};

export const dynamic = "force-dynamic";

export default function AgentCorePage() {
  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <Bot className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Contest agent core
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Your agent plans. <span className="serif-accent">You approve.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Persistent goals and memories feed a proactive weekly planner. Every plan is a proposal — approving it
            saves the matching rounds to your favorites and logs the decision.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="chip">Persistent memory</span>
            <span className="chip">Proposal → approve workflow</span>
            <span className="chip">Human-in-the-loop</span>
          </div>
        </div>
      </section>
      <section className="px-4 py-6 sm:px-6 lg:px-8">
        <AgentCoreClient />
      </section>
    </div>
  );
}
