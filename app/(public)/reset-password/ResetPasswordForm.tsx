"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

export default function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!response.ok || !payload.ok) {
        setError(payload.error || "Could not reset your password. Try again.");
        return;
      }
      setDone(true);
      setPassword("");
      setConfirmPassword("");
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-3">
        <p role="status" className="text-sm font-medium text-signal">
          Password updated. You can sign in with your new password now.
        </p>
        <Link href="/login?reset=1" className="btn btn-signal btn-sm">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-busy={busy}>
      <div>
        <label htmlFor="reset-password" className="eyebrow">
          New password
        </label>
        <input
          id="reset-password"
          type="password"
          required
          minLength={8}
          maxLength={200}
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="field mt-2"
          placeholder="At least 8 characters"
        />
      </div>
      <div>
        <label htmlFor="reset-confirm-password" className="eyebrow">
          Confirm new password
        </label>
        <input
          id="reset-confirm-password"
          type="password"
          required
          minLength={8}
          maxLength={200}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          className="field mt-2"
          placeholder="Repeat your new password"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm leading-relaxed text-hot">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn btn-signal w-full">
        {busy ? "Updating password…" : "Set new password"}
      </button>
    </form>
  );
}
