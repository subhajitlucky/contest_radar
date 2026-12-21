"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Headphones,
  LoaderCircle,
  Mic,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Contest } from "@/lib/contestTypes";

type Guardrails = {
  policy: string;
  label: string;
  mode: string;
  allowedActions: string[];
  blockedActions: string[];
  disclosureRequired: boolean;
  canUseAi: boolean;
  summary: string;
};

type AmbientResponse = {
  ok?: boolean;
  error?: string;
  blocked?: boolean;
  action?: string;
  guardrails?: Guardrails;
  contest?: { name: string; platformKey: string; startTime: string } | null;
  disclosureRequired?: boolean;
  reason?: string;
  brief?: { text: string; lines: string[] };
  guidance?: string[];
};

const ACTION_LABELS: Record<string, string> = {
  time_check: "Time check",
  checklist: "Checklist",
  ambient_brief: "Ambient brief",
  edge_cases: "Edge cases",
  stress_test: "Stress test ideas",
  complexity_review: "Complexity review",
  solution_help: "Solution help",
};

const FALLBACK_PLATFORMS = [
  { key: "codeforces", label: "Codeforces" },
  { key: "leetcode", label: "LeetCode" },
  { key: "codechef", label: "CodeChef" },
  { key: "atcoder", label: "AtCoder" },
  { key: "hackerrank", label: "HackerRank" },
];

export default function CopilotGuardrailsPanel({
  contests,
}: {
  contests: Contest[] | null;
}) {
  const contestList = useMemo(() => contests ?? [], [contests]);
  const [selectedKey, setSelectedKey] = useState("");
  const [fallbackPlatform, setFallbackPlatform] = useState("codeforces");
  const [guardrails, setGuardrails] = useState<Guardrails | null>(null);
  const [policyCount, setPolicyCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [result, setResult] = useState<AmbientResponse | null>(null);
  const [ambientOn, setAmbientOn] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [spokenStatus, setSpokenStatus] = useState("");
  const lastSpokenRef = useRef<string>("");

  const selectedContest = useMemo(
    () => contestList.find((contest) => `${contest.platformKey}:${contest.id}` === selectedKey) ?? null,
    [contestList, selectedKey]
  );

  useEffect(() => {
    if (!selectedKey && contestList.length > 0) {
      setSelectedKey(`${contestList[0].platformKey}:${contestList[0].id}`);
    }
  }, [contestList, selectedKey]);

  const platform = selectedContest?.platformKey ?? (contestList.length === 0 ? fallbackPlatform : "");
  const contestId = selectedContest ? String(selectedContest.id) : "";

  const speak = useCallback(
    (text: string) => {
      if (!voiceOn) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        if (lastSpokenRef.current === text) return;
        lastSpokenRef.current = text;
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.02;
        utterance.lang = "en-US";
        window.speechSynthesis.speak(utterance);
        setSpokenStatus("Speaking ambient brief");
      } catch {
        setSpokenStatus("");
      }
    },
    [voiceOn]
  );

  useEffect(() => {
    if (!platform) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ platform });
    if (contestId) params.set("contestId", contestId);
    fetch(`/api/copilot/guardrails?${params.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as {
          ok?: boolean;
          error?: string;
          guardrails?: Guardrails;
          policies?: unknown[];
        };
        if (!response.ok || !payload.ok || !payload.guardrails) {
          throw new Error(payload.error || "Could not load guardrails.");
        }
        if (cancelled) return;
        setGuardrails(payload.guardrails);
        setPolicyCount(Array.isArray(payload.policies) ? payload.policies.length : 0);
      })
      .catch((loadError) => {
        if (cancelled) return;
        setError(loadError instanceof Error ? loadError.message : "Could not load guardrails.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [platform, contestId]);

  const runAction = useCallback(
    async (action: string, options: { speak?: boolean } = {}) => {
      if (!platform) return;
      setRunningAction(action);
      setError("");
      try {
        const response = await fetch("/api/copilot/ambient", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ platform, contestId: contestId || undefined, action }),
        });
        const payload = (await response.json()) as AmbientResponse;
        if (!response.ok || !payload.ok) {
          if (payload.guardrails) setGuardrails(payload.guardrails);
          setResult(payload);
          if (payload.blocked && payload.error) {
            setError(payload.error);
          } else {
            throw new Error(payload.error || "Copilot request failed.");
          }
          return;
        }
        setResult(payload);
        if (payload.guardrails) setGuardrails(payload.guardrails);
        if (options.speak && payload.brief?.text) speak(payload.brief.text);
      } catch (runError) {
        setError(runError instanceof Error ? runError.message : "Copilot request failed.");
      } finally {
        setRunningAction(null);
      }
    },
    [platform, contestId, speak]
  );

  useEffect(() => {
    if (!ambientOn) return;
    void runAction("ambient_brief", { speak: true });
    const interval = window.setInterval(() => {
      void runAction("ambient_brief", { speak: true });
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [ambientOn, runAction]);

  const toggleAmbient = () => {
    setAmbientOn((prev) => {
      const next = !prev;
      if (!next) {
        setSpokenStatus("");
        lastSpokenRef.current = "";
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // ignore
          }
        }
      }
      return next;
    });
  };

  const allowed = guardrails?.allowedActions ?? [];
  const blocked = guardrails?.blockedActions ?? [];

  return (
    <section className="panel overflow-hidden" aria-labelledby="guardrails-heading">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 id="guardrails-heading" className="text-sm font-semibold">
            Policy-aware Copilot guardrails &amp; ambient mode
          </h2>
        </div>
        <span className="mono text-[10px] text-muted">{policyCount} policies recorded</span>
      </div>

      <div className="space-y-4 p-5">
        {contestList.length > 0 ? (
          <div className="max-w-xl">
            <label className="block">
              <span className="eyebrow">Contest to inspect</span>
              <select
                className="field mt-1.5"
                value={selectedKey}
                onChange={(event) => {
                  setSelectedKey(event.target.value);
                  setResult(null);
                  setError("");
                }}
              >
                {contestList.map((contest) => (
                  <option key={`${contest.platformKey}:${contest.id}`} value={`${contest.platformKey}:${contest.id}`}>
                    {contest.platform} · {String(contest.id).slice(0, 24)}
                  </option>
                ))}
              </select>
            </label>
            {selectedContest && (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                <span className="font-semibold text-ink">{selectedContest.name}</span>
                {" · "}
                {new Date(selectedContest.startTime).toLocaleString()}
              </p>
            )}
          </div>
        ) : (
          <label className="block max-w-xs">
            <span className="eyebrow">Platform</span>
            <select
              className="field mt-1.5"
              value={fallbackPlatform}
              onChange={(event) => {
                setFallbackPlatform(event.target.value);
                setResult(null);
              }}
            >
              {FALLBACK_PLATFORMS.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {loading && !guardrails ? (
          <p className="flex items-center gap-2 text-xs text-muted">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin text-signal" aria-hidden="true" />
            Resolving contest AI policy…
          </p>
        ) : guardrails ? (
          <div className="space-y-4">
            <div
              className={`rounded-xl border p-4 ${
                guardrails.canUseAi
                  ? "border-signal/35 bg-signal/5"
                  : "border-amber-500/35 bg-amber-500/5"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip">{guardrails.label}</span>
                {guardrails.disclosureRequired && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-400">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Disclosure required
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted">{guardrails.summary}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="eyebrow flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-signal" aria-hidden="true" />
                    Allowed actions
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {allowed.map((action) => (
                      <button
                        key={action}
                        type="button"
                        className="chip chip-active disabled:opacity-50"
                        onClick={() => void runAction(action)}
                        disabled={runningAction !== null}
                      >
                        {runningAction === action ? "…" : ACTION_LABELS[action] ?? action}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="eyebrow flex items-center gap-1">
                    <Ban className="h-3 w-3 text-hot" aria-hidden="true" />
                    Blocked actions
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {blocked.length === 0 ? (
                      <span className="text-[11px] text-muted">None under this policy</span>
                    ) : (
                      blocked.map((action) => (
                        <span key={action} className="chip opacity-60">
                          {ACTION_LABELS[action] ?? action}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={ambientOn ? "btn btn-signal btn-sm" : "btn btn-outline btn-sm"}
                onClick={toggleAmbient}
              >
                {ambientOn ? (
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {ambientOn ? "Stop ambient mode" : "Start ambient / wearable mode"}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void runAction("ambient_brief", { speak: true })}
                disabled={runningAction !== null}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Speak brief
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setVoiceOn((prev) => !prev);
                  if (voiceOn && typeof window !== "undefined" && "speechSynthesis" in window) {
                    try {
                      window.speechSynthesis.cancel();
                    } catch {
                      // ignore
                    }
                  }
                }}
                aria-pressed={voiceOn}
              >
                {voiceOn ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Voice {voiceOn ? "on" : "off"}
              </button>
              <Link href="/integrity" className="btn btn-ghost btn-sm">
                Record AI use →
              </Link>
            </div>
            {ambientOn && (
              <p className="text-[11px] leading-relaxed text-muted" role="status">
                Ambient mode is on: no-spoiler countdowns and checklist reminders refresh every 60 seconds
                {spokenStatus ? ` · ${spokenStatus}` : ""}. It never reads problem statements or suggests
                solutions.
              </p>
            )}
            {!ambientOn && spokenStatus && (
              <p className="text-[11px] text-muted" role="status">
                {spokenStatus}
              </p>
            )}
          </div>
        ) : null}

        {error && (
          <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
            {error}
          </p>
        )}

        {result?.ok && (result.guidance?.length || result.brief?.lines?.length) && (
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="eyebrow">
              {ACTION_LABELS[result.action ?? ""] ?? result.action ?? "Copilot"}
              {result.disclosureRequired ? " · disclose AI use" : ""}
            </p>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
              {(result.guidance ?? result.brief?.lines ?? []).map((line) => (
                <li key={line}>· {line}</li>
              ))}
            </ul>
            {result.reason && <p className="mt-2 text-[10px] text-muted">{result.reason}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
