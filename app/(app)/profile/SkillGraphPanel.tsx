"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, Copy, Download, ShieldCheck } from "lucide-react";
import { HANDLES_UPDATED_EVENT } from "@/lib/performance";

type SkillEntry = {
  platform: string;
  platformLabel: string;
  handle: string;
  rating: number | null;
  maxRating: number | null;
  contestsCount: number;
  verified: boolean;
  tier: { label: string; level: number };
  profileUrl: string;
};

type Graph = {
  linkedCount: number;
  verifiedCount: number;
  ratedCount: number;
  overall: { label: string; level: number };
  strongestPlatform: string | null;
  platforms: SkillEntry[];
};

export default function SkillGraphPanel() {
  const [graph, setGraph] = useState<Graph | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [verifyPlatform, setVerifyPlatform] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/user/skill-graph", { cache: "no-store" });
      const payload = (await response.json()) as { ok?: boolean; error?: string; graph?: Graph };
      if (!response.ok || !payload.ok || !payload.graph) throw new Error(payload.error || "Could not load skill graph.");
      setGraph(payload.graph);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load skill graph.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onHandlesUpdated = () => {
      void load();
    };
    window.addEventListener(HANDLES_UPDATED_EVENT, onHandlesUpdated);
    return () => window.removeEventListener(HANDLES_UPDATED_EVENT, onHandlesUpdated);
  }, [load]);

  const startVerify = async (platform: string) => {
    setBusy(`start:${platform}`);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/user/handles/${encodeURIComponent(platform)}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string; code?: string; instructions?: string };
      if (!response.ok || !payload.ok || !payload.code) throw new Error(payload.error || "Could not start verification.");
      setVerifyPlatform(platform);
      setCode(payload.code);
      setInstructions(payload.instructions || "");
      setCopied(false);
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : "Could not start verification.");
    } finally {
      setBusy(null);
    }
  };

  const checkVerify = async (platform: string) => {
    setBusy(`check:${platform}`);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/user/handles/${encodeURIComponent(platform)}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check" }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string; verified?: boolean };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Verification failed.");
      setMessage("Codeforces handle verified.");
      setVerifyPlatform(null);
      setCode("");
      setInstructions("");
      await load();
    } catch (checkError) {
      setError(checkError instanceof Error ? checkError.message : "Verification failed.");
    } finally {
      setBusy(null);
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Unified skill graph &amp; verification</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(graph?.linkedCount ?? 0) > 0 && (
            <Link href="/credentials" className="btn btn-ghost btn-sm">
              Verify
            </Link>
          )}
          {graph && graph.linkedCount > 0 && (
            <a href="/api/user/credential" target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Signed credential JSON
            </a>
          )}
        </div>
      </div>

      <div className="space-y-4 p-5">
        {error && <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">{message}</p>}
        {loading ? (
          <p className="text-xs text-muted">Loading skill graph…</p>
        ) : !graph || graph.linkedCount === 0 ? (
          <p className="text-xs leading-relaxed text-muted">
            Link at least one platform handle above to build your unified skill graph and request a signed credential.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Overall tier</p>
                <p className="mt-1 text-xl font-semibold">{graph.overall.label}</p>
                <p className="mt-1 text-[11px] text-muted">Heuristic from linked ratings · not official</p>
              </div>
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Linked handles</p>
                <p className="mt-1 text-xl font-semibold">{graph.linkedCount}</p>
                <p className="mt-1 text-[11px] text-muted">{graph.ratedCount} rated</p>
              </div>
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Verified</p>
                <p className="mt-1 text-xl font-semibold">{graph.verifiedCount}</p>
                <p className="mt-1 text-[11px] text-muted">Codeforces proof-of-control</p>
              </div>
            </div>

            <ul className="divide-y divide-line rounded-xl border border-line">
              {graph.platforms.map((entry) => (
                <li key={entry.platform} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="platform-dot" aria-hidden="true" />
                      <a href={entry.profileUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold hover:text-signal">
                        {entry.platformLabel} · {entry.handle}
                      </a>
                      {entry.verified && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                          <BadgeCheck className="h-3 w-3" aria-hidden="true" /> Verified
                        </span>
                      )}
                    </div>
                    <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                      {entry.rating !== null ? `Rating ${entry.rating}` : "Unrated"} · {entry.tier.label}
                    </p>
                  </div>
                  {!entry.verified && entry.platform === "codeforces" && (
                    <button type="button" onClick={() => startVerify(entry.platform)} disabled={busy !== null} className="btn btn-outline btn-sm">
                      {busy === `start:${entry.platform}` ? "Starting…" : "Verify handle"}
                    </button>
                  )}
                </li>
              ))}
            </ul>

            {verifyPlatform === "codeforces" && code && (
              <div className="rounded-xl border border-signal/40 bg-panel-2 p-4">
                <p className="eyebrow">Verify Codeforces ownership</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">{instructions}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <code className="mono rounded-md border border-line bg-panel px-2.5 py-1.5 text-sm font-bold text-signal">{code}</code>
                  <button type="button" onClick={copyCode} className="btn btn-outline btn-sm">
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {copied ? "Copied" : "Copy code"}
                  </button>
                  <button type="button" onClick={() => checkVerify("codeforces")} disabled={busy !== null} className="btn btn-signal btn-sm">
                    {busy === "check:codeforces" ? "Checking…" : "I updated my name — verify"}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
