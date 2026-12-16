"use client";

import { type FormEvent, useState } from "react";

export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus("loading");
    setMessage("");

    try {
      const response = await fetch("/api/auth/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        setStatus("error");
        setMessage(
          response.status === 503
            ? "Sign-in isn't available right now. Try again soon or set up alerts without an account."
            : payload.error || "Could not send the sign-in link."
        );
        return;
      }

      setStatus("success");
      setMessage(payload.message || "Check your inbox for a sign-in link.");
    } catch {
      setStatus("error");
      setMessage("Network error. Try again.");
    }
  };

  const hasMessage = Boolean(message);
  const messageId = "login-form-message";

  return (
    <form onSubmit={submit} className="space-y-4" aria-busy={status === "loading"}>
      <div>
        <label htmlFor="login-email" className="eyebrow">
          Email address
        </label>
        <input
          id="login-email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          className="field mt-2"
          autoComplete="email"
          aria-invalid={status === "error" ? true : undefined}
          aria-describedby={status === "error" && hasMessage ? messageId : undefined}
        />
      </div>

      <button type="submit" disabled={status === "loading"} className="btn btn-signal w-full">
        {status === "loading" ? "Sending…" : "Email me a sign-in link"}
      </button>

      {hasMessage && (
        <p
          id={messageId}
          role={status === "error" ? "alert" : "status"}
          aria-live={status === "error" ? "assertive" : "polite"}
          aria-atomic="true"
          className={`text-sm leading-relaxed ${
            status === "success" ? "text-signal" : "text-hot"
          }`}
        >
          {message}
        </p>
      )}

      <p className="text-xs leading-relaxed text-muted">
        No password. The link expires in 15 minutes and can be used once. Signing in syncs
        favorites and account settings across devices.
      </p>
    </form>
  );
}
