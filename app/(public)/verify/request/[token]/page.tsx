import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  Clock,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import {
  VERIFICATION_REQUEST_TOKEN_PATTERN,
  VERIFIER_TYPE_LABELS,
  isVerifierType,
} from "@/lib/passportNetwork";
import { readVerificationRequestByToken } from "@/lib/passportNetworkStore";
import VerificationRequestResponder from "./VerificationRequestResponder";

export const metadata: Metadata = {
  title: "Respond to a verification request - ContestRadar",
  description:
    "Review a verifier's requested passport fields and share only what you consent to disclose.",
};

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ token: string }> };

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default async function VerificationRequestPage({ params }: PageProps) {
  const { token } = await params;
  const [user, request] = await Promise.all([
    getSessionUser().catch(() => null),
    (async () => {
      if (!token || !VERIFICATION_REQUEST_TOKEN_PATTERN.test(token)) return null;
      try {
        return await readVerificationRequestByToken(token);
      } catch (error) {
        console.error(
          "[verify/request page] read failed:",
          error instanceof Error ? error.message : error
        );
        return null;
      }
    })(),
  ]);

  if (!request) {
    return (
      <div className="mx-auto w-full max-w-[900px] px-5 py-16 sm:px-8">
        <div className="panel p-8 text-center">
          <ShieldAlert className="mx-auto h-6 w-6 text-hot" aria-hidden="true" />
          <h1 className="display mt-4 text-3xl font-bold tracking-[-0.04em]">
            Verification request unavailable.
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            This request link does not exist or has been withdrawn by the verifier. Ask them
            to create a new verification request.
          </p>
          <Link href="/verify" className="btn btn-outline btn-sm mt-5">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to verification hub
          </Link>
        </div>
      </div>
    );
  }

  const verifierTypeLabel = isVerifierType(request.verifierType)
    ? VERIFIER_TYPE_LABELS[request.verifierType]
    : request.verifierTypeLabel;

  if (request.status !== "active") {
    return (
      <div className="mx-auto w-full max-w-[900px] px-5 py-16 sm:px-8">
        <div className="panel p-8 text-center">
          <Clock className="mx-auto h-6 w-6 text-amber-400" aria-hidden="true" />
          <h1 className="display mt-4 text-3xl font-bold tracking-[-0.04em]">
            This request is {request.status}.
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            {request.status === "revoked"
              ? "The verifier withdrew this request, and any response shares linked to it were revoked."
              : "The response window closed on " + formatDate(request.expiresAt) + "."}
          </p>
          <Link href="/verify" className="btn btn-outline btn-sm mt-5">
            Back to verification hub
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 py-10 sm:px-8">
      <div className="mb-4">
        <Link href="/verify" className="btn btn-ghost btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Verification hub
        </Link>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:items-start">
        <article className="panel overflow-hidden">
          <div className="border-b border-line p-5 sm:p-6">
            <p className="eyebrow flex items-center gap-2">
              <Send className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Verification request
            </p>
            <h1 className="display mt-3 text-3xl font-bold tracking-[-0.045em] sm:text-4xl">
              {request.verifierName} wants to verify your skills.
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {verifierTypeLabel} · requested {formatDate(request.createdAt)} · expires{" "}
              {formatDate(request.expiresAt)}
            </p>
            {request.note && (
              <p className="mt-4 rounded-xl border border-line bg-panel-2 p-3.5 text-xs leading-relaxed text-muted">
                “{request.note}”
              </p>
            )}
          </div>
          <div className="space-y-4 p-5 sm:p-6">
            <div>
              <p className="eyebrow">Requested fields</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {request.requestedFields.map((field) => (
                  <li key={field} className="chip">
                    {field}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                You stay in control
              </p>
              <ul className="mt-2 space-y-2 text-xs leading-relaxed text-muted">
                <li>• You can deselect any requested field before sharing.</li>
                <li>• Your response is a separate signed share link that expires with this request.</li>
                <li>• Your email and account id are never included in the share.</li>
                <li>• You can revoke the response link later from Profile → Passport.</li>
              </ul>
            </div>
          </div>
        </article>

        <div className="space-y-4 lg:sticky lg:top-24">
          <VerificationRequestResponder
            token={token}
            verifierName={request.verifierName}
            requestedFields={request.requestedFields}
            signedIn={Boolean(user)}
          />
          <section className="panel p-4">
            <p className="eyebrow flex items-center gap-2">
              <BadgeCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              What happens next?
            </p>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              The verifier can see that a response was submitted and which fields it
              disclosed. Send them the share link you create; they can open it without a
              ContestRadar account and check your published credentials live.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
