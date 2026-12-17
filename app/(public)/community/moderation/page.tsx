import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import ModerationConsole from "./ModerationConsole";

export const metadata: Metadata = {
  title: "Community moderation - ContestRadar",
  description: "Review pending community contest submissions on ContestRadar.",
  robots: { index: false, follow: false },
};

export default function CommunityModerationPage() {
  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          className="landing-grid pointer-events-none absolute inset-0 opacity-60"
          aria-hidden="true"
        />
        <div className="relative px-4 py-10 sm:px-6 lg:px-8">
          <Link
            href="/community"
            className="mono inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Community board
          </Link>
          <p className="eyebrow mt-6 flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Moderation queue
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Keep the board <span className="serif-accent">signal, not noise.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Review community submissions, verify trustworthy events, reject
            spam with a reason, and archive listings that have ended or need to
            come down. Moderators need the server&apos;s{" "}
            <span className="mono text-xs text-ink">COMMUNITY_MODERATION_TOKEN</span>.
          </p>
        </div>
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <ModerationConsole />
      </section>
    </div>
  );
}
