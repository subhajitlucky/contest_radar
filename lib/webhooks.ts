import { createHmac, randomBytes } from "node:crypto";
import {
  isSafePushEndpoint,
  isSafePushEndpointAsync,
  type DnsLookupAll,
} from "./pushEndpoint";

export const WEBHOOK_EVENTS = [
  "contest.added",
  "contest.updated",
  "contest.removed",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

// POST /api/user/webhooks defaults to all supported events when `events` is
// omitted. The table default stays narrower for direct SQL inserts.
export const WEBHOOK_DEFAULT_EVENTS: readonly WebhookEvent[] = WEBHOOK_EVENTS;

export const WEBHOOK_MAX_PER_USER = 5;
export const WEBHOOK_SECRET_PREFIX = "whsec_";
export const WEBHOOK_URL_MAX_LENGTH = 2048;
export const WEBHOOK_DESCRIPTION_MAX_LENGTH = 80;
export const WEBHOOK_SIGNATURE_PREFIX = "sha256=";
export const WEBHOOK_USER_AGENT = "ContestRadar-Webhooks/1.0";
export const WEBHOOK_MAX_ERROR_LENGTH = 300;

export type WebhookEventsValidation =
  | { ok: true; value: WebhookEvent[] }
  | { ok: false; error: string };

export type WebhookDescriptionValidation =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

export type WebhookUrlValidation =
  | { ok: true; value: string }
  | { ok: false; error: string };

export type WebhookRecord = {
  id: string | number;
  url: string;
  secret: string;
  description: string | null;
  events: string[] | null;
  active: boolean;
  created_at: Date | string;
  last_triggered_at: Date | string | null;
  last_error: string | null;
};

export type SerializedWebhook = {
  id: string;
  url: string;
  description: string | null;
  events: WebhookEvent[];
  active: boolean;
  secret_masked: string;
  secret?: string;
  created_at: string | null;
  last_triggered_at: string | null;
  last_error: string | null;
};

export type WebhookSnapshotInput = {
  id: string | number;
  platform: string;
  contestId: string;
  snapshotAt?: string | Date | null;
  previous?: unknown | null;
  current?: unknown | null;
};

export type WebhookPayload = {
  id: string;
  event: WebhookEvent;
  createdAt: string;
  data: {
    platform: string;
    contestId: string;
    change: {
      previous: unknown | null;
      current: unknown | null;
    };
  };
};

function toIsoTimestamp(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function isWebhookEvent(value: unknown): value is WebhookEvent {
  return (
    typeof value === "string" &&
    (WEBHOOK_EVENTS as readonly string[]).includes(value)
  );
}

export function normalizeWebhookEvents(value: unknown): WebhookEventsValidation {
  if (value === undefined) {
    return { ok: true, value: [...WEBHOOK_DEFAULT_EVENTS] };
  }

  if (!Array.isArray(value)) {
    return {
      ok: false,
      error: "Events must be an array of webhook event names.",
    };
  }

  if (value.length === 0) {
    return { ok: false, error: "Select at least one webhook event." };
  }

  const selected = new Set<WebhookEvent>();
  for (const item of value) {
    if (!isWebhookEvent(item)) {
      return {
        ok: false,
        error: `Unsupported webhook event. Supported events: ${WEBHOOK_EVENTS.join(", ")}.`,
      };
    }
    selected.add(item);
  }

  return {
    ok: true,
    value: WEBHOOK_EVENTS.filter((event) => selected.has(event)),
  };
}

export function validateWebhookDescription(
  value: unknown,
): WebhookDescriptionValidation {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }

  if (typeof value !== "string") {
    return { ok: false, error: "Description must be text." };
  }

  const trimmed = value.trim();
  if (trimmed.length > WEBHOOK_DESCRIPTION_MAX_LENGTH) {
    return {
      ok: false,
      error: `Description must be at most ${WEBHOOK_DESCRIPTION_MAX_LENGTH} characters.`,
    };
  }

  return { ok: true, value: trimmed.length > 0 ? trimmed : null };
}

export function validateWebhookUrl(value: unknown): WebhookUrlValidation {
  if (typeof value !== "string") {
    return { ok: false, error: "Webhook URL is required." };
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: false, error: "Webhook URL is required." };
  }

  if (trimmed.length > WEBHOOK_URL_MAX_LENGTH) {
    return {
      ok: false,
      error: `Webhook URL must be at most ${WEBHOOK_URL_MAX_LENGTH} characters.`,
    };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, error: "Enter a valid HTTPS webhook URL." };
  }

  if (url.protocol !== "https:") {
    return { ok: false, error: "Webhook URL must use HTTPS." };
  }

  if (url.username || url.password) {
    return { ok: false, error: "Webhook URL cannot include credentials." };
  }

  if (!isSafePushEndpoint(trimmed)) {
    return {
      ok: false,
      error:
        "Webhook URL must point to a public host; localhost, private networks, and reserved hosts are blocked.",
    };
  }

  return { ok: true, value: trimmed };
}

export async function validateWebhookUrlAsync(
  value: unknown,
  lookup?: DnsLookupAll,
): Promise<WebhookUrlValidation> {
  const syntax = validateWebhookUrl(value);
  if (!syntax.ok) return syntax;

  const safe = await isSafePushEndpointAsync(syntax.value, lookup);
  if (!safe) {
    return {
      ok: false,
      error: "Webhook URL host could not be resolved to a public address.",
    };
  }

  return syntax;
}

export function generateWebhookSecret(): string {
  return `${WEBHOOK_SECRET_PREFIX}${randomBytes(24).toString("hex")}`;
}

export function maskWebhookSecret(secret: string): string {
  if (
    typeof secret !== "string" ||
    !secret.startsWith(WEBHOOK_SECRET_PREFIX) ||
    secret.length <= WEBHOOK_SECRET_PREFIX.length + 4
  ) {
    return `${WEBHOOK_SECRET_PREFIX}…`;
  }

  return `${WEBHOOK_SECRET_PREFIX}…${secret.slice(-4)}`;
}

export function signWebhookPayload(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

export function webhookSignatureHeader(secret: string, body: string): string {
  return `${WEBHOOK_SIGNATURE_PREFIX}${signWebhookPayload(secret, body)}`;
}

export function webhookEventForChangeType(
  changeType: unknown,
): WebhookEvent | null {
  if (changeType === "added") return "contest.added";
  if (changeType === "updated") return "contest.updated";
  if (changeType === "removed") return "contest.removed";
  return null;
}

export function buildWebhookPayload(
  event: WebhookEvent,
  snapshot: WebhookSnapshotInput,
  now: Date = new Date(),
): WebhookPayload {
  let createdAt = now.toISOString();
  if (snapshot.snapshotAt !== undefined && snapshot.snapshotAt !== null) {
    const parsed =
      snapshot.snapshotAt instanceof Date
        ? snapshot.snapshotAt
        : new Date(snapshot.snapshotAt);
    if (!Number.isNaN(parsed.getTime())) {
      createdAt = parsed.toISOString();
    }
  }

  return {
    id: String(snapshot.id),
    event,
    createdAt,
    data: {
      platform: snapshot.platform,
      contestId: snapshot.contestId,
      change: {
        previous: snapshot.previous ?? null,
        current: snapshot.current ?? null,
      },
    },
  };
}

export function sanitizeWebhookError(
  error: unknown,
  maxLength = WEBHOOK_MAX_ERROR_LENGTH,
): string {
  let raw = "Webhook delivery failed";

  if (error instanceof Error && error.message) {
    raw = error.message;
  } else if (typeof error === "string" && error.trim()) {
    raw = error;
  } else if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string" &&
    (error as { message: string }).message.trim()
  ) {
    raw = (error as { message: string }).message;
  }

  const normalized = raw
    .replace(/\s+/g, " ")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/whsec_[A-Za-z0-9]+/g, "whsec_[redacted]")
    .replace(/([?&](?:token|key|secret|signature)=)[^&\s]+/gi, "$1[redacted]")
    .trim();

  const limit = Math.max(1, Math.floor(maxLength));
  if (normalized.length <= limit) return normalized || "Webhook delivery failed";
  return `${normalized.slice(0, Math.max(0, limit - 1))}…`;
}

export function serializeWebhook(
  record: WebhookRecord,
  options: { includeSecret?: boolean } = {},
): SerializedWebhook {
  const selected = new Set(
    (Array.isArray(record.events) ? record.events : []).filter(isWebhookEvent),
  );
  const events = WEBHOOK_EVENTS.filter((event) => selected.has(event));

  const serialized: SerializedWebhook = {
    id: String(record.id),
    url: record.url,
    description: record.description ?? null,
    events,
    active: Boolean(record.active),
    secret_masked: maskWebhookSecret(record.secret),
    created_at: toIsoTimestamp(record.created_at),
    last_triggered_at: toIsoTimestamp(record.last_triggered_at),
    last_error: record.last_error ?? null,
  };

  if (options.includeSecret) {
    serialized.secret = record.secret;
  }

  return serialized;
}
