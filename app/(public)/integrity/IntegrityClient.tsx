"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import PublishCredentialButton from "@/app/components/PublishCredentialButton";
import {
  BadgeCheck,
  Copy,
  LoaderCircle,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";

type Attestation = {
  id: string;
  platform: string;
  contestId: string;
  contestName: string;
  aiUse: string;
  toolsUsed: string[];
  policy: string;
  policySourceUrl: string | null;
  declaration: string;
  createdAt: string;
  credential?: unknown;
  signed?: {
    algorithm: string;
    keyId: string;
    publicKey: string;
    signature: string;
    valid: boolean;
  } | null;
};

type VerifyResult = {
  id: string;
  platform: string;
  contestId: string;
  contestName: string;
  aiUse: string;
  toolsUsed: string[];
  policy: string;
  declaration: string;
  createdAt: string;
};

const PLATFORMS = [
  { value: "codeforces", label: "Codeforces" },
  { value: "leetcode", label: "LeetCode" },
  { value: "codechef", label: "CodeChef" },
  { value: "atcoder", label: "AtCoder" },
  { value: "hackerrank", label: "HackerRank" },
];

const AI_USE_OPTIONS = [
  { value: "none", label: "No AI used" },
  { value: "limited", label: "Limited AI use (translation / syntax)" },
  { value: "assisted", label: "AI-assisted" },
  { value: "agent-allowed", label: "Autonomous agent used" },
];

const POLICY_LABELS: Record<string, string> = {
  unknown: "Check rules",
  "human-only": "Human-only",
  "limited-ai": "Limited AI",
  "ai-allowed": "AI allowed",
  "ai-assisted-disclosure": "AI · disclose",
};

function formatWhen(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function IntegrityClient({ signedIn }: { signedIn: boolean }) {
  const [attestations, setAttestations] = useState<Attestation[]>([]);
  const [loading, setLoading] = useState(signedIn);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [platform, setPlatform] = useState("codeforces");
  const [contestId, setContestId] = useState("");
  const [contestName, setContestName] = useState("");
  const [aiUse, setAiUse] = useState("none");
  const [toolsUsed, setToolsUsed] = useState("");
  const [declaration, setDeclaration] = useState(
    "I declare I followed the contest's stated rules and AI-use policy."
  );
  const [verifying, setVerifying] = useState(false);
  const [verifyInput, setVerifyInput] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [verified, setVerified] = useState<{
    valid: boolean;
    attestation: VerifyResult;
    keyId: string | null;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!signedIn) return;
    try {
      const response = await fetch("/api/integrity/attestations", { cache: "no-store" });
      const payload = (await response.json()) as {
        ok?: boolean;
        attestations?: Attestation[];
        error?: string;
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not load attestations.");
      setAttestations(payload.attestations ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load attestations.");
    } finally {
      setLoading(false);
    }
  }, [signedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/integrity/attestations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          contestId,
          contestName,
          aiUse,
          toolsUsed,
          declaration,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        attestation?: Attestation;
        note?: string;
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not save attestation.");
      setMessage(
        payload.attestation
          ? `Attested ${payload.attestation.contestName} under ${POLICY_LABELS[payload.attestation.policy] ?? payload.attestation.policy}. ${payload.note ?? ""}`.trim()
          : "Attestation saved."
      );
      setContestId("");
      setContestName("");
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not save attestation.");
    } finally {
      setSubmitting(false);
    }
  };

  const revoke = async (id: string) => {
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/integrity/attestations?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not revoke attestation.");
      setMessage("Attestation revoked.");
      await load();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "Could not revoke attestation.");
    }
  };

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVerifyError("");
    setVerified(null);
    setVerifying(true);
    try {
      const response = await fetch(
        `/api/integrity/verify?id=${encodeURIComponent(verifyInput.trim())}`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as {
        ok?: boolean;
        valid?: boolean;
        attestation?: VerifyResult;
        signed?: { keyId: string } | null;
        error?: string;
      };
      if (!response.ok || !payload.ok || !payload.attestation) {
        throw new Error(payload.error || "Attestation not found or revoked.");
      }
      setVerified({
        valid: Boolean(payload.valid),
        attestation: payload.attestation,
        keyId: payload.signed?.keyId ?? null,
      });
    } catch (verifyFailure) {
      setVerifyError(verifyFailure instanceof Error ? verifyFailure.message : "Verification failed.");
    } finally {
      setVerifying(false);
    }
  };

  const copyCredential = async (attestation: Attestation) => {
    if (!attestation.credential) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          { credential: attestation.credential, ...(attestation.signed ? { signed: attestation.signed } : {}) },
          null,
          2
        )
      );
      setCopiedId(attestation.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError("Could not copy to clipboard.");
    }
  };

  return (
    <div className="space-y-6">
      <section className="panel overflow-hidden" aria-labelledby="verify-heading">
        <div className="flex items-center gap-2 border-b border-line px-5 py-3">
          <Search className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 id="verify-heading" className="text-sm font-semibold">
            Verify any attestation (public)
          </h2>
        </div>
        <div className="space-y-4 p-5">
          <form onSubmit={verify} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1">
              <span className="eyebrow">Attestation ID</span>
              <input
                className="field mt-1.5 font-mono text-xs"
                value={verifyInput}
                onChange={(event) => setVerifyInput(event.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                required
              />
            </label>
            <button type="submit" className="btn btn-signal btn-sm shrink-0" disabled={verifying}>
              {verifying ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Verify
            </button>
          </form>
          <p className="text-[11px] leading-relaxed text-muted">
            Anyone can look up an attestation by ID. The response includes a signed W3C-style credential payload
            and an Ed25519 signature when server signing keys are configured. Integration detail:{" "}
            <code className="mono text-[10px]">GET /api/integrity/verify?id=…</code> or{" "}
            <code className="mono text-[10px]">POST /api/integrity/verify</code> with{" "}
            <code className="mono text-[10px]">{"{ credential, signature, publicKey }"}</code>.
          </p>
          {verifyError && (
            <p role="alert" className="border-l-2 border-hot pl-3 text-xs text-hot">
              {verifyError}
            </p>
          )}
          {verified && (
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                {verified.valid ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                    <BadgeCheck className="h-3 w-3" aria-hidden="true" /> Signature valid
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-hot/40 bg-hot/10 px-2 py-0.5 text-[10px] font-semibold text-hot">
                    Unsigned / invalid
                  </span>
                )}
                <span className="chip">
                  {POLICY_LABELS[verified.attestation.policy] ?? verified.attestation.policy}
                </span>
              </div>
              <h3 className="mt-3 text-base font-semibold">{verified.attestation.contestName}</h3>
              <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                {verified.attestation.platform} · {verified.attestation.contestId} ·{" "}
                {verified.attestation.aiUse} · {formatWhen(verified.attestation.createdAt)}
              </p>
              {verified.attestation.toolsUsed.length > 0 && (
                <p className="mt-2 text-xs text-muted">
                  Tools: {verified.attestation.toolsUsed.join(", ")}
                </p>
              )}
              <p className="mt-2 text-xs leading-relaxed text-muted">
                “{verified.attestation.declaration}”
              </p>
              {verified.keyId && (
                <p className="mono mt-2 text-[10px] text-muted">Signing key: {verified.keyId}</p>
              )}
            </div>
          )}
        </div>
      </section>

      {!signedIn ? (
        <section className="panel flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <p className="eyebrow">Your passport</p>
            <p className="mt-1 text-sm text-muted">
              Sign in to issue an AI-use attestation for each contest you enter and include it in your portable passport.
            </p>
          </div>
          <Link href="/login" className="btn btn-signal btn-sm">
            Sign in
          </Link>
        </section>
      ) : (
        <>
          <section className="panel overflow-hidden" aria-labelledby="attest-heading">
            <div className="flex items-center gap-2 border-b border-line px-5 py-3">
              <ShieldCheck className="h-4 w-4 text-signal" aria-hidden="true" />
              <h2 id="attest-heading" className="text-sm font-semibold">
                Issue an AI-use attestation
              </h2>
            </div>
            <form onSubmit={submit} className="space-y-4 p-5">
              {error && (
                <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
                  {error}
                </p>
              )}
              {message && (
                <p role="status" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
                  {message}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="eyebrow">Platform</span>
                  <select
                    className="field mt-1.5"
                    value={platform}
                    onChange={(event) => setPlatform(event.target.value)}
                  >
                    {PLATFORMS.map((entry) => (
                      <option key={entry.value} value={entry.value}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="eyebrow">Contest ID</span>
                  <input
                    className="field mt-1.5"
                    value={contestId}
                    onChange={(event) => setContestId(event.target.value)}
                    placeholder="e.g. 2047"
                    required
                    maxLength={80}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="eyebrow">Contest name</span>
                  <input
                    className="field mt-1.5"
                    value={contestName}
                    onChange={(event) => setContestName(event.target.value)}
                    placeholder="Codeforces Round 1000 (Div. 2)"
                    required
                    maxLength={200}
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">AI use</span>
                  <select
                    className="field mt-1.5"
                    value={aiUse}
                    onChange={(event) => setAiUse(event.target.value)}
                  >
                    {AI_USE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="eyebrow">Tools used (comma separated)</span>
                  <input
                    className="field mt-1.5"
                    value={toolsUsed}
                    onChange={(event) => setToolsUsed(event.target.value)}
                    placeholder={aiUse === "none" ? "Optional when no AI was used" : "ContestRadar Copilot, spellcheck"}
                    disabled={aiUse === "none"}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="eyebrow">Declaration</span>
                  <textarea
                    className="field mt-1.5 min-h-20"
                    value={declaration}
                    onChange={(event) => setDeclaration(event.target.value)}
                    maxLength={300}
                    required
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-xl text-[11px] leading-relaxed text-muted">
                  Attestations are checked against the recorded contest policy. Helper-only declarations can be issued
                  even for human-only rounds; AI-use claims are blocked when the policy forbids them.
                </p>
                <button type="submit" className="btn btn-signal btn-sm" disabled={submitting}>
                  {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  Sign attestation
                </button>
              </div>
            </form>
          </section>

          <section className="panel overflow-hidden" aria-labelledby="list-heading">
            <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
              <h2 id="list-heading" className="text-sm font-semibold">
                Your active attestations
              </h2>
              <span className="mono text-[10px] text-muted">{attestations.length} issued</span>
            </div>
            <div className="p-5">
              {loading ? (
                <p className="text-xs text-muted">Loading attestations…</p>
              ) : attestations.length === 0 ? (
                <p className="text-xs leading-relaxed text-muted">
                  No attestations yet. Issue one after each contest to build a verifiable integrity trail.
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {attestations.map((attestation) => (
                    <li key={attestation.id} className="space-y-2 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{attestation.contestName}</p>
                          <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                            {attestation.platform} · {attestation.contestId} · {formatWhen(attestation.createdAt)}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="chip">{attestation.aiUse}</span>
                            <span className="chip">
                              Policy: {POLICY_LABELS[attestation.policy] ?? attestation.policy}
                            </span>
                            {attestation.signed?.valid && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                                <BadgeCheck className="h-3 w-3" aria-hidden="true" /> signed
                              </span>
                            )}
                            {!attestation.signed && (
                              <span className="text-[10px] text-muted">signing key not configured</span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {attestation.credential !== undefined && attestation.credential !== null && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => void copyCredential(attestation)}
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              {copiedId === attestation.id ? "Copied" : "Copy credential"}
                            </button>
                          )}
                          <PublishCredentialButton
                            credentialType="integrity_attestation"
                            sourceKey={attestation.id}
                            label="Publish"
                            compact
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm text-hot"
                            onClick={() => void revoke(attestation.id)}
                            aria-label={`Revoke attestation for ${attestation.contestName}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <p className="mono text-[10px] text-muted">ID: {attestation.id}</p>
                      <p className="text-xs leading-relaxed text-muted">“{attestation.declaration}”</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
