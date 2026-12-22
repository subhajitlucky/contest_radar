import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, IdCard, ShieldAlert } from "lucide-react";
import { readPassportShare } from "@/lib/passport";

export const metadata: Metadata = {
  title: "Shared Skill Passport - ContestRadar",
  description: "A selective-disclosure, Ed25519-signed skill and reputation passport shared via ContestRadar.",
};

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ token: string }> };

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

export default async function SharedPassportPage({ params }: PageProps) {
  const { token } = await params;
  let bundle = null;
  if (token && token.length <= 200 && /^[A-Za-z0-9_-]+$/.test(token)) {
    try {
      bundle = await readPassportShare(token);
    } catch (error) {
      console.error(
        "[passport page] read failed:",
        error instanceof Error ? error.message : error
      );
    }
  }

  if (!bundle) {
    return (
      <div className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:px-8">
        <div className="panel p-8 text-center">
          <ShieldAlert className="mx-auto h-6 w-6 text-hot" aria-hidden="true" />
          <h1 className="display mt-4 text-3xl font-bold tracking-[-0.04em]">
            Passport link unavailable.
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            This share link does not exist, has been revoked by its owner, or has expired.
          </p>
          <Link href="/" className="btn btn-outline btn-sm mt-5">
            Back to ContestRadar
          </Link>
        </div>
      </div>
    );
  }

  const { subject } = bundle.credential;
  const achievements = subject.achievements;

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 py-10 sm:px-8">
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5 sm:p-6">
          <div>
            <p className="eyebrow flex items-center gap-2">
              <IdCard className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Shared portable passport
            </p>
            <h1 className="display mt-3 text-3xl font-bold tracking-[-0.45px] sm:text-4xl">
              {bundle.label ?? "ContestRadar skill passport"}
            </h1>
            <p className="mt-2 text-xs text-muted">
              Issued {formatDate(bundle.createdAt)} · expires {formatDate(bundle.expiresAt)} · fields:{" "}
              {bundle.fields.join(", ")}
            </p>
            {bundle.request && (
              <p className="mt-2 text-xs text-muted">
                Prepared for <span className="font-semibold text-ink">{bundle.request.verifierName}</span>{" "}
                ({bundle.request.verifierType}) for a scoped verification request.
              </p>
            )}
          </div>
          {bundle.valid ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-400">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Signature valid · {bundle.algorithm}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hot/40 bg-hot/10 px-3 py-1 text-[11px] font-semibold text-hot">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Signature invalid
            </span>
          )}
        </div>

        <div className="space-y-6 p-5 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow">Subject</p>
              <p className="mono mt-1 break-all text-[11px]">{subject.userIdHash.slice(0, 16)}…</p>
              <p className="mt-1 text-[10px] text-muted">Privacy-preserving user hash</p>
            </div>
            {achievements && (
              <>
                <div className="rounded-xl border border-line bg-panel-2 p-4">
                  <p className="eyebrow">Overall level</p>
                  <p className="mt-1 text-lg font-semibold">{achievements.overallLevel}</p>
                  <p className="mt-1 text-[10px] text-muted">Heuristic from linked platforms</p>
                </div>
                <div className="rounded-xl border border-line bg-panel-2 p-4">
                  <p className="eyebrow">Handles</p>
                  <p className="mt-1 text-lg font-semibold">
                    {achievements.linkedHandles} ({achievements.verifiedHandles} verified)
                  </p>
                  <p className="mt-1 text-[10px] text-muted">{achievements.contestsCount} stored contests</p>
                </div>
                <div className="rounded-xl border border-line bg-panel-2 p-4">
                  <p className="eyebrow">Habit &amp; trust</p>
                  <p className="mt-1 text-sm font-semibold">
                    {achievements.currentStreak}w streak · {achievements.upsolveCompleted} upsolved
                  </p>
                  <p className="mt-1 text-[10px] text-muted">
                    {achievements.integrityAttestations} integrity attestations · {achievements.teamsCount} teams
                  </p>
                </div>
              </>
            )}
          </div>

          {subject.handles && subject.handles.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold">Linked handles</h2>
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {subject.handles.map((handle) => (
                  <li
                    key={`${handle.platform}-${handle.handle}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <div>
                      <span className="platform-dot" aria-hidden="true" />{" "}
                      <span className="text-sm font-medium">{handle.handle}</span>
                      <span className="mono ml-2 text-[10px] uppercase tracking-wider text-muted">
                        {handle.platform}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="chip">
                        {handle.rating !== null ? `Rating ${handle.rating}` : "Unrated"} · {handle.tier}
                      </span>
                      {handle.verified && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                          <BadgeCheck className="h-3 w-3" aria-hidden="true" /> Verified
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {subject.integrity && (
            <section>
              <h2 className="text-sm font-semibold">Integrity attestations</h2>
              {subject.integrity.length === 0 ? (
                <p className="mt-2 text-xs text-muted">No active attestations disclosed.</p>
              ) : (
                <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                  {subject.integrity.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{item.contestName}</p>
                        <p className="mono mt-0.5 text-[10px] text-muted">
                          {item.platform} · {item.contestId} · {formatDate(item.createdAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="chip">{item.aiUse}</span>
                        <span className="chip">{item.policy}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {subject.teams && subject.teams.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold">Teams</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {subject.teams.map((team) => (
                  <li key={team.id} className="chip">
                    {team.name} · {team.role} · joined {formatDate(team.joinedAt)}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {subject.activity && subject.activity.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold">Recent rated contests</h2>
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {subject.activity.map((item) => (
                  <li key={`${item.contestId}-${item.date}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{item.contestName}</p>
                      <p className="mono mt-0.5 text-[10px] text-muted">{formatDate(item.date)}</p>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="chip">rank {item.rank}</span>
                      <span
                        className={`mono font-semibold ${
                          item.ratingDelta >= 0 ? "text-emerald-400" : "text-hot"
                        }`}
                      >
                        {item.ratingDelta >= 0 ? `+${item.ratingDelta}` : item.ratingDelta}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {subject.credentials && subject.credentials.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold">Published credentials</h2>
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {subject.credentials.map((credential) => (
                  <li
                    key={credential.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{credential.title}</p>
                      <p className="mono mt-0.5 text-[10px] text-muted">
                        {credential.credentialType} · issued {formatDate(credential.issuedAt)}
                        {credential.expiresAt ? ` · expires ${formatDate(credential.expiresAt)}` : ""}
                      </p>
                    </div>
                    <Link
                      href={credential.verifyPath}
                      className="btn btn-outline btn-sm"
                    >
                      Verify
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <details className="rounded-xl border border-line bg-panel-2 p-4">
            <summary className="cursor-pointer text-xs font-semibold">
              Signed credential JSON &amp; verification proof
            </summary>
            <pre className="mono mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-all text-[10px] leading-relaxed text-muted">
              {JSON.stringify(
                {
                  credential: bundle.credential,
                  proof: {
                    algorithm: bundle.algorithm,
                    keyId: bundle.keyId,
                    publicKey: bundle.publicKey,
                    signature: bundle.signature,
                  },
                },
                null,
                2
              )}
            </pre>
          </details>
        </div>
      </section>

      <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
        Anyone can verify this credential&apos;s Ed25519 signature against the embedded public key.{" "}
        <Link href="/integrity" className="font-semibold text-signal underline-offset-4 hover:underline">
          Verify an integrity attestation →
        </Link>
      </p>
    </div>
  );
}
