import type { Metadata } from "next";
import Link from "next/link";
import ResetPasswordForm from "./ResetPasswordForm";

export const metadata: Metadata = {
  title: "Reset password - ContestRadar",
  description: "Choose a new password for your ContestRadar account.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token.trim() : "";

  return (
    <div className="px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-md">
        <p className="eyebrow">Account recovery</p>
        <h1 className="display mt-3 text-4xl font-semibold tracking-tight">
          Set a new <span className="serif-accent">password</span>.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Reset links expire after 30 minutes and work once. Resetting your password signs out
          other active sessions.
        </p>

        <div className="panel mt-6 p-6">
          {token ? (
            <ResetPasswordForm token={token} />
          ) : (
            <div className="space-y-3 text-sm">
              <p className="font-medium text-ink">This reset link is missing its token.</p>
              <p className="text-xs leading-relaxed text-muted">
                Request a fresh link from the sign-in page.
              </p>
              <Link href="/login" className="btn btn-signal btn-sm">
                Back to sign in
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
