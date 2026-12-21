"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";

type VerifiedCredential = {
  issuer?: string;
  issuedAt?: string;
  version?: number;
  type?: string[];
  subject?: {
    overallLevel?: string;
    overallRank?: number;
    verifiedHandles?: number;
    linkedHandles?: number;
    handles?: Array<{
      platform?: string;
      handle?: string;
      rating?: number | null;
      tier?: string;
      verified?: boolean;
    }>;
  };
};

type VerifyResult = {
  valid: boolean;
  algorithm?: string;
  keyId?: string;
  credential?: VerifiedCredential;
};

function parseBundle(raw: string):
  | { ok: true; credential: unknown; signature: string }
  | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Paste a signed credential JSON first." };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "That is not valid JSON. Paste the full credential file." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "The credential must be a JSON object." };
  }
  const record = parsed as Record<string, unknown>;
  if (
    !record.credential ||
    typeof record.credential !== "object" ||
    typeof record.signature !== "string"
  ) {
    return {
      ok: false,
      error: "Expected { credential, signature } from the Signed credential JSON export.",
    };
  }
  return {
    ok: true,
    credential: record.credential,
    signature: record.signature,
  };
}

export default function CredentialVerifier() {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<VerifyResult | null>(null);

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setResult(null);
    const bundle = parseBundle(input);
    if (!bundle.ok) {
      setError(bundle.error);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/credentials/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credential: bundle.credential,
          signature: bundle.signature,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        valid?: boolean;
        error?: string;
        algorithm?: string;
        keyId?: string;
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not verify that credential.");
      }
      setResult({
        valid: Boolean(payload.valid),
        algorithm: payload.algorithm,
        keyId: payload.keyId,
        credential: payload.valid
          ? (bundle.credential as VerifiedCredential)
          : undefined,
      });
    } catch (verifyError) {
      setError(
        verifyError instanceof Error ? verifyError.message : "Could not verify that credential.",
      );
    } finally {
      setBusy(false);
    }
  };

  const subject = result?.valid ? result.credential?.subject : null;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <h2 className="text-sm font-semibold">Credential verifier</h2>
        <code className="mono text-[10px] text-muted">Ed25519 · canonical JSON</code>
      </div>

      <form onSubmit={verify} className="space-y-3 p-5">
        <div>
          <label htmlFor="credential-json" className="eyebrow">
            Signed credential JSON
          </label>
          <textarea
            id="credential-json"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            rows={9}
            spellCheck={false}
            placeholder={'{ "credential": { ... }, "signature": "…", "publicKey": "…" }'}
            className="field mono mt-1.5 min-h-[180px] resize-y text-[11px] leading-relaxed"
          />
          <p className="mt-1.5 text-[11px] text-muted">
            Paste the entire JSON file downloaded from Profile → Skill graph → Signed
            credential JSON. The signature is checked against ContestRadar&apos;s published
            verification key; keys embedded in the file are not trusted.
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={busy} className="btn btn-signal btn-sm">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? "Verifying…" : "Verify credential"}
          </button>
          <button
            type="button"
            onClick={() => {
              setInput("");
              setError("");
              setResult(null);
            }}
            disabled={busy}
            className="btn btn-ghost btn-sm"
          >
            Clear
          </button>
        </div>
      </form>

      {result && (
        <div
          role="status"
          aria-live="polite"
          className={`border-t px-5 py-4 ${
            result.valid
              ? "border-signal/30 bg-signal/5"
              : "border-hot/40 bg-hot/10"
          }`}
        >
          {result.valid ? (
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Signature valid
              </p>
              {subject && (
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="eyebrow">Subject</dt>
                    <dd className="mt-1 text-sm font-semibold">
                      {subject.overallLevel ?? "Unknown"} · level {subject.overallRank ?? 0}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-muted">
                      {subject.verifiedHandles ?? 0} verified of {subject.linkedHandles ?? 0}{" "}
                      linked handle{(subject.linkedHandles ?? 0) === 1 ? "" : "s"}
                    </dd>
                  </div>
                  <div>
                    <dt className="eyebrow">Issued</dt>
                    <dd className="mono mt-1 text-[11px] text-ink">
                      {result.credential?.issuedAt ?? "Unknown"}
                    </dd>
                    <dd className="mono mt-0.5 break-all text-[10px] text-muted">
                      Issuer: {result.credential?.issuer ?? "Unknown"}
                    </dd>
                  </div>
                  {Array.isArray(subject.handles) && subject.handles.length > 0 && (
                    <div className="sm:col-span-2">
                      <dt className="eyebrow">Handles</dt>
                      <dd className="mt-1.5 flex flex-wrap gap-1.5">
                        {subject.handles.map((handle, index) => (
                          <span
                            key={`${handle.platform ?? "platform"}-${handle.handle ?? index}`}
                            className="chip px-2 py-0.5 text-[10px]"
                          >
                            {handle.platform} · {handle.handle}
                            {handle.tier ? ` · ${handle.tier}` : ""}
                            {handle.verified ? " · verified" : ""}
                          </span>
                        ))}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          ) : (
            <p className="flex items-center gap-2 text-sm font-semibold text-hot">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              Signature invalid
            </p>
          )}
          {!result.valid && (
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              The credential was not signed by ContestRadar&apos;s published verification key,
              or its contents or signature were changed. Keys embedded in the pasted JSON are
              not trusted.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
