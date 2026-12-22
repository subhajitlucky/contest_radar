"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Check,
  ClipboardCopy,
  ExternalLink,
  LoaderCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";

type PublishedCredential = {
  id: string;
  credentialType: string;
  sourceKey: string;
  title: string;
  issuedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  status: "valid" | "revoked" | "expired" | "invalid";
  verifyPath: string;
  badgePath: string;
};

type EligibleSource = {
  credentialType: string;
  sourceKey: string;
  title: string;
  meta: string;
};

const TYPE_LABELS: Record<string, string> = {
  skill: "Skill",
  arena_result: "Arena result",
  daily_radar: "Daily Radar",
  integrity_attestation: "Integrity",
};

function formatDate(value: string | null): string {
  if (!value) return "No expiry";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function statusClass(status: string): string {
  if (status === "valid") return "border-emerald-500/35 bg-emerald-500/10 text-emerald-400";
  if (status === "revoked" || status === "invalid") return "border-hot/40 bg-hot/10 text-hot";
  return "border-line bg-panel-2 text-muted";
}

export default function PublishedCredentialsPanel() {
  const [credentials, setCredentials] = useState<PublishedCredential[]>([]);
  const [eligible, setEligible] = useState<EligibleSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/user/credentials", { cache: "no-store" });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        credentials?: PublishedCredential[];
        eligible?: EligibleSource[];
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not load published credentials.");
      }
      setCredentials(payload.credentials ?? []);
      setEligible(payload.eligible ?? []);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load published credentials."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const publish = async (source: EligibleSource) => {
    const key = `${source.credentialType}:${source.sourceKey}`;
    setError("");
    setMessage("");
    setBusyKey(key);
    try {
      const response = await fetch("/api/user/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credentialType: source.credentialType,
          sourceKey: source.sourceKey,
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string; created?: boolean };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not publish the credential.");
      }
      setMessage(
        payload.created === false
          ? "An active credential already exists for this source. Its verification link is ready."
          : "Credential published. Its public verification URL and badge are live."
      );
      await load();
    } catch (publishError) {
      setError(
        publishError instanceof Error
          ? publishError.message
          : "Could not publish the credential."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const revoke = async (id: string) => {
    setError("");
    setMessage("");
    setBusyKey(id);
    try {
      const response = await fetch(`/api/user/credentials?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not revoke the credential.");
      }
      setMessage("Credential revoked. Public verification and badges now show Revoked.");
      await load();
    } catch (revokeError) {
      setError(
        revokeError instanceof Error
          ? revokeError.message
          : "Could not revoke the credential."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const copyVerifyLink = async (credential: PublishedCredential) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${credential.verifyPath}`);
      setCopiedId(credential.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError("Could not copy the link.");
    }
  };

  const activeBySource = new Map(
    credentials
      .filter((credential) => credential.status === "valid")
      .map((credential) => [`${credential.credentialType}:${credential.sourceKey}`, credential])
  );

  return (
    <div id="published-credentials" className="panel scroll-mt-24 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Published credentials</h2>
        </div>
        <Link href="/verify" className="btn btn-ghost btn-sm">
          Verification hub
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="space-y-5 p-5">
        <p className="text-xs leading-relaxed text-muted">
          Publish stable, Ed25519-signed credentials from your owned activity. Each one gets a
          public verification page, a live JSON endpoint, and an SVG badge that flips to
          Revoked or Expired automatically.
        </p>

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
        {loading && (
          <p className="flex items-center gap-2 text-xs text-muted">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin text-signal" aria-hidden="true" />
            Loading published credentials…
          </p>
        )}

        {!loading && (
          <>
            <section aria-labelledby="eligible-credentials-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p id="eligible-credentials-heading" className="eyebrow">
                  Eligible to publish
                </p>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh
                </button>
              </div>
              {eligible.length === 0 ? (
                <p className="mt-2 rounded-xl border border-line bg-panel-2 p-3 text-xs leading-relaxed text-muted">
                  Nothing eligible yet. Link a platform handle in your skill graph, complete a
                  Daily Radar day, finish a Radar Arena contest, or issue an Integrity
                  attestation, then come back here.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                  {eligible.map((source) => {
                    const key = `${source.credentialType}:${source.sourceKey}`;
                    const active = activeBySource.get(key);
                    return (
                      <li
                        key={key}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold">{source.title}</p>
                          <p className="mono mt-0.5 text-[10px] uppercase tracking-wider text-muted">
                            {TYPE_LABELS[source.credentialType] ?? source.credentialType} ·{" "}
                            {source.meta}
                          </p>
                        </div>
                        {active ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                              <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                              Published
                            </span>
                            <Link href={active.verifyPath} className="btn btn-outline btn-sm">
                              Verify
                            </Link>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-signal btn-sm shrink-0"
                            disabled={busyKey === key}
                            onClick={() => void publish(source)}
                          >
                            {busyKey === key ? (
                              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {busyKey === key ? "Publishing…" : "Publish"}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="my-credentials-heading">
              <p id="my-credentials-heading" className="eyebrow">
                Your published credentials ({credentials.length})
              </p>
              {credentials.length === 0 ? (
                <p className="mt-2 text-xs text-muted">
                  No credentials published yet. Publish one above to get a permanent
                  verification link.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                  {credentials.map((credential) => (
                    <li key={credential.id} className="space-y-2 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold">{credential.title}</p>
                          <p className="mono mt-0.5 text-[10px] uppercase tracking-wider text-muted">
                            {TYPE_LABELS[credential.credentialType] ?? credential.credentialType} ·
                            issued {formatDate(credential.issuedAt)} · expires{" "}
                            {formatDate(credential.expiresAt)}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusClass(
                            credential.status
                          )}`}
                        >
                          {credential.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={credential.verifyPath} className="btn btn-outline btn-sm">
                          Verify page
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void copyVerifyLink(credential)}
                        >
                          {copiedId === credential.id ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {copiedId === credential.id ? "Copied" : "Copy link"}
                        </button>
                        {credential.status === "valid" && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm text-hot"
                            disabled={busyKey === credential.id}
                            onClick={() => void revoke(credential.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {busyKey === credential.id ? "Revoking…" : "Revoke"}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
