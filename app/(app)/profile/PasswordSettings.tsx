"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";

export default function PasswordSettings({
  initialHasPassword,
}: {
  initialHasPassword: boolean;
}) {
  const [hasPassword, setHasPassword] = useState(initialHasPassword);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/user/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(hasPassword ? { currentPassword } : {}),
          newPassword,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not update the password.");
      }
      setHasPassword(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage(payload.message || "Password updated.");
    } catch (updateError) {
      setError(
        updateError instanceof Error ? updateError.message : "Could not update the password.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Password sign-in</h2>
        </div>
        <span
          className={`mono text-[10px] uppercase tracking-wider ${
            hasPassword ? "text-emerald-400" : "text-muted"
          }`}
        >
          {hasPassword ? "Enabled" : "Not set"}
        </span>
      </div>

      <div className="space-y-4 p-5">
        <p className="text-xs leading-relaxed text-muted">
          {hasPassword
            ? "Change the password you use to sign in without waiting for an email link. Changing it signs out other sessions."
            : "Set a password to sign in directly with your email. You can still use email sign-in links."}
        </p>

        {error && (
          <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
            {error}
          </p>
        )}
        {message && (
          <p role="status" aria-live="polite" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
            {message}
          </p>
        )}

        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          {hasPassword && (
            <div className="sm:col-span-2">
              <label htmlFor="current-password" className="eyebrow">
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                className="field mt-1.5"
              />
            </div>
          )}
          <div>
            <label htmlFor="new-password" className="eyebrow">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={200}
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="field mt-1.5"
            />
            <p className="mt-1 text-[10px] text-muted">At least 8 characters.</p>
          </div>
          <div>
            <label htmlFor="confirm-password" className="eyebrow">
              Confirm password
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={200}
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="field mt-1.5"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="submit" disabled={busy} className="btn btn-signal btn-sm">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {busy ? "Saving…" : hasPassword ? "Change password" : "Set password"}
            </button>
            <span className="text-[10px] text-muted">
              Passwords are hashed with scrypt and never stored in plain text.
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
