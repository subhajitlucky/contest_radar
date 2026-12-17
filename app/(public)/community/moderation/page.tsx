import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ModerationConsole from "./ModerationConsole";

export const metadata: Metadata = {
  title: "Community moderation - ContestRadar",
  description: "Review pending community contest submissions on ContestRadar.",
  robots: { index: false, follow: false },
};

export default function CommunityModerationPage() {
  return (
    <div className="cr-page">
      <section className="border-b border-line pb-8 sm:pb-10">
        <Link
          href="/community"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Community board
        </Link>
        <p className="cr-kicker mt-6">Moderation queue</p>
        <h1 className="display mt-5 max-w-3xl text-[clamp(2.5rem,5.4vw,4.4rem)]">
          Keep the board <span className="cr-title-accent">signal, not noise.</span>
        </h1>
        <p className="cr-lede mt-4">
          Review submissions before they reach the board. Requires the server&apos;s{" "}
          <span className="mono text-xs text-[var(--ink)]">COMMUNITY_MODERATION_TOKEN</span>.
        </p>
      </section>

      <section className="pt-8">
        <ModerationConsole />
      </section>
    </div>
  );
}
