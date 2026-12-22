import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  FileCheck2,
  Fingerprint,
  Link2,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import {
  getPassportNetworkStats,
  listVerificationRequestsForVerifier,
} from "@/lib/passportNetworkStore";
import PassportNetworkHub from "./PassportNetworkHub";

export const metadata: Metadata = {
  title: "Verified Skill Passport Network - ContestRadar",
  description:
    "Publish Ed25519-signed programming credentials from Mastery Gym, Radar Arena, and Integrity Passport, share them selectively, verify them publicly, and request verified candidate proof.",
};

export const dynamic = "force-dynamic";

const EMPTY_STATS = {
  activeCredentials: 0,
  byType: { skill: 0, arena_result: 0, daily_radar: 0, integrity_attestation: 0 },
  activeVerificationRequests: 0,
};

const STEPS = [
  {
    icon: Sparkles,
    title: "Earn owned proof",
    body: "Complete a Daily Radar day, join a Radar Arena contest, build a linked skill graph, or issue an integrity attestation.",
  },
  {
    icon: Fingerprint,
    title: "Publish a signed credential",
    body: "ContestRadar re-builds the credential from authoritative data and signs it with Ed25519. Each credential gets a stable public verification URL and badge.",
  },
  {
    icon: Link2,
    title: "Share with consent",
    body: "Send a selective-disclosure passport link, answer a verifier's field request, or let a scoped agent create and revoke share links for you.",
  },
];

const VERIFIER_STEPS = [
  "Create a verification request and choose exactly which passport fields you need.",
  "Copy the one-time request link and send it to the candidate.",
  "When the candidate responds, ask them to send their signed share link. Check every published credential live before you decide.",
];

export default async function VerifyHubPage() {
  const user = await getSessionUser().catch(() => null);
  const [stats, requests] = await Promise.all([
    getPassportNetworkStats().catch(() => EMPTY_STATS),
    user
      ? listVerificationRequestsForVerifier(user.id).catch(() => [])
      : Promise.resolve([]),
  ]);

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-56 right-[-12%] h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_64%)] blur-2xl"
        />
        <div className="relative mx-auto w-full max-w-[1320px] px-5 pb-9 pt-9 sm:px-8 sm:pb-11 sm:pt-12 lg:px-11">
          <p className="cr-kicker cr-rise flex items-center gap-2">
            <BadgeCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Verified Skill Passport Network
          </p>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <h1 className="display cr-rise cr-rise-1 max-w-4xl text-[clamp(2.6rem,8.1vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              Proof that <span className="text-signal">travels</span> with you.
            </h1>
            <p className="cr-lede cr-rise cr-rise-2 max-w-md text-[0.98rem] leading-relaxed lg:pb-2 lg:text-right">
              Signed, revocable credentials from practice and competition — verifiable in one
              click, shareable field by field, and readable by humans and agents.
            </p>
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            <span className="chip">Ed25519 signatures</span>
            <span className="chip">Selective disclosure</span>
            <span className="chip">Revocation + expiry</span>
            <span className="chip">Public badge endpoints</span>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {user ? (
              <Link href="/profile#published-credentials" className="btn btn-signal btn-sm">
                Publish from your profile
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <Link href="/login" className="btn btn-signal btn-sm">
                Sign in to publish or verify
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
            <Link href="/credentials" className="btn btn-outline btn-sm">
              <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              Verify exported JSON
            </Link>
            <Link href="/guide" className="btn btn-ghost btn-sm">
              Read the guide
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1320px] px-5 py-8 sm:px-8 lg:px-11 lg:py-10">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="panel p-4 sm:col-span-2 lg:col-span-1">
            <p className="eyebrow">Active credentials</p>
            <p className="display mt-2 text-3xl font-bold tracking-[-0.04em]">
              {stats.activeCredentials}
            </p>
            <p className="mt-1 text-[11px] text-muted">Live across the network</p>
          </div>
          <div className="panel p-4">
            <p className="eyebrow">Skill</p>
            <p className="mt-2 text-2xl font-semibold">{stats.byType.skill}</p>
          </div>
          <div className="panel p-4">
            <p className="eyebrow">Arena results</p>
            <p className="mt-2 text-2xl font-semibold">{stats.byType.arena_result}</p>
          </div>
          <div className="panel p-4">
            <p className="eyebrow">Daily Radar</p>
            <p className="mt-2 text-2xl font-semibold">{stats.byType.daily_radar}</p>
          </div>
          <div className="panel p-4">
            <p className="eyebrow">Integrity</p>
            <p className="mt-2 text-2xl font-semibold">
              {stats.byType.integrity_attestation}
            </p>
          </div>
        </div>

        <div className="mt-8">
          <PassportNetworkHub
            signedIn={Boolean(user)}
            initialRequests={requests}
            activeRequestCount={stats.activeVerificationRequests}
          />
        </div>

        <section className="mt-12 border-t border-line pt-10" aria-labelledby="how-network-works">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">How the network works</p>
              <h2
                id="how-network-works"
                className="display mt-2 text-3xl font-bold tracking-[-0.04em]"
              >
                Earn it. Sign it. Share only what matters.
              </h2>
            </div>
            <span className="chip">No pay-to-verify</span>
          </div>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.title} className="panel flex min-w-0 flex-col p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-signal/35 bg-signal/10 text-signal">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="mono text-[10px] uppercase tracking-wider text-muted">
                      Step 0{index + 1}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold tracking-tight">{step.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted">{step.body}</p>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="mt-8 grid gap-4 md:grid-cols-2" aria-labelledby="network-trust">
          <article className="panel p-5">
            <p className="eyebrow flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              What a verifier can check
            </p>
            <h2 id="network-trust" className="mt-2 text-lg font-semibold tracking-tight">
              No account needed to verify a public credential
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
              <li>• Signature validity against the Ed25519 proof stored with the credential.</li>
              <li>• Live status: valid, revoked, expired, or invalid.</li>
              <li>• Issuer, issue date, expiry, and the signed subject claims.</li>
              <li>• Only a hashed subject id and the disclosed fields — never an email or account id.</li>
            </ul>
          </article>
          <article className="panel p-5">
            <p className="eyebrow flex items-center gap-2">
              <ScanSearch className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              For recruiters, coaches, colleges, and clubs
            </p>
            <h2 className="mt-2 text-lg font-semibold tracking-tight">
              Request a scoped passport response
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
              {VERIFIER_STEPS.map((line) => (
                <li key={line}>• {line}</li>
              ))}
            </ul>
          </article>
        </section>
      </section>
    </div>
  );
}
