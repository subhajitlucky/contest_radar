import { LOW_COMPUTE_MODE } from "@/lib/schedulerMode";
import Link from "next/link";
import AlertsConsole, {
  type AlertChannel,
  type AlertChannelAvailability,
} from "@/app/components/AlertsConsole";

export const metadata = {
  title: "Alerts - ContestRadar",
  description:
    "Free contest alerts via Telegram, Discord, email, browser push, and calendar feeds for Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank — including time changes and cancellations.",
};

const BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.replace(/^@/, "");

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{ confirmed?: string; unsubscribed?: string; error?: string }>;
}) {
  const params = await searchParams;
  const hasDatabase = Boolean(process.env.DATABASE_URL);
  const availability: AlertChannelAvailability = {
    telegram: Boolean(
      hasDatabase &&
        process.env.TELEGRAM_BOT_TOKEN &&
        process.env.TELEGRAM_WEBHOOK_SECRET &&
        process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME,
    ),
    discord: hasDatabase,
    email: Boolean(
      hasDatabase && process.env.RESEND_API_KEY && process.env.ALERT_FROM_EMAIL,
    ),
    push: Boolean(
      hasDatabase &&
        process.env.VAPID_PUBLIC_KEY &&
        process.env.VAPID_PRIVATE_KEY &&
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    ),
    calendar: true,
  };
  const channelPriority: AlertChannel[] = [
    "telegram",
    "discord",
    "email",
    "push",
    "calendar",
  ];
  const initialChannel =
    channelPriority.find((channel) => availability[channel]) ?? "calendar";

  const banner =
    params.confirmed === "1"
      ? { tone: "success", text: "Email alerts confirmed. You are on the list." }
      : params.unsubscribed === "1"
        ? { tone: "success", text: "You have been unsubscribed." }
        : params.error
          ? { tone: "error", text: "That link is invalid or expired. Try subscribing again." }
          : null;

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-56 right-[-12%] h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_64%)] blur-2xl"
        />
        <div className="relative mx-auto w-full max-w-[1320px] px-5 pb-9 pt-9 sm:px-8 sm:pb-11 sm:pt-12 lg:px-11">
          <p className="cr-kicker cr-rise">Alerts</p>
          <h1 className="display cr-rise cr-rise-1 mt-5 text-[clamp(2.6rem,9.5vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
            Get the signal <span className="text-signal">first</span>.
          </h1>
          <p className="cr-lede cr-rise cr-rise-2 mt-4 text-[0.98rem] leading-relaxed">
            Telegram, Discord, email, browser push, or a live calendar feed — free, no paywall. Platform alerts also include time-change and cancellation notices.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11 lg:py-11">
        {LOW_COMPUTE_MODE && (
          <p role="status" className="mb-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
            Automatic contest reminders and schedule-change notifications are temporarily paused to conserve database resources. Your existing subscriptions are kept. Calendar feeds and weekly digests remain available.
          </p>
        )}
        {banner && (
          <div
            role={banner.tone === "error" ? "alert" : "status"}
            className={`mb-5 rounded-2xl border px-4 py-3 text-sm font-medium ${
              banner.tone === "success"
                ? "border-signal/35 bg-signal/[0.08] text-foreground"
                : "border-hot/35 bg-hot/[0.08] text-foreground"
            }`}
          >
            {banner.text}
          </div>
        )}

        <AlertsConsole
          botUsername={BOT_USERNAME}
          availability={availability}
          initialChannel={initialChannel}
        />

        <div className="mt-10 flex flex-col gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <p className="text-xs leading-relaxed text-muted">
            Already subscribed?{" "}
            <Link href="/profile" className="font-medium text-signal hover:underline">
              Manage or pause alerts from your profile
            </Link>
            .
          </p>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href="/contests" className="btn btn-ghost btn-sm">
              Browse contests
            </Link>
            <Link href="/support" className="btn btn-outline btn-sm">
              Support the project
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
