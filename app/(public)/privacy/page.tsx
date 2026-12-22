import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy - ContestRadar",
  description:
    "ContestRadar privacy policy covering the website, accounts, alerts, teams, watch rooms, calendar sync, developer tools, and the browser extension.",
};

export default function PrivacyPage() {
  return (
    <div className="px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <p className="eyebrow">Privacy</p>
        <h1 className="display mt-3 text-4xl font-semibold tracking-tight">
          What we collect, and why.
        </h1>

        <div className="mt-8 space-y-8 text-sm leading-relaxed text-muted">
          <section>
            <h2 className="text-base font-semibold text-ink">Website</h2>
            <p className="mt-2">
              ContestRadar does not require an account to browse contests. We use Vercel Web
              Analytics for aggregate page views, plus first-party aggregate page analytics
              (route pattern, random browser session id, referrer host, coarse device/country,
              and signed-in status when applicable) stored in our own database without storing
              your IP address. We do not sell data or run third-party ad
              trackers. Local preferences (theme, timezone, saved filters, companions,
              favorites before sync, and recent handles) stay in your browser storage.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Accounts and identity</h2>
            <p className="mt-2">
              When you create an account we store your email address, whether the email is
              verified, a scrypt password hash if you set a password, an optional Google
              OpenID subject identifier (never your Google password), hashed session tokens
              with 30-day expiry, hashed one-time login/reset/verification tokens, and optional
              linked platform handles with stored public rating history. Password signups must
              verify their email before signing in.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Alerts and calendar tools</h2>
            <p className="mt-2">
              Alert subscriptions store your chosen destination (email address or Telegram chat
              ID), Discord webhook URL, browser push endpoint and keys, platform/lead/snooze
              preferences, and delivery logs. Calendar sync stores encrypted Google/Microsoft
              OAuth tokens or CalDAV credentials, calendar metadata, and the IDs of events we
              created so we can update or remove them. Push keys and calendar credentials are
              used only to deliver the features you enable.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Community, teams, and watch rooms</h2>
            <p className="mt-2">
              Community contest submissions store the details you submit, an optional submitter
              display name, and your account ID if signed in. Teams store team names,
              descriptions, membership roles, invite codes, and member free-day availability.
              Watch rooms store room titles, contest metadata, room membership, and linked
              Codeforces handles for live standings. Emails are not shown to team members or
              watch-room participants.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Developer and agent tools</h2>
            <p className="mt-2">
              API keys, webhook signing secrets, and agent tokens are shown once and stored as
              hashes (webhook signing secrets are stored so deliveries can be signed). We keep
              API usage counters, webhook delivery status/errors, and an audit log of agent
              tool calls (arguments, status, error) so you can review automation activity.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Service providers</h2>
            <p className="mt-2">
              We rely on Vercel (hosting/analytics), our configured Postgres provider (Neon,
              Supabase, or another Postgres host), Resend (transactional email), Google and
              Microsoft (optional sign-in and calendar OAuth), Telegram and Discord (optional
              alert delivery), and your browser&apos;s push service. AI coaching calls go to the
              provider and key you choose; ContestRadar does not store your AI provider key
              server-side (the browser keeps it in sessionStorage for the tab).
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Retention and your choices</h2>
            <p className="mt-2">
              Expired sessions, login/verification/reset tokens, rate-limit counters, old contest
              snapshots, and stale alert claims are cleaned up by scheduled jobs. Signed-in users
              can download a JSON export of their data from Profile → Export data and permanently
              delete their account from Profile → Delete account; deletion removes sessions,
              favorites, handles, alerts, push subscriptions, upsolve items, owned teams,
              calendar connections, webhooks, API/agent tokens, and audit rows.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Browser extension</h2>
            <p className="mt-2">
              The extension requests only the public ContestRadar API. It does not read
              browsing history, tabs, cookies, or page content, and it stores no personal
              data. The optional storage permission is used for local display preferences and
              a refresh timestamp.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Data sources</h2>
            <p className="mt-2">
              Contest schedules come from official and public platform APIs. We link out to
              the original platform for participation and judging. We do not host contest
              submissions.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">Contact</h2>
            <p className="mt-2">
              Open an issue on{" "}
              <a
                href="https://github.com/subhajitlucky/contest_radar/issues"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-ink"
              >
                GitHub
              </a>{" "}
              for privacy questions or if you need help accessing or deleting your data.
            </p>
          </section>
        </div>

        <div className="mt-10 flex gap-2">
          <Link href="/" className="btn btn-signal btn-sm">
            Back to radar
          </Link>
          <Link href="/support" className="btn btn-outline btn-sm">
            Support
          </Link>
        </div>
      </div>
    </div>
  );
}
