import { normalizePlatforms } from "./calendarPlan";
import type { PlatformKey } from "./contestTypes";

export const REGISTRATION_CURRENCIES = ["INR", "USD"] as const;
export type RegistrationCurrency = (typeof REGISTRATION_CURRENCIES)[number];
export const REGISTRATION_STATUSES = [
  "draft",
  "awaiting_approval",
  "ready",
  "registered",
  "cancelled",
] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];
export const MAX_MANDATE_AMOUNT_CENTS = 100_000_000; // 1,000,000 units

export interface MandateInput {
  name: string;
  maxAmountCents: number;
  currency: RegistrationCurrency;
  allowedPlatforms: PlatformKey[];
  expiresAt: string;
}

export function isRegistrationCurrency(value: unknown): value is RegistrationCurrency {
  return typeof value === "string" && (REGISTRATION_CURRENCIES as readonly string[]).includes(value);
}

export function isRegistrationStatus(value: unknown): value is RegistrationStatus {
  return typeof value === "string" && (REGISTRATION_STATUSES as readonly string[]).includes(value);
}

export function validateMandateInput(
  input: unknown,
  now: number = Date.now()
): { ok: true; value: MandateInput } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a mandate object." };
  }
  const raw = input as Record<string, unknown>;
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 80) : "";
  if (name.length < 2) return { ok: false, error: "Mandate name must be 2–80 characters." };

  const rawAmount =
    typeof raw.maxAmount === "number"
      ? raw.maxAmount
      : typeof raw.maxAmountCents === "number"
        ? raw.maxAmountCents / 100
        : Number.NaN;
  if (!Number.isFinite(rawAmount) || rawAmount < 0) {
    return { ok: false, error: "maxAmount must be a non-negative number." };
  }
  const maxAmountCents = Math.round(rawAmount * 100);
  if (maxAmountCents > MAX_MANDATE_AMOUNT_CENTS) {
    return { ok: false, error: "maxAmount is too large." };
  }
  const currency = raw.currency === undefined ? "INR" : raw.currency;
  if (!isRegistrationCurrency(currency)) {
    return { ok: false, error: "currency must be INR or USD." };
  }
  const allowedPlatforms = normalizePlatforms(
    Array.isArray(raw.allowedPlatforms) ? raw.allowedPlatforms.map(String) : []
  );
  const rawExpiry = typeof raw.expiresAt === "string" ? raw.expiresAt.trim() : "";
  const expiryMs = Date.parse(rawExpiry);
  if (!rawExpiry || !Number.isFinite(expiryMs)) {
    return { ok: false, error: "expiresAt must be a valid ISO date/time." };
  }
  if (expiryMs <= now) return { ok: false, error: "Mandate expiry must be in the future." };
  if (expiryMs > now + 366 * 24 * 60 * 60 * 1000) {
    return { ok: false, error: "Mandate expiry must be within one year." };
  }
  return {
    ok: true,
    value: {
      name,
      maxAmountCents,
      currency,
      allowedPlatforms,
      expiresAt: new Date(expiryMs).toISOString(),
    },
  };
}

export interface RegistrationInput {
  platform: PlatformKey;
  contestId: string;
  contestName: string;
  contestUrl: string;
  startsAt: string | null;
  feeCents: number;
  currency: RegistrationCurrency;
  notes: string | null;
}

export function validateRegistrationInput(input: unknown): {
  ok: true;
  value: RegistrationInput;
} | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a registration object." };
  }
  const raw = input as Record<string, unknown>;
  const platformRaw = typeof raw.platform === "string" ? raw.platform.trim().toLowerCase() : "";
  const [platform] = normalizePlatforms([platformRaw]);
  if (!platform) return { ok: false, error: "Unsupported platform." };
  const contestId =
    typeof raw.contestId === "string" || typeof raw.contestId === "number"
      ? String(raw.contestId).trim().slice(0, 80)
      : "";
  if (!contestId) return { ok: false, error: "contestId is required." };
  const contestName =
    typeof raw.contestName === "string" ? raw.contestName.trim().slice(0, 200) : "";
  if (!contestName) return { ok: false, error: "contestName is required." };
  let contestUrl: string;
  try {
    const parsed = new URL(typeof raw.contestUrl === "string" ? raw.contestUrl.trim() : "");
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("bad");
    contestUrl = parsed.toString().slice(0, 500);
  } catch {
    return { ok: false, error: "contestUrl must be a valid http(s) URL." };
  }
  let startsAt: string | null = null;
  if (typeof raw.startsAt === "string" && raw.startsAt.trim()) {
    const parsed = Date.parse(raw.startsAt.trim());
    if (!Number.isFinite(parsed)) return { ok: false, error: "startsAt must be a valid ISO date." };
    startsAt = new Date(parsed).toISOString();
  }
  const rawFee =
    typeof raw.feeAmount === "number"
      ? raw.feeAmount
      : typeof raw.feeCents === "number"
        ? raw.feeCents / 100
        : raw.feeAmount === undefined
          ? 0
          : Number.NaN;
  if (!Number.isFinite(rawFee) || rawFee < 0) {
    return { ok: false, error: "feeAmount must be a non-negative number." };
  }
  const feeCents = Math.round(rawFee * 100);
  if (feeCents > MAX_MANDATE_AMOUNT_CENTS) return { ok: false, error: "feeAmount is too large." };
  const currency = raw.currency === undefined ? "INR" : raw.currency;
  if (!isRegistrationCurrency(currency)) return { ok: false, error: "currency must be INR or USD." };
  const notes =
    typeof raw.notes === "string" && raw.notes.trim()
      ? raw.notes.trim().slice(0, 500)
      : null;
  return {
    ok: true,
    value: { platform, contestId, contestName, contestUrl, startsAt, feeCents, currency, notes },
  };
}

export function buildRegistrationChecklist(input: {
  feeCents: number;
  startsAt: string | null;
  platform: string;
}): string[] {
  const checklist = [
    `${input.platform} account and handle ready`,
    "Eligibility, region, and team-size rules checked",
    "Open the official registration page",
  ];
  if (input.startsAt) checklist.push("Registration deadline confirmed on the official page");
  if (input.feeCents > 0) checklist.push("Fee approved by a scoped mandate or manual confirmation");
  else checklist.push("Free entry — no payment needed");
  checklist.push("Add event + prep block to calendar after confirming");
  return checklist;
}

export interface MandateRowLike {
  id: string;
  maxAmountCents: number;
  currency: string;
  allowedPlatforms: string[];
  expiresAt: string;
  active: boolean;
  revokedAt: string | null;
}

export function evaluateMandateCoverage(input: {
  feeCents: number;
  currency: string;
  platform: string;
  mandates: readonly MandateRowLike[];
  now?: number;
}): { covered: boolean; mandateId: string | null; reason: string } {
  if (input.feeCents <= 0) {
    return { covered: true, mandateId: null, reason: "Free contest — no payment mandate needed." };
  }
  const now = input.now ?? Date.now();
  const eligible = input.mandates
    .filter((mandate) => mandate.active && !mandate.revokedAt && Date.parse(mandate.expiresAt) > now)
    .filter((mandate) => mandate.currency === input.currency)
    .filter(
      (mandate) =>
        mandate.allowedPlatforms.length === 0 ||
        mandate.allowedPlatforms.includes(input.platform)
    )
    .filter((mandate) => mandate.maxAmountCents >= input.feeCents)
    .sort((a, b) => a.maxAmountCents - b.maxAmountCents);
  const selected = eligible[0];
  if (!selected) {
    return {
      covered: false,
      mandateId: null,
      reason: "No active mandate covers this fee, currency, and platform. Create or widen a mandate before paying.",
    };
  }
  return {
    covered: true,
    mandateId: selected.id,
    reason: `Covered by mandate "${selected.id.slice(0, 8)}" with a remaining policy ceiling of ${selected.maxAmountCents / 100} ${selected.currency}.`,
  };
}
