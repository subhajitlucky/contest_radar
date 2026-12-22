"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  LoaderCircle,
  Plus,
  ScanSearch,
  Send,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  PASSPORT_FIELD_META,
  PASSPORT_FIELD_ORDER,
} from "@/lib/passportFieldMeta";

type ResponseSummary = {
  id: string;
  label: string | null;
  fields: string[];
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  status: "active" | "expired" | "revoked";
};

type RequestRow = {
  id: string;
  verifierName: string;
  verifierType: string;
  verifierTypeLabel: string;
  note: string | null;
  requestedFields: string[];
  status: "active" | "expired" | "revoked";
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
  responseCount: number;
  responses: ResponseSummary[];
};

const VERIFIER_TYPES = [
  { value: "company", label: "Company / recruiter" },
  { value: "college", label: "College / university" },
  { value: "club", label: "Club / community" },
  { value: "coach", label: "Coach / mentor" },
  { value: "community", label: "Community organizer" },
  { value: "other", label: "Other verifier" },
] as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function extractCredentialId(raw: string): string | null {
  const trimmed = raw.trim();
  if (UUID_PATTERN.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed, "https://contestradar.local");
    const match = url.pathname.match(/\/verify\/([0-9a-f-]{36})\/?$/i);
    if (match && UUID_PATTERN.test(match[1])) return match[1];
  } catch {
    return null;
  }
  return null;
}

function statusClass(status: string): string {
  if (status === "active" || status === "valid") {
    return "border-emerald-500/35 bg-emerald-500/10 text-emerald-400";
  }
  if (status === "revoked") return "border-hot/40 bg-hot/10 text-hot";
  return "border-line bg-panel-2 text-muted";
}

export default function PassportNetworkHub({
  signedIn,
  initialRequests,
}: {
  signedIn: boolean;
  initialRequests: RequestRow[];
  activeRequestCount: number;
}) {
  const router = useRouter();
  const [lookup, setLookup] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [requests, setRequests] = useState<RequestRow[]>(initialRequests);
  const [verifierName, setVerifierName] = useState("");
  const [verifierType, setVerifierType] = useState("company");
  const [note, setNote] = useState("");
  const [fields, setFields] = useState<string[]>(["handles", "achievements", "credentials"]);
  const [expiresInDays, setExpiresInDays] = useState("30");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [createdLink, setCreatedLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [busyRequest, setBusyRequest] = useState<string | null>(null);

  const submitLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLookupError("");
    const id = extractCredentialId(lookup);
    if (!id) {
      setLookupError("Enter a credential ID or paste a full /verify/<id> link.");
      return;
    }
    router.push(`/verify/${id}`);
  };

  const toggleField = (field: string) => {
    setFields((prev) =>
      prev.includes(field) ? prev.filter((item) => item !== field) : [...prev, field]
    );
  };

  const loadRequests = useCallback(async () => {
    try {
      const response = await fetch("/api/passport/requests", { cache: "no-store" });
      const payload = (await response.json()) as { ok?: boolean; requests?: RequestRow[] };
      if (response.ok && payload.ok) setRequests(payload.requests ?? []);
    } catch {
      // Keep the current list on refresh failure.
    }
  }, []);

  const createRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setCreatedLink("");
    setCopied(false);
    if (fields.length === 0) {
      setError("Select at least one field to request.");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/passport/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verifierName,
          verifierType,
          note: note || null,
          requestedFields: fields,
          expiresInDays: Number(expiresInDays),
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        request?: RequestRow & { token: string; urlPath: string };
      };
      if (!response.ok || !payload.ok || !payload.request) {
        throw new Error(payload.error || "Could not create the verification request.");
      }
      setCreatedLink(`${window.location.origin}${payload.request.urlPath}`);
      setMessage("Verification request created. Copy the link now — it is shown only once.");
      setVerifierName("");
      setNote("");
      setRequests((prev) => [payload.request as RequestRow, ...prev]);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Could not create the verification request."
      );
    } finally {
      setCreating(false);
    }
  };

  const revokeRequest = async (id: string) => {
    setError("");
    setMessage("");
    setBusyRequest(id);
    try {
      const response = await fetch(`/api/passport/requests?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not revoke the verification request.");
      }
      setMessage("Verification request revoked. Any linked response shares were revoked too.");
      await loadRequests();
    } catch (revokeError) {
      setError(
        revokeError instanceof Error
          ? revokeError.message
          : "Could not revoke the verification request."
      );
    } finally {
      setBusyRequest(null);
    }
  };

  const copyCreatedLink = async () => {
    try {
      await navigator.clipboard.writeText(createdLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy the link. Select it and copy manually.");
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-start">
      <div className="space-y-4">
        <section className="panel overflow-hidden" aria-labelledby="lookup-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <div className="flex items-center gap-2">
              <ScanSearch className="h-4 w-4 text-signal" aria-hidden="true" />
              <h2 id="lookup-heading" className="text-sm font-semibold">
                Verify a published credential
              </h2>
            </div>
            <code className="mono text-[10px] text-muted">GET /api/verify/[id]</code>
          </div>
          <form onSubmit={submitLookup} className="space-y-3 p-5">
            <label htmlFor="credential-lookup" className="eyebrow block">
              Credential ID or verify URL
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="credential-lookup"
                value={lookup}
                onChange={(event) => setLookup(event.target.value)}
                placeholder="Paste https://contestradar.vercel.app/verify/… or a UUID"
                className="field mono min-w-0 flex-1 text-xs"
                spellCheck={false}
                autoComplete="off"
              />
              <button type="submit" className="btn btn-signal btn-sm shrink-0">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Open verification
              </button>
            </div>
            {lookupError && (
              <p role="alert" className="flex items-start gap-2 text-xs text-hot">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {lookupError}
              </p>
            )}
            <p className="text-[11px] leading-relaxed text-muted">
              Every published credential has a permanent URL and a JSON endpoint. The page
              checks the signature, revocation state, and expiry live on each request.
            </p>
          </form>
        </section>

        <section className="panel p-5" aria-labelledby="candidate-heading">
          <p className="eyebrow flex items-center gap-2">
            <UserCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            For candidates
          </p>
          <h2 id="candidate-heading" className="mt-2 text-lg font-semibold tracking-tight">
            Publish once, share only what you choose
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Open your Profile to publish credentials from Mastery Gym, Radar Arena, your
            skill graph, and Integrity Passport. Create a selective-disclosure passport share,
            set an expiry, and revoke it any time. You can also answer a verifier&apos;s
            request link with only the fields you approve.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/profile#published-credentials" className="btn btn-outline btn-sm">
              Open published credentials
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link href="/gym" className="btn btn-ghost btn-sm">Mastery Gym</Link>
            <Link href="/arena" className="btn btn-ghost btn-sm">Radar Arena</Link>
            <Link href="/integrity" className="btn btn-ghost btn-sm">Integrity Passport</Link>
          </div>
        </section>

        <section className="panel p-5" aria-labelledby="share-anatomy-heading">
          <p className="eyebrow">What is inside a published credential?</p>
          <h2 id="share-anatomy-heading" className="mt-2 text-lg font-semibold tracking-tight">
            W3C-style JSON + an Ed25519 proof
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-panel-2 p-3">
              <p className="text-xs font-semibold">Signed payload</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                Issuer, issue date, hashed subject id, and type-specific claims such as
                handles, contest rank, Daily Radar completion, or AI-use declaration.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 p-3">
              <p className="text-xs font-semibold">Public proof</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                Ed25519 signature, key id, and public key — verifiable offline against
                ContestRadar&apos;s published signing key and canonical JSON rules.
              </p>
            </div>
          </div>
        </section>
      </div>

      <aside id="verifier-tools" className="space-y-4 lg:sticky lg:top-24">
        {!signedIn ? (
          <section className="panel p-5" aria-labelledby="verifier-signin-heading">
            <p className="eyebrow flex items-center gap-2">
              <Send className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              For verifiers
            </p>
            <h2 id="verifier-signin-heading" className="mt-2 text-lg font-semibold tracking-tight">
              Request verified candidate proof
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Recruiters, colleges, clubs, and coaches can sign in to create a scoped
              verification request. You choose the fields and deadline; the candidate
              decides which requested fields to disclose.
            </p>
            <Link href="/login" className="btn btn-signal btn-sm mt-4">
              Sign in to create a request
            </Link>
          </section>
        ) : (
          <>
            <section className="panel overflow-hidden" aria-labelledby="request-builder-heading">
              <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
                <div className="flex items-center gap-2">
                  <Send className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h2 id="request-builder-heading" className="text-sm font-semibold">
                    New verification request
                  </h2>
                </div>
                <span className="chip">1–90 days</span>
              </div>
              <form onSubmit={createRequest} className="space-y-3 p-5">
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
                {createdLink && (
                  <div className="space-y-2 rounded-xl border border-signal/35 bg-signal/5 p-3">
                    <code className="mono block break-all text-[11px]">{createdLink}</code>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => void copyCreatedLink()}
                      >
                        {copied ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copied ? "Copied" : "Copy request link"}
                      </button>
                      <a
                        href={createdLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-ghost btn-sm"
                      >
                        Preview
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                )}
                <div>
                  <label htmlFor="verifier-name" className="eyebrow">
                    Verifier or organization name
                  </label>
                  <input
                    id="verifier-name"
                    value={verifierName}
                    onChange={(event) => setVerifierName(event.target.value)}
                    maxLength={80}
                    required
                    placeholder="Acme Systems · Campus Hiring"
                    className="field mt-1.5"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_110px]">
                  <div>
                    <label htmlFor="verifier-type" className="eyebrow">
                      Verifier type
                    </label>
                    <select
                      id="verifier-type"
                      value={verifierType}
                      onChange={(event) => setVerifierType(event.target.value)}
                      className="field mt-1.5"
                    >
                      {VERIFIER_TYPES.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="request-days" className="eyebrow">
                      Expires (days)
                    </label>
                    <input
                      id="request-days"
                      type="number"
                      min={1}
                      max={90}
                      required
                      value={expiresInDays}
                      onChange={(event) => setExpiresInDays(event.target.value)}
                      className="field mt-1.5"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="verifier-note" className="eyebrow">
                    Note to candidate (optional)
                  </label>
                  <textarea
                    id="verifier-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={300}
                    rows={2}
                    placeholder="For the final-round portfolio review."
                    className="field mt-1.5 resize-y"
                  />
                </div>
                <fieldset>
                  <legend className="eyebrow">Requested fields</legend>
                  <div className="mt-2 grid gap-2">
                    {PASSPORT_FIELD_ORDER.map((field) => {
                      const meta = PASSPORT_FIELD_META[field];
                      const checked = fields.includes(field);
                      return (
                        <label
                          key={field}
                          className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs ${
                            checked ? "border-signal/45 bg-signal/5" : "border-line"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5 h-3.5 w-3.5 accent-[var(--signal)]"
                            checked={checked}
                            onChange={() => toggleField(field)}
                          />
                          <span>
                            <span className="block font-semibold">{meta.label}</span>
                            <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                              {meta.note}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <button
                  type="submit"
                  disabled={creating || fields.length === 0}
                  className="btn btn-signal btn-sm w-full"
                >
                  {creating ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {creating ? "Creating request…" : "Create request link"}
                </button>
                <p className="text-[10px] leading-relaxed text-muted">
                  The raw request token is shown once; only its SHA-256 hash is stored.
                  Revoking a request also revokes every share submitted for it.
                </p>
              </form>
            </section>

            <section className="panel overflow-hidden" aria-labelledby="sent-requests-heading">
              <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
                <h2 id="sent-requests-heading" className="flex items-center gap-2 text-sm font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-signal" aria-hidden="true" />
                  Your verification requests
                </h2>
                <span className="chip">{requests.length}</span>
              </div>
              {requests.length === 0 ? (
                <p className="px-5 py-4 text-xs text-muted">
                  No verification requests yet. Create one above and send the one-time link
                  to your candidate.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {requests.map((item) => (
                    <li key={item.id} className="space-y-2 px-5 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">{item.verifierName}</p>
                          <p className="mono mt-0.5 text-[10px] uppercase tracking-wider text-muted">
                            {item.verifierTypeLabel} · expires {formatDate(item.expiresAt)}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusClass(
                            item.status
                          )}`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted">
                        Requested: {item.requestedFields.join(", ")}
                      </p>
                      {item.note && (
                        <p className="rounded-lg border border-line bg-panel-2 px-2.5 py-2 text-[11px] text-muted">
                          “{item.note}”
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] text-muted">
                          {item.responseCount} response{item.responseCount === 1 ? "" : "s"} submitted
                        </span>
                        {item.status === "active" && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm text-hot"
                            disabled={busyRequest === item.id}
                            onClick={() => void revokeRequest(item.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {busyRequest === item.id ? "Revoking…" : "Revoke request"}
                          </button>
                        )}
                      </div>
                      {item.responses.length > 0 && (
                        <ul className="space-y-1.5 rounded-xl border border-line bg-panel-2 p-2.5">
                          {item.responses.map((response) => (
                            <li key={response.id} className="text-[10px] leading-relaxed text-muted">
                              <span className="font-semibold text-ink">
                                {response.label ?? "Shared passport"}
                              </span>{" "}
                              · {response.fields.join(", ")} ·{" "}
                              <span className="capitalize">{response.status}</span> ·{" "}
                              {formatDate(response.createdAt)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p className="border-t border-line px-5 py-3 text-[10px] leading-relaxed text-muted">
                Requests do not reveal a candidate&apos;s email. Ask the candidate to send
                their signed share link after they respond.
              </p>
            </section>
          </>
        )}
      </aside>
    </div>
  );
}
