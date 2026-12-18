"use client";

import { useState, type FormEvent } from "react";
import { Mail, ShieldCheck } from "lucide-react";

type Mode = "signin" | "signup";

export default function LoginForm({
  magicLinkEnabled,
  initialError,
}: {
  magicLinkEnabled: boolean;
  initialError?: string | null;
}) {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [magicSubmitting, setMagicSubmitting] = useState(false);
  const [message, setMessage] = useState(initialError ?? "");
  const [tone, setTone] = useState<"error" | "success" | "idle">(
    initialError ? "error" : "idle",
  );

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setPassword("");
    setConfirmPassword("");
    setMessage("");
    setTone("idle");
  };

  const showError = (text: string) => {
    setTone("error");
    setMessage(text);
  };

  const showSuccess = (text: string) => {
    setTone("success");
    setMessage(text);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setTone("idle");

    if (mode === "signup") {
      if (password.length < 8) {
        showError("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        showError("Passwords do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = await fetch(
        mode === "signup" ? "/api/auth/register" : "/api/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
          }),
        },
      );
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!response.ok || !payload.ok) {
        showError(
          payload.error ||
            (mode === "signup"
              ? "Could not create your account."
              : "Could not sign you in."),
        );
        return;
      }
      setSubmitting(false);
      window.location.assign("/dashboard");
      return;
    } catch {
      showError("Network error. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const sendMagicLink = async () => {
    setMessage("");
    setTone("idle");
    if (!email.trim()) {
      showError("Enter your email address first, then request a sign-in link.");
      return;
    }
    setMagicSubmitting(true);
    try {
      const response = await fetch("/api/auth/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!response.ok || !payload.ok) {
        showError(
          response.status === 503
            ? "Email sign-in isn't available right now. Use your password instead."
            : payload.error || "Could not send the sign-in link.",
        );
        return;
      }
      showSuccess(payload.message || "Check your inbox for a sign-in link.");
    } catch {
      showError("Network error. Try again.");
    } finally {
      setMagicSubmitting(false);
    }
  };

  const busy = submitting || magicSubmitting;
  const hasMessage = Boolean(message);
  const messageId = "login-form-message";
  const activeTabId = mode === "signin" ? "auth-tab-signin" : "auth-tab-signup";

  return (
    <div>
      <div
        className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-panel-2 p-1"
        role="tablist"
        aria-label="Account access"
      >
        <button
          type="button"
          role="tab"
          id="auth-tab-signin"
          aria-selected={mode === "signin"}
          aria-controls="auth-panel"
          onClick={() => switchMode("signin")}
          className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
            mode === "signin"
              ? "bg-[var(--ink)] text-[var(--bg)]"
              : "text-muted hover:text-ink"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          id="auth-tab-signup"
          aria-selected={mode === "signup"}
          aria-controls="auth-panel"
          onClick={() => switchMode("signup")}
          className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
            mode === "signup"
              ? "bg-[var(--ink)] text-[var(--bg)]"
              : "text-muted hover:text-ink"
          }`}
        >
          Create account
        </button>
      </div>

      <div
        id="auth-panel"
        role="tabpanel"
        aria-labelledby={activeTabId}
        className="mt-5"
      >
        <h2 className="text-xl font-semibold tracking-tight">
          {mode === "signin" ? "Welcome back" : "Create your account"}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          {mode === "signin"
            ? "Sign in with your email and password."
            : "Use your email and a password of at least 8 characters."}
        </p>

        <form
          onSubmit={submit}
          className="mt-5 space-y-4"
          aria-busy={busy}
          noValidate
        >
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
              aria-invalid={tone === "error" ? true : undefined}
              aria-describedby={tone === "error" && hasMessage ? messageId : undefined}
            />
          </div>

          <div>
            <label htmlFor="login-password" className="eyebrow">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : undefined}
              maxLength={200}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
              className="field mt-2"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              aria-invalid={tone === "error" ? true : undefined}
              aria-describedby={tone === "error" && hasMessage ? messageId : undefined}
            />
          </div>

          {mode === "signup" && (
            <div>
              <label htmlFor="login-confirm-password" className="eyebrow">
                Confirm password
              </label>
              <input
                id="login-confirm-password"
                type="password"
                required
                minLength={8}
                maxLength={200}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Repeat your password"
                className="field mt-2"
                autoComplete="new-password"
              />
            </div>
          )}

          <button type="submit" disabled={busy} className="btn btn-signal w-full">
            {submitting
              ? mode === "signup"
                ? "Creating account…"
                : "Signing in…"
              : mode === "signup"
                ? "Create account"
                : "Sign in"}
          </button>

          {hasMessage && (
            <p
              id={messageId}
              role={tone === "error" ? "alert" : "status"}
              aria-live={tone === "error" ? "assertive" : "polite"}
              aria-atomic="true"
              className={`text-sm leading-relaxed ${
                tone === "success" ? "text-signal" : "text-hot"
              }`}
            >
              {message}
            </p>
          )}

          {magicLinkEnabled && mode === "signin" && (
            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-muted">
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
                or
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
              </div>
              <button
                type="button"
                onClick={() => void sendMagicLink()}
                disabled={busy}
                className="btn btn-outline w-full"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                {magicSubmitting ? "Sending link…" : "Email me a sign-in link"}
              </button>
              <p className="text-[11px] leading-relaxed text-muted">
                Prefer no password? A one-time link expires in 15 minutes and works once.
              </p>
            </div>
          )}
        </form>

        <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
          Passwords are hashed with scrypt and never stored in plain text.
        </p>
      </div>
    </div>
  );
}
