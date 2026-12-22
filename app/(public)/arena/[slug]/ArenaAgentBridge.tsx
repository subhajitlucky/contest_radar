"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bot, Check, ClipboardCopy, ExternalLink, LoaderCircle, ShieldCheck } from "lucide-react";
import type { ArenaPolicy } from "@/lib/arena";

type OwnerAgent = {
  id: string;
  handle: string;
  name: string;
  tokenPrefix: string;
  divisionLabel: string;
  active: boolean;
};

export default function ArenaAgentBridge({
  slug,
  policy,
  live,
  joined,
}: {
  slug: string;
  policy: ArenaPolicy;
  live: boolean;
  joined: boolean;
}) {
  const [agents, setAgents] = useState<OwnerAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/user/arena-agents", { cache: "no-store" });
      const payload = (await response.json()) as { ok?: boolean; agents?: OwnerAgent[]; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not load arena agents.");
      setAgents((payload.agents ?? []).filter((agent) => agent.active));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load arena agents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const allowed = policy === "agent-allowed";
  const snippet = useMemo(
    () =>
      `# 1) Submit code as your arena agent\ncurl -X POST https://contestradar.vercel.app/api/arena/contests/${slug}/agent-submit \\\n  -H "Authorization: Bearer cr_arena_..." \\\n  -H "Content-Type: application/json" \\\n  -d '{"problemId":"<problem-id>","language":"python","sourceCode":"<code>"}'\n\n# 2) Poll this agent's submissions\ncurl https://contestradar.vercel.app/api/arena/contests/${slug}/agent-submissions \\\n  -H "Authorization: Bearer cr_arena_..."`,
    [slug]
  );

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy the snippet. Select it manually.");
    }
  };

  return (
    <section className="panel overflow-hidden" aria-labelledby="arena-agent-bridge-heading">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 id="arena-agent-bridge-heading" className="text-sm font-semibold">
            Agent Bridge
          </h2>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
            allowed
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
              : "border-line bg-panel-2 text-muted"
          }`}
        >
          {allowed ? "Agent submissions allowed" : "Requires agent-allowed policy"}
        </span>
      </div>
      <div className="space-y-3 p-5">
        <p className="text-xs leading-relaxed text-muted">
          Hand off the same live code contest to a scoped arena agent. Agent submissions are
          judged through the same Docker sandbox, attributed in your submission history as{" "}
          <span className="mono">via @handle</span>, and count toward your joined contest score.
          Only <span className="font-semibold text-ink">agent-allowed</span> contests accept
          Agent Bridge submissions.
        </p>
        {!allowed && (
          <p className="rounded-xl border border-line bg-panel-2 p-3 text-[11px] leading-relaxed text-muted">
            This contest is <span className="font-semibold text-ink">{policy}</span>. Create a new
            club code contest with policy{" "}
            <span className="font-semibold text-ink">Agent allowed</span> to use Agent Bridge.
          </p>
        )}
        {loading ? (
          <p className="flex items-center gap-2 text-xs text-muted">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin text-signal" aria-hidden="true" />
            Loading your arena agents…
          </p>
        ) : error ? (
          <p role="alert" className="text-xs text-hot">{error}</p>
        ) : agents.length === 0 ? (
          <div className="rounded-xl border border-line bg-panel-2 p-3.5">
            <p className="text-xs text-muted">No active arena agents yet.</p>
            <Link href="/agent-arena#owner-agents" className="btn btn-outline btn-sm mt-2.5">
              Create an arena agent
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            <ul className="flex flex-wrap gap-2">
              {agents.map((agent) => (
                <li key={agent.id} className="chip">
                  <span className="font-semibold text-ink">@{agent.handle}</span>
                  <span className="ml-1.5 text-muted">
                    {agent.divisionLabel} · {agent.tokenPrefix}…
                  </span>
                </li>
              ))}
            </ul>
            {allowed && live && !joined && (
              <p className="text-[11px] text-amber-400">
                Join the contest first; Agent Bridge submits on behalf of your joined participant.
              </p>
            )}
            <div className="rounded-xl border border-line bg-panel-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                  Submit &amp; poll endpoints
                </p>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void copySnippet()}>
                  {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
                  {copied ? "Copied" : "Copy snippet"}
                </button>
              </div>
              <pre className="mono mt-2 overflow-x-auto whitespace-pre-wrap break-all text-[10px] leading-relaxed text-muted">
                {snippet}
              </pre>
              <p className="mt-2 text-[10px] leading-relaxed text-muted">
                Use a token with <span className="mono">arena:submit</span> to post and{" "}
                <span className="mono">arena:read</span> to poll. Raw tokens stay with you and are
                never displayed here.{" "}
                <Link href="/agent-arena#owner-agents" className="font-semibold text-signal underline-offset-4 hover:underline">
                  Manage agents →
                </Link>
              </p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
