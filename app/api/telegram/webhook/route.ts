import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  PLATFORM_META,
  formatDuration,
  type PlatformKey,
} from "@/lib/contestService";
import { getContestStats, getUpcomingContests } from "@/lib/contestSchedule";
import {
  formatIST,
  isSnoozed,
  normalizePlatformLeadMinutes,
  normalizeReminderOffsetsMinutes,
  normalizeSnoozePreset,
  parseBaseLeadMinutes,
  sendTelegramMessage,
} from "@/lib/alerts";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { secureEquals } from "@/lib/secureCompare";

export const dynamic = "force-dynamic";

interface TelegramUpdate {
  message?: {
    chat?: { id?: number };
    text?: string;
  };
}

const HELP_TEXT = [
  "ContestRadar alerts",
  "",
  "/upcoming - next five contests",
  "/platforms - counts and the next contest per platform",
  "/subscribe - enable contest reminders",
  "/subscribe codeforces leetcode - limit platforms",
  "/status - show your alert settings",
  "/lead 60 - set reminder lead time (5-1440 minutes)",
  "/snooze 1h|1d|1w|off - pause or resume reminders",
  "/digest on|off - weekly email digest preference",
  "/unsubscribe - disable reminders",
  "",
  "Free forever. Calendar feeds: /api/calendar.ics",
].join("\n");

export async function POST(request: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "TELEGRAM_WEBHOOK_SECRET is not configured" },
      { status: 503 }
    );
  }

  const providedSecret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secureEquals(providedSecret, secret)) {
    return NextResponse.json({ ok: false, error: "Invalid secret" }, { status: 401 });
  }

  if (!process.env.TELEGRAM_BOT_TOKEN) {
    return NextResponse.json(
      { ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" },
      { status: 503 }
    );
  }

  const update = (await request.json()) as TelegramUpdate;
  const chatId = update.message?.chat?.id;
  const text = update.message?.text?.trim();

  if (!chatId || !text) {
    return NextResponse.json({ ok: true });
  }

  const [rawCommand, ...args] = text.split(/\s+/);
  const command = rawCommand.toLowerCase().split("@")[0];
  const destination = String(chatId);

  if (command === "/start" || command === "/help") {
    await sendTelegramMessage(chatId, HELP_TEXT);
    return NextResponse.json({ ok: true });
  }

  if (command === "/subscribe") {
    if (!isDatabaseConfigured()) {
      await sendTelegramMessage(
        chatId,
        "Alert storage is not configured yet. Try the calendar feed: /api/calendar.ics"
      );
      return NextResponse.json({ ok: true });
    }

    const platforms = args
      .map((arg) => arg.toLowerCase())
      .filter((arg): arg is PlatformKey => Object.hasOwn(PLATFORM_META, arg));

    await getPool().query(
      `INSERT INTO alert_subscriptions
         (channel, destination, platforms, lead_minutes, confirmed, unsubscribe_token)
       VALUES ('telegram', $1, $2, 60, TRUE, $3)
       ON CONFLICT (channel, destination) DO UPDATE SET
         platforms = EXCLUDED.platforms,
         confirmed = TRUE,
         unsubscribe_token = EXCLUDED.unsubscribe_token`,
      [destination, platforms, randomUUID()]
    );

    await sendTelegramMessage(
      chatId,
      `Reminders enabled for ${
        platforms.length > 0 ? platforms.join(", ") : "all platforms"
      }.\nLead time: 60 minutes.\nUse /status or /unsubscribe any time.`
    );
    return NextResponse.json({ ok: true });
  }

  if (command === "/snooze") {
    if (!isDatabaseConfigured()) {
      await sendTelegramMessage(chatId, "Alert storage is not configured yet.");
      return NextResponse.json({ ok: true });
    }

    const parsed = normalizeSnoozePreset(args[0]);
    if (!parsed.ok) {
      await sendTelegramMessage(
        chatId,
        "Usage: /snooze 1h|1d|1w|off\nExample: /snooze 1d (off clears snooze)."
      );
      return NextResponse.json({ ok: true });
    }

    try {
      const result = await getPool().query(
        `UPDATE alert_subscriptions
         SET snoozed_until = $1
         WHERE channel = 'telegram' AND destination = $2 AND confirmed = TRUE
         RETURNING id`,
        [parsed.snoozedUntil, destination]
      );

      if (!result.rowCount) {
        await sendTelegramMessage(
          chatId,
          "No active subscription. Use /subscribe to enable reminders."
        );
      } else if (parsed.snoozedUntil) {
        await sendTelegramMessage(
          chatId,
          `Reminders snoozed until ${formatIST(parsed.snoozedUntil.toISOString())}. Use /snooze off to resume.`
        );
      } else {
        await sendTelegramMessage(
          chatId,
          "Snooze cleared. Reminders are active again."
        );
      }
    } catch (error) {
      console.error("[telegram/webhook] snooze update failed:", error);
      await sendTelegramMessage(
        chatId,
        "Could not update snooze right now. Try again later."
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (command === "/digest") {
    if (!isDatabaseConfigured()) {
      await sendTelegramMessage(chatId, "Alert storage is not configured yet.");
      return NextResponse.json({ ok: true });
    }

    const option = args[0]?.toLowerCase();
    if (option !== "on" && option !== "off") {
      await sendTelegramMessage(
        chatId,
        "Usage: /digest on|off\nWeekly digests are delivered by email to confirmed email alerts."
      );
      return NextResponse.json({ ok: true });
    }

    const digestEnabled = option === "on";
    try {
      const result = await getPool().query(
        `UPDATE alert_subscriptions
         SET digest_enabled = $1
         WHERE channel = 'telegram' AND destination = $2 AND confirmed = TRUE
         RETURNING id`,
        [digestEnabled, destination]
      );

      if (!result.rowCount) {
        await sendTelegramMessage(
          chatId,
          "No active subscription. Use /subscribe to enable reminders."
        );
      } else if (digestEnabled) {
        await sendTelegramMessage(
          chatId,
          "Weekly digest preference enabled. Digest emails are sent to confirmed email alerts; add an email alert on /alerts to receive them."
        );
      } else {
        await sendTelegramMessage(chatId, "Weekly digest preference disabled.");
      }
    } catch (error) {
      console.error("[telegram/webhook] digest update failed:", error);
      await sendTelegramMessage(
        chatId,
        "Could not update the weekly digest right now. Try again later."
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (command === "/lead") {
    if (!isDatabaseConfigured()) {
      await sendTelegramMessage(chatId, "Alert storage is not configured yet.");
      return NextResponse.json({ ok: true });
    }

    const parsed = parseBaseLeadMinutes(args[0]);
    if (!parsed.ok) {
      await sendTelegramMessage(
        chatId,
        `${parsed.error}\nUsage: /lead <minutes> (5-1440), e.g. /lead 30`
      );
      return NextResponse.json({ ok: true });
    }

    try {
      const result = await getPool().query(
        `UPDATE alert_subscriptions
         SET lead_minutes = $1
         WHERE channel = 'telegram' AND destination = $2 AND confirmed = TRUE
         RETURNING id`,
        [parsed.minutes, destination]
      );

      if (!result.rowCount) {
        await sendTelegramMessage(
          chatId,
          "No active subscription. Use /subscribe to enable reminders."
        );
      } else {
        await sendTelegramMessage(
          chatId,
          `Lead time set to ${parsed.minutes} minutes.`
        );
      }
    } catch (error) {
      console.error("[telegram/webhook] lead update failed:", error);
      await sendTelegramMessage(
        chatId,
        "Could not update the lead time right now. Try again later."
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (command === "/unsubscribe") {
    if (isDatabaseConfigured()) {
      await getPool().query(
        "DELETE FROM alert_subscriptions WHERE channel = 'telegram' AND destination = $1",
        [destination]
      );
    }

    await sendTelegramMessage(
      chatId,
      "Reminders disabled. Use /subscribe to enable them again."
    );
    return NextResponse.json({ ok: true });
  }

  if (command === "/status") {
    if (!isDatabaseConfigured()) {
      await sendTelegramMessage(chatId, "Alert storage is not configured yet.");
      return NextResponse.json({ ok: true });
    }

    const result = await getPool().query<{
      platforms: string[];
      lead_minutes: number;
      platform_lead_minutes?: unknown;
      reminder_offsets_minutes?: number[] | null;
      digest_enabled?: boolean;
      snoozed_until?: Date | string | null;
    }>(
      `SELECT platforms, lead_minutes, platform_lead_minutes,
              reminder_offsets_minutes, digest_enabled, snoozed_until
       FROM alert_subscriptions
       WHERE channel = 'telegram' AND destination = $1 AND confirmed = TRUE`,
      [destination]
    );

    const subscription = result.rows[0];
    if (!subscription) {
      await sendTelegramMessage(
        chatId,
        "No active subscription. Use /subscribe to enable reminders."
      );
      return NextResponse.json({ ok: true });
    }

    const lines = [
      "Reminders are on.",
      `Platforms: ${
        subscription.platforms.length > 0
          ? subscription.platforms.join(", ")
          : "all platforms"
      }`,
      `Lead time: ${subscription.lead_minutes} minutes.`,
    ];

    const overrides = normalizePlatformLeadMinutes(subscription.platform_lead_minutes);
    const overrideSummary = Object.entries(overrides)
      .filter((entry): entry is [PlatformKey, number] => typeof entry[1] === "number")
      .map(([key, minutes]) => `${PLATFORM_META[key].name}: ${minutes} minutes`);
    if (overrideSummary.length > 0) {
      lines.push(`Per-platform lead times: ${overrideSummary.join(", ")}.`);
    }

    const offsets = normalizeReminderOffsetsMinutes(subscription.reminder_offsets_minutes);
    if (offsets.length > 0) {
      lines.push(`Extra reminders: ${offsets.join(", ")} minutes before start.`);
    }

    if (subscription.digest_enabled === true) {
      lines.push("Weekly digest: on.");
    }

    if (isSnoozed({ snoozed_until: subscription.snoozed_until }, Date.now())) {
      const until = new Date(subscription.snoozed_until as Date | string);
      lines.push(`Snoozed until ${formatIST(until.toISOString())}. Use /snooze off to resume.`);
    }

    await sendTelegramMessage(chatId, lines.join("\n"));
    return NextResponse.json({ ok: true });
  }

  if (command === "/upcoming" || command === "/contests") {
    const contests = await getUpcomingContests();
    const next = contests.slice(0, 5);

    if (next.length === 0) {
      await sendTelegramMessage(
        chatId,
        "No upcoming contests found. Try again in a few minutes."
      );
      return NextResponse.json({ ok: true });
    }

    const body = next
      .map(
        (contest, index) =>
          `${index + 1}. ${contest.name} (${contest.platform})\n${formatIST(
            contest.startTime
          )} · ${formatDuration(contest.duration)}\n${contest.url}`
      )
      .join("\n\n");

    await sendTelegramMessage(chatId, `Next contests\n\n${body}`);
    return NextResponse.json({ ok: true });
  }

  if (command === "/platforms") {
    const stats = await getContestStats();
    const body = stats.platforms
      .map(
        (platform) =>
          `${platform.platform}: ${platform.upcoming} upcoming · ${platform.active} live`
      )
      .join("\n");

    await sendTelegramMessage(
      chatId,
      body ? `Platforms\n\n${body}` : "No platform data available right now."
    );
    return NextResponse.json({ ok: true });
  }

  await sendTelegramMessage(chatId, HELP_TEXT);
  return NextResponse.json({ ok: true });
}
