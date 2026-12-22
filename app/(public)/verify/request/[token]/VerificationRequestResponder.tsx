"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  ClipboardCopy,
  ExternalLink,
  LoaderCircle,
  LockKeyhole,
  Share2,
} from "lucide-react";
import {
  PASSPORT_FIELD_META,
  PASSPORT_FIELD_ORDER,
} from "@/lib/passportFieldMeta";

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function VerificationRequestResponder({
  token,
  verifierName,
  requestedFields,
  signedIn,
}: {
  token: string;
  verifierName: string;
  requestedFields: string[];
  signedIn: boolean;
}) {
  const orderedRequested = PASSPORT_FIELD_ORDER.filter((field) =>
    requestedFields.includes(field)
  );
  const [fields, setFields] = useState<string[]>(orderedRequested);
  const [label, setLabel] = useState(`Verification response for ${verifierName}`);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdLink, setCreatedLink] = useState("");
  const [result, setResult] = useState<{
    fields: string[];
    expiresAt: string | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  if (!signedIn) {
    return (
      <section className="panel overflow-hidden" aria-labelledby="respond-signin-heading">
        <div className="flex items-center gap-2 border-b border-line px-5 py-3">
          <LockKeyhole className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 id="respond-signin-heading" className="text-sm font-semibold">
            Sign in to respond
          </h2>
        </div>
        <div className="space-y-3 p-5">
          <p className="text-xs leading-relaxed text-muted">
            Responses are signed with your ContestRadar account so the verifier can trust the
            disclosure. Sign in first, then reopen this request link from your browser history
            or ask the verifier to resend it.
          </p>
          <Link href="/login" className="btn btn-signal btn-sm">
            Sign in to continue
          </Link>
        </div>
      </section>
    );
  }

  const toggleField = (field: string) => {
    setFields((prev) =>
      prev.includes(field) ? prev.filter((item) => item !== field) : [...prev, field]
    );
  };

  const respond = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setCreatedLink("");
    if (fields.length === 0) {
      setError("Select at least one field to disclose.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/passport/requests/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, fields, label: label || null }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        share?: { urlPath: string; fields: string[]; expiresAt: string | null };
      };
      if (!response.ok || !payload.ok || !payload.share) {
        throw new Error(payload.error || "Could not create the verification response.");
      }
      setCreatedLink(`${window.location.origin}${payload.share.urlPath}`);
      setResult({ fields: payload.share.fields, expiresAt: payload.share.expiresAt });
    } catch (respondError) {
      setError(
        respondError instanceof Error
          ? respondError.message
          : "Could not create the verification response."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(createdLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy the link. Select it and copy manually.");
    }
  };

  return (
    <section className="panel overflow-hidden" aria-labelledby="respond-heading">
      <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <Share2 className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 id="respond-heading" className="text-sm font-semibold">
            Create your response
          </h2>
        </div>
        <span className="chip">{orderedRequested.length} requested</span>
      </div>
      {result ? (
        <div className="space-y-3 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
            <Check className="h-4 w-4" aria-hidden="true" />
            Signed response ready
          </p>
          <p className="text-xs leading-relaxed text-muted">
            Disclosed fields: {result.fields.join(", ")}. Expires{" "}
            {formatDate(result.expiresAt)}. Send this link to {verifierName}.
          </p>
          <code className="mono block break-all rounded-xl border border-signal/35 bg-signal/5 p-3 text-[11px]">
            {createdLink}
          </code>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-signal btn-sm" onClick={() => void copyLink()}>
              {copied ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy share link"}
            </button>
            <a
              href={createdLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-outline btn-sm"
            >
              Open shared passport
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setResult(null);
              setCreatedLink("");
              setCopied(false);
            }}
          >
            Adjust fields and create another
          </button>
        </div>
      ) : (
        <form onSubmit={respond} className="space-y-3 p-5">
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          <fieldset>
            <legend className="eyebrow">Fields to disclose</legend>
            <div className="mt-2 grid gap-2">
              {orderedRequested.map((field) => {
                const meta = PASSPORT_FIELD_META[field] ?? {
                  label: field,
                  note: "Passport field requested by the verifier",
                };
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
          <div>
            <label htmlFor="response-label" className="eyebrow">
              Share label (optional)
            </label>
            <input
              id="response-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              maxLength={80}
              className="field mt-1.5"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || fields.length === 0}
            className="btn btn-signal btn-sm w-full"
          >
            {submitting ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {submitting ? "Signing response…" : "Create signed share link"}
          </button>
          <p className="text-[10px] leading-relaxed text-muted">
            Only checked fields are signed into the share. The verifier cannot read anything
            else from your passport.
          </p>
        </form>
      )}
    </section>
  );
}
