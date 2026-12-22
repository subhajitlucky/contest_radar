import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  FileJson2,
  Fingerprint,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { CREDENTIAL_ISSUER } from "@/lib/passportCredentials";
import { VERIFIABLE_CREDENTIAL_TYPE_LABELS } from "@/lib/passportNetwork";
import {
  readCredentialForVerification,
  type VerifiedCredentialRecord,
} from "@/lib/passportNetworkStore";

export const metadata: Metadata = {
  title: "Verify a credential - ContestRadar",
  description:
    "Check a ContestRadar published credential: live signature, revocation, expiry, issuer, and signed subject claims.",
};

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

function formatDate(value: string | null): string {
  if (!value) return "No expiry";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown, fallback = "—"): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

const STATUS_META: Record<
  VerifiedCredentialRecord["status"],
  { label: string; note: string; className: string; bar: string }
> = {
  valid: {
    label: "Valid credential",
    note: "The Ed25519 signature matches the stored proof, the issuer is ContestRadar, and the credential is active.",
    className: "border-emerald-500/35 bg-emerald-500/10 text-emerald-400",
    bar: "border-emerald-500/35 bg-emerald-500/5",
  },
  revoked: {
    label: "Revoked credential",
    note: "The owner or issuer revoked this credential. Treat it as inactive even though the historical signature still verifies.",
    className: "border-hot/40 bg-hot/10 text-hot",
    bar: "border-hot/40 bg-hot/10",
  },
  expired: {
    label: "Expired credential",
    note: "This credential passed its expiry date. Ask the owner to publish a fresh one from their profile.",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-400",
    bar: "border-amber-500/40 bg-amber-500/5",
  },
  invalid: {
    label: "Invalid credential",
    note: "The stored signature or issuer did not verify. Do not rely on this credential.",
    className: "border-hot/40 bg-hot/10 text-hot",
    bar: "border-hot/40 bg-hot/10",
  },
};

function SubjectSummary({ record }: { record: VerifiedCredentialRecord }) {
  const subject = asRecord(record.credential.subject);
  if (!subject) return null;
  const type = record.credentialType;

  if (type === "skill") {
    const handles = asArray(subject.handles)
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => Boolean(item));
    return (
      <section className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Overall level</p>
            <p className="mt-1 text-lg font-semibold">{text(subject.overallLevel)}</p>
            <p className="mt-1 text-[10px] text-muted">Level {text(subject.overallRank)}</p>
          </div>
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Handles</p>
            <p className="mt-1 text-lg font-semibold">
              {text(subject.linkedHandles)} linked · {text(subject.verifiedHandles)} verified
            </p>
            <p className="mt-1 text-[10px] text-muted">Unified skill graph snapshot</p>
          </div>
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Subject</p>
            <p className="mono mt-1 break-all text-[11px]">{text(subject.userIdHash)}</p>
            <p className="mt-1 text-[10px] text-muted">Privacy-preserving user hash</p>
          </div>
        </div>
        {handles.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold">Disclosed handles</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {handles.map((handle, index) => (
                <li key={`${text(handle.platform)}-${text(handle.handle)}-${index}`} className="chip">
                  {text(handle.platform)} · {text(handle.handle)}
                  {handle.rating !== null && handle.rating !== undefined ? ` · ${text(handle.rating)}` : ""}
                  {handle.tier ? ` · ${text(handle.tier)}` : ""}
                  {handle.verified ? " · verified" : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  }

  if (type === "daily_radar") {
    const exercises = asArray(subject.exercises)
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => Boolean(item));
    return (
      <section className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Daily Radar day</p>
            <p className="mono mt-1 text-lg font-semibold">{text(subject.dayKey)}</p>
            <p className="mt-1 text-[10px] text-muted">Frozen daily set</p>
          </div>
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Completed</p>
            <p className="mt-1 text-lg font-semibold">
              {text(subject.correctCount)}/{exercises.length || text(subject.correctCount)}
            </p>
            <p className="mt-1 text-[10px] text-muted">
              {subject.dailyComplete ? "Daily Radar complete" : "Incomplete"}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Subject</p>
            <p className="mono mt-1 break-all text-[11px]">{text(subject.userIdHash)}</p>
            <p className="mt-1 text-[10px] text-muted">Privacy-preserving user hash</p>
          </div>
        </div>
        {exercises.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold">Exercises solved</h2>
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
              {exercises.map((exercise, index) => (
                <li key={`${text(exercise.id)}-${index}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">{text(exercise.title)}</p>
                    <p className="mono mt-0.5 text-[10px] text-muted">
                      {text(exercise.kind)} · {text(exercise.difficulty)} · {text(exercise.topic)}
                    </p>
                  </div>
                  <span className="chip">Owned exercise</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  }

  if (type === "arena_result") {
    const contest = asRecord(subject.contest) ?? {};
    const solvedExercises = asArray(subject.solvedExercises)
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => Boolean(item));
    const solvedProblems = asArray(subject.solvedProblems)
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => Boolean(item));
    return (
      <section className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Contest</p>
            <p className="mt-1 text-sm font-semibold">{text(contest.title)}</p>
            <p className="mono mt-1 text-[10px] text-muted">
              {text(contest.kind)} · {text(contest.policy)} · {text(contest.slug)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Result</p>
            <p className="mt-1 text-lg font-semibold">
              {subject.rank !== null && subject.rank !== undefined
                ? `Rank ${text(subject.rank)}`
                : "Unranked"}
            </p>
            <p className="mt-1 text-[10px] text-muted">
              of {text(subject.participantCount)} participant{Number(subject.participantCount) === 1 ? "" : "s"}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Score</p>
            <p className="mt-1 text-lg font-semibold">{text(subject.score)} pts</p>
            <p className="mt-1 text-[10px] text-muted">
              {text(subject.solvedCount)} solved · {text(subject.penaltySeconds)}s penalty
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">Host</p>
            <p className="mt-1 text-sm font-semibold">{text(subject.hostName ?? "ContestRadar")}</p>
            <p className="mt-1 text-[10px] text-muted">Subject {text(subject.userIdHash).slice(0, 12)}…</p>
          </div>
        </div>
        {solvedExercises.length + solvedProblems.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold">Solved in the round</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {solvedExercises.map((item, index) => (
                <li key={`ex-${text(item.id)}-${index}`} className="chip">
                  {text(item.title)} · {text(item.points)} pts
                </li>
              ))}
              {solvedProblems.map((item, index) => (
                <li key={`code-${text(item.id)}-${index}`} className="chip">
                  {text(item.title)} · {text(item.difficulty)} · {text(item.points)} pts
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  }

  const contest = asRecord(subject.contest) ?? {};
  return (
    <section className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-panel-2 p-4">
          <p className="eyebrow">Contest</p>
          <p className="mt-1 text-sm font-semibold">{text(contest.name)}</p>
          <p className="mono mt-1 text-[10px] text-muted">
            {text(contest.platform)} · {text(contest.contestId)}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-panel-2 p-4">
          <p className="eyebrow">AI use declared</p>
          <p className="mt-1 text-sm font-semibold">{text(subject.aiUse)}</p>
          <p className="mt-1 text-[10px] text-muted">Policy: {text(subject.policy)}</p>
        </div>
        <div className="rounded-xl border border-line bg-panel-2 p-4 sm:col-span-2">
          <p className="eyebrow">Declaration</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">{text(subject.declaration)}</p>
        </div>
      </div>
      {asArray(subject.toolsUsed).length > 0 && (
        <div>
          <h2 className="text-sm font-semibold">Tools disclosed</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {asArray(subject.toolsUsed).map((tool, index) => (
              <li key={`${text(tool)}-${index}`} className="chip">
                {text(tool)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default async function VerifyCredentialPage({ params }: PageProps) {
  const { id } = await params;
  let record: VerifiedCredentialRecord | null = null;
  if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    try {
      record = await readCredentialForVerification(id);
    } catch (error) {
      console.error(
        "[verify page] read failed:",
        error instanceof Error ? error.message : error
      );
    }
  }

  if (!record) {
    return (
      <div className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:px-8">
        <div className="panel p-8 text-center">
          <ShieldAlert className="mx-auto h-6 w-6 text-hot" aria-hidden="true" />
          <h1 className="display mt-4 text-3xl font-bold tracking-[-0.04em]">
            Credential not found.
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            No published credential matches this id. Check the link, or ask the owner to
            publish a fresh credential from Profile → Published credentials.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/verify" className="btn btn-outline btn-sm">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to verification hub
            </Link>
            <Link href="/credentials" className="btn btn-ghost btn-sm">
              Verify exported JSON
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const statusMeta = STATUS_META[record.status];
  const origin = CREDENTIAL_ISSUER;
  const badgeUrl = `${origin}${record.badgePath}`;
  const badgeMarkdown = `[![ContestRadar credential](${badgeUrl})](${origin}${record.verifyPath})`;
  const badgeHtml = `<a href="${origin}${record.verifyPath}"><img src="${badgeUrl}" alt="ContestRadar verified credential" /></a>`;

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 py-10 sm:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/verify" className="btn btn-ghost btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Verification hub
        </Link>
        <Link href="/credentials" className="text-[11px] font-semibold text-signal underline-offset-4 hover:underline">
          Verify offline JSON →
        </Link>
      </div>

      <article className="panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5 sm:p-6">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <BadgeCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              {VERIFIABLE_CREDENTIAL_TYPE_LABELS[record.credentialType]}
            </p>
            <h1 className="display mt-3 break-words text-3xl font-bold tracking-[-0.45px] sm:text-4xl">
              {record.title}
            </h1>
            <p className="mono mt-2 break-all text-[10px] text-muted">{record.id}</p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${statusMeta.className}`}
          >
            {record.status === "valid" ? (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {statusMeta.label}
          </span>
        </div>

        <div className={`border-b px-5 py-4 text-xs leading-relaxed sm:px-6 ${statusMeta.bar}`}>
          {statusMeta.note}
        </div>

        <div className="space-y-6 p-5 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Issued
              </p>
              <p className="mt-1 text-xs font-medium">{formatDate(record.issuedAt)}</p>
              <p className="mt-1 text-[10px] text-muted">
                Expires {formatDate(record.expiresAt)}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow flex items-center gap-1.5">
                <Fingerprint className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Proof
              </p>
              <p className="mt-1 text-xs font-medium">
                {record.signatureValid ? "Ed25519 signature valid" : "Signature invalid"}
              </p>
              <p className="mono mt-1 text-[10px] text-muted">key {record.keyId}</p>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow">Issuer</p>
              <p className="mono mt-1 break-all text-[11px]">
                {record.issuer ?? "Unknown issuer"}
              </p>
              <p className="mt-1 text-[10px] text-muted">
                {record.revokedAt ? `Revoked ${formatDate(record.revokedAt)}` : "Not revoked"}
              </p>
            </div>
          </div>

          <SubjectSummary record={record} />

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Verification checklist
              </p>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className={record.signatureValid ? "text-emerald-400" : "text-hot"}>
                    {record.signatureValid ? "✓" : "✕"}
                  </span>
                  <span>
                    Signature matches the issued payload
                    <span className="mono ml-1.5 break-all text-[10px] text-muted">
                      key {record.keyId}
                    </span>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className={record.issuer === CREDENTIAL_ISSUER ? "text-emerald-400" : "text-hot"}>
                    {record.issuer === CREDENTIAL_ISSUER ? "✓" : "✕"}
                  </span>
                  <span>Issuer is {record.issuer ?? "unknown"}</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className={record.status === "valid" ? "text-emerald-400" : "text-hot"}>
                    {record.status === "valid" ? "✓" : "✕"}
                  </span>
                  <span>
                    Credential is active (not revoked, not expired)
                  </span>
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow flex items-center gap-2">
                <BadgeCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Public badge &amp; API
              </p>
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                Embed the live SVG badge in a README or portfolio. It updates automatically
                when the credential is revoked or expires.
              </p>
              <pre className="mono mt-2 overflow-x-auto rounded-lg border border-line bg-panel p-2.5 text-[10px] leading-relaxed">
                {badgeMarkdown}
              </pre>
              <div className="mt-2 flex flex-wrap gap-2">
                <a
                  href={record.badgePath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  Open SVG badge ↗
                </a>
                <a
                  href={`/api/verify/${record.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-ghost btn-sm"
                >
                  <FileJson2 className="h-3.5 w-3.5" aria-hidden="true" />
                  JSON API ↗
                </a>
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] font-semibold text-muted">
                  HTML embed snippet
                </summary>
                <pre className="mono mt-2 overflow-x-auto rounded-lg border border-line bg-panel p-2.5 text-[10px] leading-relaxed">
                  {badgeHtml}
                </pre>
              </details>
            </div>
          </section>

          <details className="rounded-xl border border-line bg-panel-2 p-4">
            <summary className="cursor-pointer text-xs font-semibold">
              Signed credential JSON &amp; verification proof
            </summary>
            <pre className="mono mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-all text-[10px] leading-relaxed text-muted">
              {JSON.stringify(
                {
                  credential: record.credential,
                  proof: {
                    algorithm: record.algorithm,
                    keyId: record.keyId,
                    publicKey: record.publicKey,
                    signature: record.signature,
                  },
                },
                null,
                2
              )}
            </pre>
          </details>
        </div>
      </article>

      <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
        Anyone can verify this credential independently with ContestRadar&apos;s published{" "}
        <a
          href="/api/contests/snapshot/key"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-signal underline-offset-4 hover:underline"
        >
          Ed25519 verification key
        </a>
        .
      </p>
    </div>
  );
}
