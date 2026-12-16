import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  BellRing,
  Clock,
  LogIn,
  ShieldCheck,
  Star,
  Trophy,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in - ContestRadar",
  description: "Passwordless sign-in for ContestRadar accounts.",
};

export const dynamic = "force-dynamic";

const UNLOCKS = [
  {
    icon: Star,
    title: "Favorites sync",
    copy: "Bookmark contests once and keep the same shortlist across every device.",
  },
  {
    icon: BellRing,
    title: "Alert management",
    copy: "Create email, Discord, and web-push alerts, pause or snooze them, and review delivery history.",
  },
  {
    icon: Trophy,
    title: "Codeforces profile",
    copy: "Link your handle for rating history, a weekly contest streak, and optional leaderboard presence.",
  },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [user, params] = await Promise.all([getSessionUser(), searchParams]);
  const error =
    params.error === "expired"
      ? "That sign-in link expired or was already used."
      : params.error
        ? "That sign-in link is invalid."
        : null;
  const authEnabled = Boolean(
    process.env.DATABASE_URL &&
      process.env.RESEND_API_KEY &&
      process.env.ALERT_FROM_EMAIL,
  );
  const accountOpen = authEnabled || Boolean(user);

  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            {accountOpen ? (
              <LogIn className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            ) : (
              <Clock className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            )}
            {accountOpen ? "Account" : "Accounts · Coming soon"}
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            {accountOpen ? (
              <>
                Sign in, <span className="serif-accent">sync</span> everything.
              </>
            ) : (
              <>
                Accounts are <span className="serif-accent">opening</span> soon.
              </>
            )}
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            {accountOpen
              ? "Passwordless email links. Favorites and settings follow you across devices."
              : "Passwordless email sign-in is on the way. Favorites and settings will follow you across devices once accounts open."}
          </p>
        </div>
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className="panel min-w-0 p-6 sm:p-7">
            {user ? (
              <div className="space-y-4">
                <p className="text-sm text-muted">Signed in as</p>
                <p className="break-words text-lg font-semibold">{user.email}</p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/dashboard" className="btn btn-signal">
                    Open dashboard
                  </Link>
                  <form action="/api/auth/logout" method="post">
                    <button type="submit" className="btn btn-outline">
                      Sign out
                    </button>
                  </form>
                </div>
              </div>
            ) : authEnabled ? (
              <>
                {error && (
                  <p
                    role="alert"
                    className="mb-4 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
                  >
                    {error}
                  </p>
                )}
                <LoginForm />
              </>
            ) : (
              <div className="space-y-5">
                <div>
                  <p className="eyebrow flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                    Coming soon
                  </p>
                  <h2 className="mt-3 text-2xl font-semibold tracking-tight">
                    Passwordless sign-in is on the way.
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-muted">
                    When accounts open, sign in with a one-time email link — no password to
                    create or remember. Magic links stay private, expire in 15 minutes, and
                    work once.
                  </p>
                </div>

                <div className="rounded-lg border border-line bg-panel-2 p-4">
                  <p className="eyebrow">Available right now</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    No account needed to follow the schedule or set up contest reminders.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href="/alerts" className="btn btn-signal btn-sm">
                      Get alerts
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <Link href="/contests" className="btn btn-outline btn-sm">
                      Browse schedule
                    </Link>
                    <Link href="/developers" className="btn btn-outline btn-sm">
                      Developer API
                    </Link>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-muted">
                  Favorites sync, alert management, and your Codeforces profile will be waiting
                  when accounts open.
                </p>
              </div>
            )}
          </div>

          <aside className="panel min-w-0 p-6 sm:p-7" aria-labelledby="login-unlocks-heading">
            <p className="eyebrow">What signing in unlocks</p>
            <h2
              id="login-unlocks-heading"
              className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl"
            >
              {accountOpen ? "One account across every device." : "One account, coming soon."}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {accountOpen
                ? "Browsing the schedule stays free without an account. Signing in keeps your setup with you when you switch devices."
                : "Browsing the schedule stays free without an account. When accounts open, your setup will follow you across devices."}
            </p>

            <ul className="mt-5 space-y-4">
              {UNLOCKS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="flex gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2">
                      <Icon className="h-4 w-4 text-signal" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">
                        {item.copy}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-5 rounded-lg border border-line bg-panel-2 p-4">
              <p className="flex items-center gap-2 text-xs font-semibold text-ink">
                <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Private by design
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                {accountOpen
                  ? "We use passwordless magic link sign-in — no passwords are stored. Each link expires in 15 minutes and can be used once."
                  : "Sign-in will be passwordless: magic links only, with no passwords stored. Each link will expire in 15 minutes and work once."}
              </p>
            </div>

            <Link
              href="/contests"
              className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-signal hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Browse the schedule without signing in
            </Link>
          </aside>
        </div>
      </section>
    </div>
  );
}
