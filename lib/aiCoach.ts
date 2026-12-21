import type { ContestAnalytics } from "./postmortem";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const AI_COACH_STORAGE_KEY = "contestradar:ai-coach:v1";
export const AI_COACH_SETTINGS_EVENT = "contestradar:ai-coach:settings-updated";
export const AI_COACH_DEFAULT_BASE_URL = "https://api.openai.com/v1";
export const AI_COACH_DEFAULT_MODEL = "gpt-4o-mini";
export const AI_COACH_TIMEOUT_MS = 45_000;
export const AI_COACH_TEMPERATURE = 0.4;
export const AI_COACH_MAX_TOKENS = 650;
export const AI_COACH_MAX_RESPONSE_CHARS = 200_000;
export const AI_COACH_MAX_OUTPUT_CHARS = 12_000;
export const AI_COACH_PROBLEM_LIMIT = 12;

/* -------------------------------------------------------------------------- */
/* Settings: normalize, validate, sessionStorage-only persistence             */
/* -------------------------------------------------------------------------- */

export interface AiCoachSettings {
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface AiCoachSettingsErrors {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  form?: string;
}

export type AiCoachSettingsResult =
  | { ok: true; settings: AiCoachSettings }
  | { ok: false; errors: AiCoachSettingsErrors };

/**
 * Normalize an OpenAI-compatible base URL: https only, except http allowed for
 * localhost / 127.0.0.1. Trailing slashes, credentials, query strings and
 * fragments are rejected or stripped. Returns null when invalid.
 */
export function normalizeBaseUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.search || url.hash) return null;
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.protocol === "http:") {
    const host = url.hostname.toLowerCase();
    if (host !== "localhost" && host !== "127.0.0.1") return null;
  }
  const pathname = url.pathname.replace(/\/+$/, "");
  const normalized = `${url.origin}${pathname}`;
  return normalized.length <= 300 ? normalized : null;
}

export function normalizeModel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120) return null;
  return /^[A-Za-z0-9._:/@-]+$/.test(trimmed) ? trimmed : null;
}

export function normalizeApiKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  return /^[^\s\u0000-\u001f\u007f]+$/.test(trimmed) ? trimmed : null;
}

export function validateAiCoachSettings(input: unknown): AiCoachSettingsResult {
  const record =
    input !== null && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const baseUrl = normalizeBaseUrl(record.baseUrl);
  const model = normalizeModel(record.model);
  const apiKey = normalizeApiKey(record.apiKey);

  if (!baseUrl || !model || !apiKey) {
    const errors: AiCoachSettingsErrors = {};
    if (!baseUrl) {
      errors.baseUrl =
        "Enter a valid base URL starting with https:// (http:// is allowed only for localhost or 127.0.0.1), with no trailing slash.";
    }
    if (!model) {
      errors.model =
        "Enter a model name using letters, numbers, ., -, _, :, / or @ (up to 120 characters).";
    }
    if (!apiKey) {
      errors.apiKey = "Enter your provider API key with no spaces or line breaks.";
    }
    return { ok: false, errors };
  }

  return { ok: true, settings: { baseUrl, model, apiKey } };
}

export interface SessionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function parseAiCoachSettings(raw: string | null | undefined): AiCoachSettings | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = validateAiCoachSettings(parsed);
    return result.ok ? result.settings : null;
  } catch {
    return null;
  }
}

export function serializeAiCoachSettings(settings: AiCoachSettings): string {
  return JSON.stringify({
    baseUrl: settings.baseUrl,
    model: settings.model,
    apiKey: settings.apiKey,
  });
}

/** Read settings from the provided session storage adapter; malformed data yields null. */
export function readAiCoachSettings(
  storage: SessionStorageLike | null | undefined,
): AiCoachSettings | null {
  if (!storage) return null;
  try {
    return parseAiCoachSettings(storage.getItem(AI_COACH_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Validate and save settings into the provided session storage adapter only. */
export function saveAiCoachSettings(
  storage: SessionStorageLike | null | undefined,
  input: unknown,
): AiCoachSettingsResult {
  const validated = validateAiCoachSettings(input);
  if (!validated.ok) return validated;
  if (!storage) {
    return {
      ok: false,
      errors: {
        form: "Session storage is unavailable in this browser, so settings were not saved.",
      },
    };
  }
  try {
    storage.setItem(AI_COACH_STORAGE_KEY, serializeAiCoachSettings(validated.settings));
    return validated;
  } catch {
    return {
      ok: false,
      errors: { form: "Could not save settings in this browser session." },
    };
  }
}

export function clearAiCoachSettings(storage: SessionStorageLike | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(AI_COACH_STORAGE_KEY);
  } catch {
    // Storage may be unavailable; clearing is best-effort.
  }
}

/** Safe access to window.sessionStorage (never localStorage). */
export function getSessionStorageSafe(): SessionStorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function notifyAiCoachSettingsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AI_COACH_SETTINGS_EVENT));
  }
}

/* -------------------------------------------------------------------------- */
/* Prompt builder                                                             */
/* -------------------------------------------------------------------------- */

export const AI_COACH_SYSTEM_PROMPT =
  "You are a competitive programming coach reviewing one Codeforces contest post-mortem. Use ONLY the analytics provided in the user message; do not invent Codeforces facts, problem statements, ratings, editorials, or results. The data comes from self-reported public Codeforces submissions and may include post-contest practice solves; the practice attempt load is a heuristic, not an official penalty. Reply in plain text only (no markdown tables or code fences) with a short honest assessment, the single biggest pattern to fix, and 3 to 5 concrete prioritized next steps or practice drills. Keep it concise and under 250 words.";

export interface AiCoachPrompt {
  system: string;
  user: string;
}

export interface AiCoachPromptInput {
  /** Optional; omitted from the payload entirely when not provided. */
  handle?: string | null;
  analytics: ContestAnalytics;
}

function boundedText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength).trim() : trimmed;
}

/**
 * Build a deterministic system + user prompt from the local post-mortem
 * analytics. Problem lists are ordered unsolved-attempted, solved, unattempted
 * and capped to keep the request compact.
 */
export function buildAiCoachPrompt(input: AiCoachPromptInput): AiCoachPrompt {
  const { analytics } = input;
  const stats = analytics.stats;
  const payload: Record<string, unknown> = {};

  const handle = boundedText(input.handle, 32);
  if (handle) payload.handle = handle;

  payload.contest = {
    name: boundedText(analytics.contest.contestName, 120) || "Codeforces contest",
    rank: analytics.contest.rank,
    oldRating: analytics.contest.oldRating,
    newRating: analytics.contest.newRating,
    ratingDelta: analytics.contest.delta,
    durationSeconds: analytics.contest.durationSeconds,
    standingsMetadataAvailable: analytics.contest.hasStandings,
  };

  payload.dataNotes = {
    source: "self-reported public Codeforces submissions; may include post-contest practice solves",
    attemptLoad:
      "practice heuristic = known accepted solve minutes + 10 minutes per wrong attempt; not an official Codeforces penalty",
    problemList:
      "limited to up to 12 problems, prioritising attempted-unsolved, then solved, then unattempted",
  };

  payload.stats = {
    solvedCount: stats.solvedCount,
    attemptedCount: stats.attemptedCount,
    unsolvedAttemptedCount: stats.unsolvedAttemptedCount,
    unattemptedCount: stats.unattemptedCount,
    totalProblems: stats.totalProblems,
    wrongSubmissions: stats.wrongSubmissions,
    cleanFirstSolveCount: stats.cleanFirstSolveCount,
    firstSolveRatePercent: stats.firstSolveRate,
    averageSolvedRating: stats.averageSolvedRating,
    maxSolvedRating: stats.maxSolvedRating,
    ratingGap: stats.ratingGap,
    fastestSolveSeconds: stats.fastestSolve,
    medianSolveTimeSeconds: stats.medianSolveTime,
    attemptLoadMinutes: stats.attemptLoadMinutes,
    timingBuckets: stats.timingBuckets,
  };

  payload.tagStrengths = analytics.tagInsights.strengths.map((item) => ({
    tag: boundedText(item.tag, 40),
    solvedCount: item.solvedCount,
    unsolvedCount: item.unsolvedCount,
    cleanSolvedCount: item.cleanSolvedCount,
    wrongAttempts: item.wrongAttempts,
  }));

  payload.focusTags = analytics.tagInsights.focusTags.map((item) => ({
    tag: boundedText(item.tag, 40),
    solvedCount: item.solvedCount,
    unsolvedCount: item.unsolvedCount,
    wrongAttempts: item.wrongAttempts,
    suggestedBecause: item.unsolvedCount > 0 ? "unsolved attempts" : "least practiced core tag",
  }));

  const orderedProblems = [
    ...analytics.attemptedUnsolvedProblems,
    ...analytics.solvedProblems,
    ...analytics.unattemptedProblems,
  ].slice(0, AI_COACH_PROBLEM_LIMIT);

  payload.problems = orderedProblems.map((problem) => ({
    index: problem.index,
    name: boundedText(problem.name, 80),
    rating: problem.rating,
    tags: problem.tags.slice(0, 6),
    status: problem.status,
    solved: problem.solved,
    attempts: problem.attempts,
    wrongAttempts: problem.wrongAttempts,
    solveTimeSeconds: problem.solveTimeSeconds,
  }));

  return {
    system: AI_COACH_SYSTEM_PROMPT,
    user: `Contest post-mortem analytics (JSON):\n${JSON.stringify(payload, null, 2)}`,
  };
}

/* -------------------------------------------------------------------------- */
/* Request/response helpers                                                   */
/* -------------------------------------------------------------------------- */

export interface AiCoachChatMessage {
  role: "system" | "user";
  content: string;
}

export interface AiCoachChatRequestBody {
  model: string;
  messages: AiCoachChatMessage[];
  temperature: number;
  max_tokens: number;
}

export function buildAiCoachEndpoint(baseUrl: string): string | null {
  const normalized = normalizeBaseUrl(baseUrl);
  return normalized ? `${normalized}/chat/completions` : null;
}

export function buildAiCoachRequestBody(
  prompt: AiCoachPrompt,
  model: string,
): AiCoachChatRequestBody {
  return {
    model: model.trim(),
    messages: [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ],
    temperature: AI_COACH_TEMPERATURE,
    max_tokens: AI_COACH_MAX_TOKENS,
  };
}

/** Extract plain text from an OpenAI-compatible chat completions response. */
export function extractAiCoachText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  if (!Array.isArray(record.choices) || record.choices.length === 0) return null;
  const first = record.choices[0];
  if (!first || typeof first !== "object" || Array.isArray(first)) return null;
  const choice = first as Record<string, unknown>;

  let content: unknown;
  const message = choice.message;
  if (message && typeof message === "object" && !Array.isArray(message)) {
    content = (message as Record<string, unknown>).content;
  }
  if (content === undefined || content === null) content = choice.text;

  let text: string | null = null;
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const part of content) {
      if (typeof part === "string") {
        parts.push(part);
        continue;
      }
      if (part && typeof part === "object" && !Array.isArray(part)) {
        const partRecord = part as Record<string, unknown>;
        if (typeof partRecord.text === "string") parts.push(partRecord.text);
      }
    }
    text = parts.join("");
  }

  if (text === null) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.length > AI_COACH_MAX_OUTPUT_CHARS) {
    return `${trimmed.slice(0, AI_COACH_MAX_OUTPUT_CHARS).trim()}…`;
  }
  return trimmed;
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export type AiCoachErrorCode =
  | "validation"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "bad_request"
  | "server_error"
  | "network"
  | "timeout"
  | "invalid_response";

export class AiCoachError extends Error {
  readonly code: AiCoachErrorCode;
  readonly status?: number;

  constructor(code: AiCoachErrorCode, message: string, status?: number) {
    super(message);
    this.name = "AiCoachError";
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

export function aiCoachErrorMessageForStatus(status: number): string {
  if (status === 401) {
    return "Your API key was rejected (401). Check the key and try again.";
  }
  if (status === 403) {
    return "The provider refused access (403). Check that this key and model are allowed.";
  }
  if (status === 404) {
    return "Endpoint or model not found (404). Check the base URL and model name.";
  }
  if (status === 429) {
    return "The provider is rate-limiting requests or out of quota (429). Wait a moment and try again.";
  }
  if (status >= 500) {
    return `The AI provider had a server error (${status}). Try again shortly.`;
  }
  if (status === 400 || status === 422) {
    return `The provider rejected the request (${status}). Check the model name and base URL.`;
  }
  return `The provider rejected the request (HTTP ${status}). Check your settings and try again.`;
}

function errorCodeForStatus(status: number): AiCoachErrorCode {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "server_error";
  return "bad_request";
}

/* -------------------------------------------------------------------------- */
/* Direct browser fetch wrapper                                               */
/* -------------------------------------------------------------------------- */

export interface GenerateAiCoachInput {
  settings: unknown;
  prompt: AiCoachPrompt;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function readBoundedResponseText(response: Response): Promise<string> {
  let text: string;
  if (typeof response.text === "function") {
    text = await response.text();
  } else if (typeof response.json === "function") {
    text = JSON.stringify(await response.json());
  } else {
    throw new AiCoachError(
      "invalid_response",
      "The provider returned an unexpected response. Try again.",
    );
  }
  if (typeof text !== "string" || text.length > AI_COACH_MAX_RESPONSE_CHARS) {
    throw new AiCoachError(
      "invalid_response",
      "The provider response was too large or unreadable. Try again.",
    );
  }
  return text;
}

/**
 * Call an OpenAI-compatible chat completions endpoint directly from the caller.
 * Uses an AbortController timeout (45s default) and sends the API key only in
 * the Authorization header. Errors never include the response body or key.
 */
export async function generateAiCoachDirect(input: GenerateAiCoachInput): Promise<string> {
  const validation = validateAiCoachSettings(input.settings);
  if (!validation.ok) {
    const message =
      validation.errors.baseUrl ??
      validation.errors.model ??
      validation.errors.apiKey ??
      validation.errors.form ??
      "Check your AI coach settings.";
    throw new AiCoachError("validation", message);
  }
  const settings = validation.settings;
  const endpoint = buildAiCoachEndpoint(settings.baseUrl);
  if (!endpoint) throw new AiCoachError("validation", "Enter a valid base URL.");
  if (
    !input.prompt ||
    typeof input.prompt.system !== "string" ||
    typeof input.prompt.user !== "string"
  ) {
    throw new AiCoachError(
      "validation",
      "Prompt data is missing. Rebuild the post-mortem and try again.",
    );
  }
  const fetchFn = input.fetchImpl ?? (typeof fetch === "function" ? fetch : null);
  if (!fetchFn) {
    throw new AiCoachError(
      "network",
      "Network access is unavailable. Check your connection and try again.",
    );
  }
  const timeoutMs =
    typeof input.timeoutMs === "number" &&
    Number.isFinite(input.timeoutMs) &&
    input.timeoutMs > 0
      ? input.timeoutMs
      : AI_COACH_TIMEOUT_MS;
  const body = buildAiCoachRequestBody(input.prompt, settings.model);
  const controller = new AbortController();

  const run = async (): Promise<string> => {
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
    });
    if (!response || typeof response !== "object") {
      throw new AiCoachError(
        "invalid_response",
        "The provider returned an unexpected response. Try again.",
      );
    }
    if (!response.ok) {
      throw new AiCoachError(
        errorCodeForStatus(response.status),
        aiCoachErrorMessageForStatus(response.status),
        response.status,
      );
    }
    const text = await readBoundedResponseText(response);
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new AiCoachError(
        "invalid_response",
        "The provider returned an unreadable response. Check the base URL and model.",
      );
    }
    const extracted = extractAiCoachText(payload);
    if (!extracted) {
      throw new AiCoachError(
        "invalid_response",
        "The provider returned an empty or unexpected response. Check the model and try again.",
      );
    }
    return extracted;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new AiCoachError(
          "timeout",
          `The AI provider did not respond within ${Math.max(
            1,
            Math.round(timeoutMs / 1000),
          )} seconds. Try again.`,
        ),
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([run(), timeoutPromise]);
  } catch (error) {
    if (error instanceof AiCoachError) throw error;
    throw new AiCoachError(
      "network",
      "Network error — could not reach the AI provider. Check your connection, base URL, or whether the provider allows browser (CORS) requests.",
    );
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function validationErrorForSettings(validation: {
  errors: AiCoachSettingsErrors;
}): AiCoachError {
  const message =
    validation.errors.baseUrl ??
    validation.errors.model ??
    validation.errors.apiKey ??
    validation.errors.form ??
    "Check your AI coach settings.";
  return new AiCoachError("validation", message);
}

/**
 * Browser entry point. Calls the same-origin `/api/ai/coach` proxy so the
 * production CSP can keep `connect-src 'self'` without blocking user-chosen
 * providers. Passing `fetchImpl` calls the provider directly (used by tests and
 * server-side callers).
 */
export async function generateAiCoach(input: GenerateAiCoachInput): Promise<string> {
  if (input.fetchImpl) {
    return generateAiCoachDirect(input);
  }

  const validation = validateAiCoachSettings(input.settings);
  if (!validation.ok) throw validationErrorForSettings(validation);
  if (
    !input.prompt ||
    typeof input.prompt.system !== "string" ||
    typeof input.prompt.user !== "string"
  ) {
    throw new AiCoachError(
      "validation",
      "Prompt data is missing. Rebuild the post-mortem and try again.",
    );
  }

  const timeoutMs =
    typeof input.timeoutMs === "number" &&
    Number.isFinite(input.timeoutMs) &&
    input.timeoutMs > 0
      ? input.timeoutMs
      : AI_COACH_TIMEOUT_MS;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new AiCoachError(
          "timeout",
          `The AI provider did not respond within ${Math.max(
            1,
            Math.round(timeoutMs / 1000),
          )} seconds. Try again.`,
        ),
      );
    }, timeoutMs);
  });

  const run = async (): Promise<string> => {
    let response: Response;
    try {
      response = await fetch("/api/ai/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ settings: validation.settings, prompt: input.prompt }),
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) throw error;
      throw new AiCoachError(
        "network",
        "Network error — could not reach the coaching service. Check your connection and try again.",
      );
    }

    let payload: {
      ok?: boolean;
      text?: unknown;
      code?: unknown;
      error?: unknown;
      status?: unknown;
    };
    try {
      payload = (await response.json()) as typeof payload;
    } catch {
      throw new AiCoachError(
        "invalid_response",
        "The coaching service returned an unreadable response. Try again.",
      );
    }

    if (!response.ok || !payload.ok) {
      const code =
        typeof payload.code === "string"
          ? (payload.code as AiCoachErrorCode)
          : response.status === 429
            ? "rate_limited"
            : "server_error";
      const status =
        typeof payload.status === "number" ? payload.status : undefined;
      throw new AiCoachError(
        code,
        typeof payload.error === "string" && payload.error
          ? payload.error
          : "Could not generate AI coaching right now. Try again.",
        status,
      );
    }
    const text = extractAiCoachText({
      choices: [{ message: { content: payload.text } }],
    });
    if (!text) {
      throw new AiCoachError(
        "invalid_response",
        "The coaching service returned an empty response. Try again.",
      );
    }
    return text;
  };

  try {
    return await Promise.race([run(), timeoutPromise]);
  } catch (error) {
    if (error instanceof AiCoachError) throw error;
    if (controller.signal.aborted) {
      throw new AiCoachError(
        "timeout",
        `The AI provider did not respond within ${Math.max(
          1,
          Math.round(timeoutMs / 1000),
        )} seconds. Try again.`,
      );
    }
    throw new AiCoachError(
      "network",
      "Network error — could not reach the coaching service. Check your connection and try again.",
    );
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
