"use client";

import { useState, type FormEvent } from "react";

export default function DeleteAccount({ email }: { email: string }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (confirm !== "DELETE") {
      setError('Type "DELETE" exactly to confirm.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/user/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error || "Could not delete the account. Try again.");
        return;
      }
      window.location.assign("/");
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel overflow-hidden border-hot/30">
      <div className="border-b border-line px-5 py-3">
        <h2 className="text-sm font-semibold text-hot">Delete account</h2>
      </div>
      <form onSubmit={submit} className="space-y-3 p-5">
        <p className="text-xs leading-relaxed text-muted">
          Permanently deletes <span className="font-medium text-ink">{email}</span>, sessions,
          favorites, handles, upsolve items, teams you own, calendar connections, webhooks,
          alerts, and API/agent tokens. This cannot be undone. Export your data first if you
          need a copy.
        </p>
        <div>
          <label htmlFor="delete-account-confirm" className="eyebrow">
            Type DELETE to confirm
          </label>
          <input
            id="delete-account-confirm"
            type="text"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            className="field mt-2"
            autoComplete="off"
            placeholder="DELETE"
          />
        </div>
        {error && (
          <p role="alert" className="text-xs leading-relaxed text-hot">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || confirm !== "DELETE"}
          className="btn btn-outline btn-sm border-hot/50 text-hot"
        >
          {busy ? "Deleting account…" : "Delete my account permanently"}
        </button>
      </form>
    </div>
  );
}
