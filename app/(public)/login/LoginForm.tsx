"use client";

import { useState, type FormEvent } from "react";
import { Mail, ShieldCheck } from "lucide-react";

type Mode = "signin" | "signup";

function GoogleMark() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.9 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"
      />
    </svg>
  );
}

export default function LoginForm({
  magicLinkEnabled,
  googleEnabled,
  initialError,
  initialNotice,
}: {
  magicLinkEnabled: boolean;
  googleEnabled: boolean;
  initialError?: string | null;
  initialNotice?: string | null;
}) {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [magicSubmitting, setMagicSubmitting] = useState(false);
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [message, setMessage] = useState(initialError || initialNotice || "");
  const [tone, setTone] = useState<"error" | "success" | "idle">(
    initialError ? "error" : initialNotice ? "success" : "idle",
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
        verificationRequired?: boolean;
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
      if (payload.verificationRequired) {
        showSuccess(
          payload.message ||
            "Check your inbox to verify your email address, then sign in.",
        );
        setPassword("");
        setConfirmPassword("");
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

  const sendPasswordReset = async () => {
    setMessage("");
    setTone("idle");
    if (!email.trim()) {
      showError("Enter your email address first, then request a password reset.");
      return;
    }
    setForgotSubmitting(true);
    try {
      const response = await fetch("/api/auth/password/forgot", {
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
        showError(payload.error || "Could not start a password reset.");
        return;
      }
      showSuccess(
        payload.message || "Check your inbox for a password reset link.",
      );
    } catch {
      showError("Network error. Try again.");
    } finally {
      setForgotSubmitting(false);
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

  const busy = submitting || magicSubmitting || forgotSubmitting;
  const hasMessage = Boolean(message);
  const messageId = "login-form-message";
  const activeTabId = mode === "signin" ? "auth-tab-signin" : "auth-tab-signup";

  return (
    <div>
      {googleEnabled && (
        <div className="mb-5 space-y-4">
          <a href="/api/auth/google" className="btn btn-outline w-full">
            <GoogleMark />
            Continue with Google
          </a>
          <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-muted">
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
            or use email
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
          </div>
        </div>
      )}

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
            <>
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
              <p className="text-[11px] leading-relaxed text-muted">
                {magicLinkEnabled
                  ? "We will email you a verification link. Your account is created and your password starts working only after you open that link."
                  : "Account creation by password needs email verification, which is not configured on this deployment yet."}
              </p>
            </>
          )}

          <button type="submit" disabled={busy} className="btn btn-signal w-full">
            {submitting
              ? mode === "signup"
                ? "Sending verification…"
                : "Signing in…"
              : mode === "signup"
                ? "Create account"
                : "Sign in"}
          </button>

          {mode === "signin" && magicLinkEnabled && (
            <button
              type="button"
              onClick={() => void sendPasswordReset()}
              disabled={busy}
              className="btn btn-ghost w-full"
            >
              {forgotSubmitting ? "Sending reset link…" : "Forgot password?"}
            </button>
          )}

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
          Passwords are hashed with scrypt and never stored in plain text. New password accounts must verify their email before signing in.
        </p>
      </div>
    </div>
  );
}
