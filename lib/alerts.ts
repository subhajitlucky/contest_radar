import {
  PLATFORM_META,
  formatDuration,
  type Contest,
  type PlatformKey,
} from "@/lib/contestService";

export interface AlertSubscription {
  id: string;
  channel: "email" | "telegram" | "discord";
  destination: string;
  platforms: PlatformKey[];
  lead_minutes: number;
  confirmed: boolean;
  unsubscribe_token: string;
  platform_lead_minutes?: unknown;
  reminder_offsets_minutes?: number[] | null;
  digest_enabled?: boolean;
  snoozed_until?: Date | string | null;
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function normalizePlatforms(value: unknown): PlatformKey[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is PlatformKey =>
      typeof item === "string" && Object.hasOwn(PLATFORM_META, item)
  );
}

export const PAUSE_MIN_MS = 60 * 60 * 1000;
export const PAUSE_MAX_MS = 30 * 24 * 60 * 60 * 1000;

export type PauseUntilResult =
  | { ok: true; pausedUntil: Date | null }
  | { ok: false; error: string };

export function normalizePauseUntil(
  value: unknown,
  now: number = Date.now()
): PauseUntilResult {
  if (value === null || value === undefined) {
    return { ok: true, pausedUntil: null };
  }

  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, error: "Provide a valid ISO pause end time." };
  }

  const timestamp = Date.parse(value.trim());
  if (!Number.isFinite(timestamp)) {
    return { ok: false, error: "Provide a valid ISO pause end time." };
  }

  if (timestamp < now + PAUSE_MIN_MS) {
    return { ok: false, error: "Pause must last at least 1 hour." };
  }

  if (timestamp > now + PAUSE_MAX_MS) {
    return { ok: false, error: "Pause cannot exceed 30 days." };
  }

  return { ok: true, pausedUntil: new Date(timestamp) };
}

export function sanitizeDeliveryError(error: unknown, maxLength = 500): string {
  let raw = "Delivery failed";

  if (error instanceof Error && error.message) {
    raw = error.message;
  } else if (typeof error === "string" && error) {
    raw = error;
  } else if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
  ) {
    raw = (error as { message: string }).message;
  }

  const normalized = raw
    .replace(/\s+/g, " ")
    .replace(/bot\d+:[A-Za-z0-9_-]+/gi, "bot[redacted]")
    .replace(/\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/gi, "/api/webhooks/[redacted]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/([?&](?:token|key|secret|endpoint)=)[^&\s]+/gi, "$1[redacted]")
    .trim();

  const limit = Math.max(1, Math.floor(maxLength));
  if (normalized.length <= limit) return normalized || "Delivery failed";
  return `${normalized.slice(0, Math.max(0, limit - 1))}…`;
}

export function maskAlertDestination(channel: string, destination: string): string {
  if (channel === "discord") return "Discord webhook";
  if (channel === "telegram") return "Telegram chat";
  if (channel === "email" && destination.includes("@")) {
    const [name, domain] = destination.split("@");
    if (name && domain) return `${name.slice(0, 2)}***@${domain}`;
  }
  return "Saved destination";
}

export function maskPushEndpoint(endpoint: string): string {
  try {
    const url = new URL(endpoint);
    if (url.protocol === "https:" && url.hostname) {
      return `Browser push (${url.hostname})`;
    }
  } catch {
    // Fall through to the generic label.
  }
  return "Browser push";
}

export function normalizeLeadMinutes(value: unknown): number {
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) return 60;
  return Math.min(1440, Math.max(5, Math.round(minutes)));
}

export const CANONICAL_SITE_URL = "https://contestradar.vercel.app";

export function siteUrl(_requestUrl?: string): string {
  void _requestUrl;
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();

  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return configured.replace(/\/+$/, "");
      }
    } catch {
      // Fall through to the canonical origin if configuration is malformed.
    }
  }

  return CANONICAL_SITE_URL;
}

export function appUrl(path = "/"): string {
  const normalizedPath =
    path.startsWith("/") && !path.startsWith("//")
      ? path
      : `/${path.replace(/^\/+/, "")}`;

  return new URL(normalizedPath, `${siteUrl()}/`).toString();
}

export function buildAlertConfirmationEmail(options: {
  confirmed: boolean;
  confirmUrl: string;
  platforms: PlatformKey[];
  leadMinutes: number;
  platformLeadMinutes?: Partial<Record<PlatformKey, number>>;
  reminderOffsetsMinutes?: number[];
  digestEnabled?: boolean;
}): { subject: string; text: string } {
  const platformSummary =
    options.platforms.length > 0 ? options.platforms.join(", ") : "all platforms";
  const preferenceLines: string[] = [];

  const platformOverrides = options.platformLeadMinutes
    ? Object.entries(options.platformLeadMinutes).filter(
        (entry): entry is [PlatformKey, number] =>
          Object.hasOwn(PLATFORM_META, entry[0]) &&
          typeof entry[1] === "number" &&
          Number.isFinite(entry[1])
      )
    : [];
  if (platformOverrides.length > 0) {
    preferenceLines.push(
      `Per-platform lead times: ${platformOverrides
        .map(
          ([key, minutes]) =>
            `${PLATFORM_META[key].name} ${minutes} minutes`
        )
        .join(", ")}`
    );
  }

  const reminderOffsets = Array.isArray(options.reminderOffsetsMinutes)
    ? options.reminderOffsetsMinutes.filter(
        (minutes) => typeof minutes === "number" && Number.isFinite(minutes)
      )
    : [];
  if (reminderOffsets.length > 0) {
    preferenceLines.push(
      `Extra reminders: ${reminderOffsets.join(", ")} minutes before start`
    );
  }

  if (options.digestEnabled === true) {
    preferenceLines.push("Weekly email digest: enabled");
  }

  if (options.confirmed) {
    return {
      subject: "Confirm your updated ContestRadar alert preferences",
      text: [
        "Confirm this change to your ContestRadar contest alerts. Your current alert settings stay active until you confirm:",
        options.confirmUrl,
        "",
        `New platforms: ${platformSummary}`,
        `New lead time: ${options.leadMinutes} minutes`,
        ...preferenceLines,
        "",
        "If you did not request this, ignore this email. Your current alerts are unchanged.",
      ].join("\n"),
    };
  }

  return {
    subject: "Confirm your ContestRadar alerts",
    text: [
      "Confirm your ContestRadar contest alerts:",
      options.confirmUrl,
      "",
      `Platforms: ${platformSummary}`,
      `Lead time: ${options.leadMinutes} minutes`,
      ...preferenceLines,
      "",
      "If you did not request this, ignore this email.",
    ].join("\n"),
  };
}

export function formatIST(iso: string): string {
  return `${new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

export function contestAlertText(contest: Contest, unsubscribeUrl?: string): string {
  const lines = [
    `${contest.name} (${contest.platform})`,
    `Starts: ${formatIST(contest.startTime)}`,
    `Duration: ${formatDuration(contest.duration)}`,
    `Contest: ${contest.url}`,
  ];

  if (unsubscribeUrl) {
    lines.push("", "Manage/unsubscribe (opens a confirmation page):", unsubscribeUrl);
  }

  return lines.join("\n");
}

export async function sendAlertEmail(
  to: string,
  subject: string,
  text: string
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ALERT_FROM_EMAIL;

  if (!apiKey || !from) {
    throw new Error("RESEND_API_KEY and ALERT_FROM_EMAIL are required");
  }

  const baseUrl = (process.env.RESEND_API_BASE_URL?.trim() || "https://api.resend.com").replace(
    /\/+$/,
    ""
  );
  const response = await fetch(`${baseUrl}/emails`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Resend error ${response.status}: ${message}`);
  }
}

export async function sendDiscordMessage(
  webhookUrl: string,
  text: string
): Promise<void> {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: text,
      allowed_mentions: { parse: [] },
    }),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Discord error ${response.status}: ${message}`);
  }
}

export {
  buildWeeklyDigestEmail,
  digestWeekStart,
  dueReminderSlots,
  effectiveLeadMinutes,
  isSnoozed,
  normalizeDigestEnabled,
  normalizePlatformLeadMinutes,
  normalizeReminderOffsetsMinutes,
  normalizeSnoozePreset,
  parseBaseLeadMinutes,
  reminderSlotsFor,
  selectDigestContests,
} from "./alertPreferences";
export type {
  DueReminderSlotOptions,
  DigestSelectionOptions,
  PlatformLeadMinutes,
  ReminderSlot,
  SnoozePreset,
  SnoozePresetResult,
} from "./alertPreferences";

export async function sendTelegramMessage(
  chatId: string | number,
  text: string
): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured");

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    }),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Telegram error ${response.status}: ${message}`);
  }
}
