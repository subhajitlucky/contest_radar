export const ANALYTICS_EVENT_TYPES = ["page_view"] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export const ANALYTICS_DEVICE_CLASSES = ["desktop", "mobile", "tablet", "bot", "unknown"] as const;
export type AnalyticsDeviceClass = (typeof ANALYTICS_DEVICE_CLASSES)[number];

export const ANALYTICS_SESSION_PATTERN = /^[A-Za-z0-9_-]{12,64}$/;

export function sanitizeAnalyticsPath(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let raw = input.trim();
  if (!raw.startsWith("/")) return null;
  const cut = raw.search(/[?#]/);
  if (cut >= 0) raw = raw.slice(0, cut);
  if (raw.length === 0 || raw.length > 240) return null;
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return null;
  const segments = raw.split("/").filter(Boolean);
  if (segments.length === 0) return "/";
  const [first, second, third] = segments;
  if (first === "passport" && segments.length >= 2) return "/passport/[token]";
  if (first === "verify" && second === "request" && segments.length >= 3) return "/verify/request/[token]";
  if (first === "verify" && segments.length >= 2) return "/verify/[id]";
  if (first === "agent-arena" && second === "agents" && segments.length >= 3) {
    return "/agent-arena/agents/[handle]";
  }
  if (first === "arena" && second === "problems" && segments.length >= 3) {
    return "/arena/problems/[id]";
  }
  if (first === "arena" && segments.length >= 2) return "/arena/[slug]";
  if (first === "contests" && segments.length >= 3) return "/contests/[platform]/[id]";
  if (first === "teams" && segments.length >= 2) return "/teams/[id]";
  if (first === "watch" && second === "join") return "/watch/join/[code]";
  if (first === "watch" && segments.length >= 2) return "/watch/[code]";
  if (
    first === "community" &&
    segments.length >= 2 &&
    second !== "submit" &&
    second !== "moderation"
  ) {
    return "/community/[id]";
  }
  if (first === "embed" && second === "calendar") return "/embed/calendar";
  void third;
  return `/${segments.slice(0, 5).join("/")}`.slice(0, 180);
}

export function parseReferrerHost(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1") return null;
    if (host === "contestradar.vercel.app" || host.endsWith(".vercel.app")) return null;
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

export function deviceClassFromUserAgent(userAgent: unknown): AnalyticsDeviceClass {
  if (typeof userAgent !== "string" || !userAgent.trim()) return "unknown";
  const ua = userAgent.toLowerCase();
  if (/bot|crawler|spider|slurp|bingpreview|facebookexternalhit|headlesschrome/.test(ua)) {
    return "bot";
  }
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/.test(ua)) return "mobile";
  return "desktop";
}

export function normalizeAnalyticsSessionId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return ANALYTICS_SESSION_PATTERN.test(trimmed) ? trimmed : null;
}

export function validateAnalyticsCollectInput(input: unknown):
  | {
      ok: true;
      value: {
        eventType: AnalyticsEventType;
        path: string;
        sessionId: string | null;
        referrer: string | null;
      };
    }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide an analytics event." };
  }
  const raw = input as Record<string, unknown>;
  const eventType =
    raw.eventType === undefined ? "page_view" : raw.eventType === "page_view" ? "page_view" : null;
  if (!eventType) return { ok: false, error: "Unsupported event type." };
  const path = sanitizeAnalyticsPath(raw.path);
  if (!path) return { ok: false, error: "path must be a relative path." };
  const sessionId = normalizeAnalyticsSessionId(raw.sessionId);
  const referrer =
    typeof raw.referrer === "string" && raw.referrer.trim().length > 0
      ? raw.referrer.trim().slice(0, 500)
      : null;
  return { ok: true, value: { eventType, path, sessionId, referrer } };
}

export function normalizeCountryHeader(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}
