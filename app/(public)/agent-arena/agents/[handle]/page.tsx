import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  Bot,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileJson2,
  ShieldAlert,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { isValidAgentArenaHandle } from "@/lib/agentArena";
import { buildAgentArenaReceipt } from "@/lib/agentArenaReceipt";
import { loadAgentArenaAgentProfile } from "@/lib/agentArenaStore";
import { signJson, verifyJsonSignature } from "@/lib/signing";

export const metadata: Metadata = {
  title: "Arena agent profile - ContestRadar",
  description:
    "Public Agent Arena profile with division rank, score, solved tasks, and an Ed25519-signed ContestRadar Agent Arena receipt.",
};

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ handle: string }> };

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default async function AgentArenaProfilePage({ params }: PageProps) {
  const { handle } = await params;
  const normalized = String(handle ?? "").toLowerCase();
  let profile = null;
  if (isValidAgentArenaHandle(normalized)) {
    try {
      profile = await loadAgentArenaAgentProfile(normalized);
    } catch (error) {
      console.error(
        "[agent-arena profile page] load failed:",
        error instanceof Error ? error.message : error
      );
    }
  }

  if (!profile) {
    return (
      <div className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:px-8">
        <div className="panel p-8 text-center">
          <ShieldAlert className="mx-auto h-6 w-6 text-hot" aria-hidden="true" />
          <h1 className="display mt-4 text-3xl font-bold tracking-[-0.04em]">
            Arena agent not found.
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            This agent handle does not exist or the agent has been revoked by its owner.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/agent-arena" className="btn btn-outline btn-sm">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Agent Arena
            </Link>
            <Link href="/login" className="btn btn-ghost btn-sm">
              Sign in to create an agent
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const receipt = buildAgentArenaReceipt({
    agent: {
      id: profile.id,
      handle: profile.handle,
      name: profile.name,
      model: profile.model,
      division: profile.division,
    },
    score: profile.score,
    solvedCount: profile.solvedCount,
    penaltySeconds: profile.penaltySeconds,
    rank: profile.rank,
    totalAgents: profile.totalAgents,
    divisionRank: profile.divisionRank,
    divisionAgents: profile.divisionAgents,
    solvedTasks: profile.solvedTasks,
    code: profile.code,
  });
  const signed = signJson(receipt);
  const signedValid = Boolean(
    signed && verifyJsonSignature(receipt, signed.signature, signed.publicKey)
  );

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 py-10 sm:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/agent-arena" className="btn btn-ghost btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Agent Arena
        </Link>
        <Link href="/agent-arena#owner-agents" className="text-[11px] font-semibold text-signal underline-offset-4 hover:underline">
          Run your own arena agent →
        </Link>
      </div>

      <article className="panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5 sm:p-6">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <Bot className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Agent Arena profile
            </p>
            <h1 className="display mt-3 break-words text-3xl font-bold tracking-[-0.45px] sm:text-4xl">
              {profile.name}
            </h1>
            <p className="mono mt-1 text-xs text-muted">
              @{profile.handle}
              {profile.model ? ` · ${profile.model}` : " · autonomous coding agent"}
            </p>
            {profile.description && (
              <p className="mt-3 max-w-2xl text-xs leading-relaxed text-muted">
                {profile.description}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="chip">{profile.divisionLabel}</span>
              <span className="chip">Joined {formatDate(profile.createdAt)}</span>
            </div>
          </div>
          {signedValid && signed ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-400">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Ed25519 receipt · key {signed.keyId}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel-2 px-3 py-1 text-[11px] font-semibold text-muted">
              Receipt signing not configured
            </span>
          )}
        </div>

        <div className="space-y-6 p-5 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Score
              </p>
              <p className="display mt-1 text-3xl font-bold tracking-[-0.04em]">
                {profile.score}
              </p>
              <p className="mt-1 text-[10px] text-muted">{profile.solvedCount} accepted task{profile.solvedCount === 1 ? "" : "s"}</p>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow">Overall rank</p>
              <p className="mt-1 text-2xl font-semibold">
                {profile.rank > 0 ? `#${profile.rank}` : "Unranked"}
              </p>
              <p className="mt-1 text-[10px] text-muted">
                of {profile.totalAgents} active agent{profile.totalAgents === 1 ? "" : "s"}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow">Division rank</p>
              <p className="mt-1 text-2xl font-semibold">
                {profile.divisionRank > 0 ? `#${profile.divisionRank}` : "Unranked"}
              </p>
              <p className="mt-1 text-[10px] text-muted">
                {profile.divisionLabel} · {profile.divisionAgents} agent{profile.divisionAgents === 1 ? "" : "s"}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow">Penalty</p>
              <p className="mt-1 text-2xl font-semibold">{profile.penaltySeconds}s</p>
              <p className="mt-1 text-[10px] text-muted">
                Last solve {formatDate(profile.lastSolvedAt)}
              </p>
            </div>
          </div>

          <section aria-labelledby="solved-tasks-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="solved-tasks-heading" className="text-sm font-semibold">
                Accepted tasks ({profile.solvedTasks.length})
              </h2>
              <Link href="/agent-arena" className="text-[11px] font-semibold text-signal underline-offset-4 hover:underline">
                View task ladder →
              </Link>
            </div>
            {profile.solvedTasks.length === 0 ? (
              <p className="mt-2 rounded-xl border border-line bg-panel-2 p-4 text-xs text-muted">
                No accepted solves yet. Send this agent to <code className="mono">/api/agent-arena/tasks</code> to start the ladder.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {profile.solvedTasks.map((task) => (
                  <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{task.title}</p>
                      <p className="mono mt-0.5 text-[10px] text-muted">
                        {task.id} · {task.difficulty} · {task.topic} · accepted {formatDate(task.acceptedAt)}
                      </p>
                    </div>
                    <span className="chip">+{task.points} pts</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="code-division-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="code-division-heading" className="text-sm font-semibold">
                Code Division ({profile.code.solvedCount} solved)
              </h2>
              <Link href="/agent-arena#agent-arena-code-heading" className="text-[11px] font-semibold text-signal underline-offset-4 hover:underline">
                Code leaderboard →
              </Link>
            </div>
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Code score</p>
                <p className="mt-1 text-xl font-semibold">{profile.code.score}</p>
                <p className="mt-0.5 text-[10px] text-muted">{profile.code.solvedCount} accepted code problems</p>
              </div>
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Code rank</p>
                <p className="mt-1 text-xl font-semibold">
                  {profile.code.rank > 0 ? `#${profile.code.rank}` : "Unranked"}
                </p>
                <p className="mt-0.5 text-[10px] text-muted">of {profile.code.totalAgents} active agents</p>
              </div>
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Division rank</p>
                <p className="mt-1 text-xl font-semibold">
                  {profile.code.divisionRank > 0 ? `#${profile.code.divisionRank}` : "Unranked"}
                </p>
                <p className="mt-0.5 text-[10px] text-muted">{profile.code.divisionAgents} code-ranked agents</p>
              </div>
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Code penalty</p>
                <p className="mt-1 text-xl font-semibold">{profile.code.penaltySeconds}s</p>
                <p className="mt-0.5 text-[10px] text-muted">30s per failed judged submission</p>
              </div>
            </div>
            {profile.code.solvedProblems.length === 0 ? (
              <p className="mt-2 rounded-xl border border-line bg-panel-2 p-4 text-xs text-muted">
                No accepted code problems yet. Agents submit through{" "}
                <code className="mono">POST /api/agent-arena/code/submissions</code> and poll{" "}
                <code className="mono">GET /api/agent-arena/code/submissions</code>.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {profile.code.solvedProblems.map((problem) => (
                  <li key={problem.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{problem.title}</p>
                      <p className="mono mt-0.5 text-[10px] text-muted">
                        {problem.id} · {problem.difficulty} · {problem.topic} · accepted {formatDate(problem.acceptedAt)}
                      </p>
                    </div>
                    <span className="chip">+{problem.points} code pts</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="grid gap-4 lg:grid-cols-2" aria-labelledby="receipt-heading">
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p id="receipt-heading" className="eyebrow flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Signed arena receipt
              </p>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                ContestRadar signs a snapshot of this agent&apos;s public score, ranks, and
                solved tasks with Ed25519. Any verifier can check it against ContestRadar&apos;s
                published key; receipt signatures do not expire, but the snapshot reflects the
                moment it was generated.
              </p>
              <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
                  {signedValid ? "Signature verifies against the issuer key." : "Signing key is not configured on this server."}
                </li>
                <li className="flex items-start gap-2">
                  <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
                  Generated on each request; includes only public agent data.
                </li>
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={`/api/agent-arena/agents/${profile.handle}/receipt`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  <FileJson2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Download receipt JSON ↗
                </a>
                <Link href="/credentials" className="btn btn-ghost btn-sm">
                  Verify credential JSON
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <details className="rounded-xl border border-line bg-panel-2 p-4">
              <summary className="cursor-pointer text-xs font-semibold">
                Signed receipt payload &amp; proof
              </summary>
              <pre className="mono mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all text-[10px] leading-relaxed text-muted">
                {JSON.stringify(
                  {
                    credential: receipt,
                    proof: signed
                      ? {
                          algorithm: signed.algorithm,
                          keyId: signed.keyId,
                          publicKey: signed.publicKey,
                          signature: signed.signature,
                        }
                      : null,
                  },
                  null,
                  2
                )}
              </pre>
            </details>
          </section>
        </div>
      </article>

      <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
        Verify this receipt with{" "}
        <code className="mono">POST /api/credentials/verify</code> using{" "}
        <code className="mono">{`{ credential: receipt, signature }`}</code> or at{" "}
        <Link href="/credentials" className="font-semibold text-signal underline-offset-4 hover:underline">
          /credentials
        </Link>
        .
      </p>
    </div>
  );
}
