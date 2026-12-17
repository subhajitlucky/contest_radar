import { describe, expect, it } from "vitest";
import {
  AI_COACH_DEFAULT_BASE_URL,
  AI_COACH_DEFAULT_MODEL,
  AI_COACH_MAX_OUTPUT_CHARS,
  AI_COACH_MAX_TOKENS,
  AI_COACH_PROBLEM_LIMIT,
  AI_COACH_SETTINGS_EVENT,
  AI_COACH_STORAGE_KEY,
  AI_COACH_SYSTEM_PROMPT,
  AI_COACH_TEMPERATURE,
  AI_COACH_TIMEOUT_MS,
  AiCoachError,
  aiCoachErrorMessageForStatus,
  buildAiCoachEndpoint,
  buildAiCoachPrompt,
  buildAiCoachRequestBody,
  clearAiCoachSettings,
  extractAiCoachText,
  generateAiCoach,
  getSessionStorageSafe,
  normalizeApiKey,
  normalizeBaseUrl,
  normalizeModel,
  notifyAiCoachSettingsChanged,
  parseAiCoachSettings,
  readAiCoachSettings,
  saveAiCoachSettings,
  serializeAiCoachSettings,
  validateAiCoachSettings,
  type AiCoachPrompt,
  type AiCoachSettings,
  type SessionStorageLike,
} from "./aiCoach";
import { buildContestAnalytics, type ContestAnalytics, type NormalizedSubmission } from "./postmortem";

const START = 1_800_000_000;

function makeSub(overrides: {
  id: number;
  index: string;
  verdict: string;
  offset: number;
}): NormalizedSubmission {
  return {
    id: overrides.id,
    contestId: 2002,
    index: overrides.index,
    name: `Problem ${overrides.index}`,
    verdict: overrides.verdict,
    creationTimeSeconds: START + overrides.offset,
    rating: null,
    tags: [],
    programmingLanguage: null,
  };
}

function promptAnalytics(): ContestAnalytics {
  const problems = [
    ...["A", "B", "C", "D", "E"].map((index) => ({
      index,
      name: `Unsolved ${index}`,
      rating: 1500,
      tags: ["dp", "greedy"],
    })),
    ...["F", "G", "H", "I"].map((index) => ({
      index,
      name: `Solved ${index}`,
      rating: index === "F" ? 800 : 1000,
      tags: ["implementation"],
    })),
    ...["J", "K", "L", "M", "N"].map((index) => ({
      index,
      name: `Unattempted ${index}`,
      rating: 2200,
      tags: ["graphs"],
    })),
  ];
  const submissions = [
    makeSub({ id: 1, index: "A", verdict: "WRONG_ANSWER", offset: 100 }),
    makeSub({ id: 2, index: "B", verdict: "WRONG_ANSWER", offset: 110 }),
    makeSub({ id: 3, index: "B", verdict: "WRONG_ANSWER", offset: 120 }),
    makeSub({ id: 4, index: "C", verdict: "WRONG_ANSWER", offset: 130 }),
    makeSub({ id: 5, index: "D", verdict: "WRONG_ANSWER", offset: 140 }),
    makeSub({ id: 6, index: "E", verdict: "WRONG_ANSWER", offset: 150 }),
    makeSub({ id: 7, index: "F", verdict: "OK", offset: 600 }),
    makeSub({ id: 8, index: "G", verdict: "OK", offset: 1200 }),
    makeSub({ id: 9, index: "H", verdict: "WRONG_ANSWER", offset: 1300 }),
    makeSub({ id: 10, index: "H", verdict: "OK", offset: 1800 }),
    makeSub({ id: 11, index: "I", verdict: "OK", offset: 2400 }),
  ];
  return buildContestAnalytics({
    contest: {
      contestId: 2002,
      contestName: "Round 2002",
      rank: 420,
      oldRating: 1400,
      newRating: 1450,
    },
    submissions,
    standings: {
      contest: {
        contestId: 2002,
        name: "Round 2002",
        startTimeSeconds: START,
        durationSeconds: 7200,
        endTimeSeconds: START + 7200,
      },
      problems,
      rows: [],
    },
  });
}

function parsePromptPayload(prompt: AiCoachPrompt): Record<string, unknown> {
  const newline = prompt.user.indexOf("\n");
  expect(newline).toBeGreaterThan(0);
  return JSON.parse(prompt.user.slice(newline + 1)) as Record<string, unknown>;
}

function memoryStorage(initial?: Record<string, string>): SessionStorageLike & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial ?? {}));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function promptFixture(): AiCoachPrompt {
  return {
    system: "system prompt",
    user: "user payload",
  };
}

const VALID_SETTINGS: AiCoachSettings = {
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  apiKey: "sk-test-key",
};

/* -------------------------------------------------------------------------- */

describe("AI coach constants and base URL normalization", () => {
  it("exposes documented defaults, storage key, and endpoint helper", () => {
    expect(AI_COACH_STORAGE_KEY).toBe("contestradar:ai-coach:v1");
    expect(AI_COACH_SETTINGS_EVENT).toBe("contestradar:ai-coach:settings-updated");
    expect(AI_COACH_DEFAULT_BASE_URL).toBe("https://api.openai.com/v1");
    expect(AI_COACH_DEFAULT_MODEL).toBe("gpt-4o-mini");
    expect(AI_COACH_TIMEOUT_MS).toBe(45_000);
    expect(AI_COACH_TEMPERATURE).toBe(0.4);
    expect(AI_COACH_MAX_TOKENS).toBe(650);
    expect(AI_COACH_PROBLEM_LIMIT).toBe(12);
    expect(buildAiCoachEndpoint("https://api.openai.com/v1/")).toBe(
      "https://api.openai.com/v1/chat/completions",
    );
    expect(buildAiCoachEndpoint("http://localhost:11434/v1/")).toBe(
      "http://localhost:11434/v1/chat/completions",
    );
    expect(buildAiCoachEndpoint("ftp://example.com")).toBeNull();
  });

  it("normalizes https URLs, local http URLs, and strips trailing slashes", () => {
    expect(normalizeBaseUrl("https://api.openai.com/v1/")).toBe(
      "https://api.openai.com/v1",
    );
    expect(normalizeBaseUrl("  https://api.openai.com/v1///  ")).toBe(
      "https://api.openai.com/v1",
    );
    expect(normalizeBaseUrl("https://api.openai.com/")).toBe("https://api.openai.com");
    expect(normalizeBaseUrl("https://proxy.example.com/openai/v1")).toBe(
      "https://proxy.example.com/openai/v1",
    );
    expect(normalizeBaseUrl("http://localhost:11434/v1")).toBe(
      "http://localhost:11434/v1",
    );
    expect(normalizeBaseUrl("http://127.0.0.1:8080/v1/")).toBe(
      "http://127.0.0.1:8080/v1",
    );
  });

  it("rejects insecure remote http URLs, credentials, queries, fragments, and junk", () => {
    expect(normalizeBaseUrl("http://api.openai.com/v1")).toBeNull();
    expect(normalizeBaseUrl("http://localhost.evil.com/v1")).toBeNull();
    expect(normalizeBaseUrl("http://127.0.0.2/v1")).toBeNull();
    expect(normalizeBaseUrl("ftp://localhost/v1")).toBeNull();
    expect(normalizeBaseUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeBaseUrl("https://user:pass@example.com/v1")).toBeNull();
    expect(normalizeBaseUrl("https://example.com/v1?api_key=leak")).toBeNull();
    expect(normalizeBaseUrl("https://example.com/v1#frag")).toBeNull();
    expect(normalizeBaseUrl("not a url")).toBeNull();
    expect(normalizeBaseUrl("")).toBeNull();
    expect(normalizeBaseUrl(null)).toBeNull();
    expect(normalizeBaseUrl(42)).toBeNull();
    expect(normalizeBaseUrl(`https://example.com/${"a".repeat(320)}`)).toBeNull();
  });

  it("normalizes model names and API keys while rejecting whitespace or empties", () => {
    expect(normalizeModel("  gpt-4o-mini  ")).toBe("gpt-4o-mini");
    expect(normalizeModel("meta-llama/Llama-3.1-70B-Instruct")).toBe(
      "meta-llama/Llama-3.1-70B-Instruct",
    );
    expect(normalizeModel("accounts/fireworks/models/qwen@v1:fast")).toBe(
      "accounts/fireworks/models/qwen@v1:fast",
    );
    expect(normalizeModel("")).toBeNull();
    expect(normalizeModel("model with spaces")).toBeNull();
    expect(normalizeModel("bad*model")).toBeNull();
    expect(normalizeModel("a".repeat(121))).toBeNull();
    expect(normalizeModel(null)).toBeNull();

    expect(normalizeApiKey("  sk-abc123  ")).toBe("sk-abc123");
    expect(normalizeApiKey("ollama")).toBe("ollama");
    expect(normalizeApiKey("")).toBeNull();
    expect(normalizeApiKey("key with spaces")).toBeNull();
    expect(normalizeApiKey("key\nnewline")).toBeNull();
    expect(normalizeApiKey("k".repeat(513))).toBeNull();
    expect(normalizeApiKey(123)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */

describe("AI coach settings validation", () => {
  it("returns normalized settings when all fields are valid", () => {
    const result = validateAiCoachSettings({
      baseUrl: "https://api.openai.com/v1/",
      model: "  gpt-4o-mini ",
      apiKey: " sk-test-key ",
      extra: "ignored",
    });
    expect(result).toEqual({
      ok: true,
      settings: {
        baseUrl: "https://api.openai.com/v1",
        model: "gpt-4o-mini",
        apiKey: "sk-test-key",
      },
    });
  });

  it("reports field-specific errors for missing or invalid values", () => {
    const empty = validateAiCoachSettings({});
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.errors.baseUrl).toContain("https://");
      expect(empty.errors.model).toContain("model name");
      expect(empty.errors.apiKey).toContain("API key");
    }

    const badUrl = validateAiCoachSettings({
      baseUrl: "http://remote.example.com",
      model: "gpt-4o-mini",
      apiKey: "sk-test",
    });
    expect(badUrl.ok).toBe(false);
    if (!badUrl.ok) {
      expect(badUrl.errors.baseUrl).toContain("base URL");
      expect(badUrl.errors.model).toBeUndefined();
      expect(badUrl.errors.apiKey).toBeUndefined();
    }

    expect(validateAiCoachSettings(null).ok).toBe(false);
    expect(validateAiCoachSettings("nope").ok).toBe(false);
    expect(validateAiCoachSettings([]).ok).toBe(false);
  });

  it("parses and serializes only the normalized settings shape", () => {
    const serialized = serializeAiCoachSettings({
      ...VALID_SETTINGS,
      ...({ extra: "drop-me" } as object),
    });
    expect(JSON.parse(serialized)).toEqual(VALID_SETTINGS);
    expect(parseAiCoachSettings(serialized)).toEqual(VALID_SETTINGS);
    expect(
      parseAiCoachSettings(
        JSON.stringify({
          baseUrl: "https://api.openai.com/v1/",
          model: "m",
          apiKey: "k",
          extra: true,
        }),
      ),
    ).toEqual({ baseUrl: "https://api.openai.com/v1", model: "m", apiKey: "k" });
    expect(parseAiCoachSettings("not json")).toBeNull();
    expect(parseAiCoachSettings("null")).toBeNull();
    expect(parseAiCoachSettings("[]")).toBeNull();
    expect(parseAiCoachSettings(JSON.stringify({ baseUrl: "http://remote", model: "m", apiKey: "k" }))).toBeNull();
    expect(parseAiCoachSettings(null)).toBeNull();
    expect(parseAiCoachSettings("")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */

describe("AI coach sessionStorage-only persistence", () => {
  it("saves settings under the session key, reads them back, and clears them", () => {
    const storage = memoryStorage();
    const saved = saveAiCoachSettings(storage, {
      baseUrl: "https://api.openai.com/v1/",
      model: " gpt-4o-mini ",
      apiKey: " sk-test-key ",
    });
    expect(saved).toEqual({ ok: true, settings: VALID_SETTINGS });
    expect([...storage.data.keys()]).toEqual([AI_COACH_STORAGE_KEY]);
    expect(JSON.parse(storage.data.get(AI_COACH_STORAGE_KEY) ?? "")).toEqual(
      VALID_SETTINGS,
    );
    expect(readAiCoachSettings(storage)).toEqual(VALID_SETTINGS);

    clearAiCoachSettings(storage);
    expect(readAiCoachSettings(storage)).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("does not write invalid settings or fields with a bad base URL", () => {
    const storage = memoryStorage();
    const invalid = saveAiCoachSettings(storage, {
      baseUrl: "http://remote.example.com",
      model: "gpt-4o-mini",
      apiKey: "sk-test",
    });
    expect(invalid.ok).toBe(false);
    expect(storage.data.size).toBe(0);
  });

  it("safely handles missing storage and storage exceptions", () => {
    expect(readAiCoachSettings(null)).toBeNull();
    expect(saveAiCoachSettings(null, VALID_SETTINGS)).toEqual({
      ok: false,
      errors: {
        form: "Session storage is unavailable in this browser, so settings were not saved.",
      },
    });
    expect(() => clearAiCoachSettings(null)).not.toThrow();

    const throwing: SessionStorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readAiCoachSettings(throwing)).toBeNull();
    expect(saveAiCoachSettings(throwing, VALID_SETTINGS)).toEqual({
      ok: false,
      errors: { form: "Could not save settings in this browser session." },
    });
    expect(() => clearAiCoachSettings(throwing)).not.toThrow();
  });

  it("returns null for malformed stored session values and behaves safely in Node", () => {
    const storage = memoryStorage({ [AI_COACH_STORAGE_KEY]: "{broken" });
    expect(readAiCoachSettings(storage)).toBeNull();
    expect(getSessionStorageSafe()).toBeNull();
    expect(() => notifyAiCoachSettingsChanged()).not.toThrow();
  });
});

/* -------------------------------------------------------------------------- */

describe("AI coach prompt and request builders", () => {
  it("builds a concise grounded system prompt with plain-text output rules", () => {
    expect(AI_COACH_SYSTEM_PROMPT).toContain("competitive programming coach");
    expect(AI_COACH_SYSTEM_PROMPT).toContain("do not invent Codeforces facts");
    expect(AI_COACH_SYSTEM_PROMPT).toContain("self-reported public Codeforces submissions");
    expect(AI_COACH_SYSTEM_PROMPT).toContain("heuristic");
    expect(AI_COACH_SYSTEM_PROMPT).toContain("plain text only");
    expect(AI_COACH_SYSTEM_PROMPT).toContain("under 250 words");
    expect(AI_COACH_SYSTEM_PROMPT.length).toBeLessThan(900);
  });

  it("omits the handle from the payload unless explicitly provided", () => {
    const analytics = promptAnalytics();
    const withoutHandle = buildAiCoachPrompt({ analytics });
    const payload = parsePromptPayload(withoutHandle);
    expect(payload).not.toHaveProperty("handle");

    const blankHandle = parsePromptPayload(
      buildAiCoachPrompt({ analytics, handle: "   " }),
    );
    expect(blankHandle).not.toHaveProperty("handle");

    const withHandle = parsePromptPayload(
      buildAiCoachPrompt({ analytics, handle: "  mockuser  " }),
    );
    expect(withHandle.handle).toBe("mockuser");
  });

  it("serializes contest stats, strengths, focus tags, and bounded problem lists", () => {
    const analytics = promptAnalytics();
    const prompt = buildAiCoachPrompt({ analytics });
    const payload = parsePromptPayload(prompt);
    expect(prompt.system).toBe(AI_COACH_SYSTEM_PROMPT);
    expect(prompt.user.startsWith("Contest post-mortem analytics (JSON):\n")).toBe(true);

    expect(payload.contest).toMatchObject({
      name: "Round 2002",
      rank: 420,
      oldRating: 1400,
      newRating: 1450,
      ratingDelta: 50,
      standingsMetadataAvailable: true,
    });
    expect(payload.stats).toMatchObject({
      solvedCount: 4,
      attemptedCount: 9,
      unsolvedAttemptedCount: 5,
      unattemptedCount: 5,
      totalProblems: 14,
      wrongSubmissions: 7,
      cleanFirstSolveCount: 3,
      firstSolveRatePercent: 33,
      averageSolvedRating: 950,
      ratingGap: -450,
      fastestSolveSeconds: 600,
      attemptLoadMinutes: 170,
    });
    expect(payload.dataNotes).toMatchObject({
      source: expect.stringContaining("self-reported"),
      attemptLoad: expect.stringContaining("not an official Codeforces penalty"),
    });

    const strengths = payload.tagStrengths as Array<Record<string, unknown>>;
    expect(strengths[0]).toMatchObject({ tag: "implementation", solvedCount: 4 });
    const focus = payload.focusTags as Array<Record<string, unknown>>;
    expect(focus.map((item) => item.tag).sort()).toEqual(["dp", "greedy"]);
    expect(focus.every((item) => item.suggestedBecause === "unsolved attempts")).toBe(true);

    const problems = payload.problems as Array<Record<string, unknown>>;
    expect(problems).toHaveLength(12);
    expect(problems.map((item) => item.index)).toEqual([
      "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L",
    ]);
    expect(problems[0]).toMatchObject({
      index: "A",
      name: "Unsolved A",
      rating: 1500,
      status: "attempted-unsolved",
      solved: false,
      attempts: 1,
      wrongAttempts: 1,
      solveTimeSeconds: null,
    });
    expect(problems[5]).toMatchObject({
      index: "F",
      status: "solved",
      solved: true,
      attempts: 1,
      solveTimeSeconds: 600,
    });
    expect(problems[0].tags).toEqual(["dp", "greedy"]);
    expect(problems[11]).toMatchObject({ index: "L", status: "unattempted" });
    // M and N are omitted by the limit.
    expect(problems.some((item) => item.index === "M" || item.index === "N")).toBe(false);
  });

  it("is deterministic and bounds long names inside the prompt payload", () => {
    const analytics = promptAnalytics();
    const first = buildAiCoachPrompt({ analytics });
    const second = buildAiCoachPrompt({ analytics });
    expect(first).toEqual(second);

    const longAnalytics = promptAnalytics();
    longAnalytics.contest.contestName = "C".repeat(300);
    longAnalytics.problems[0].name = "N".repeat(300);
    const payload = parsePromptPayload(buildAiCoachPrompt({ analytics: longAnalytics }));
    expect((payload.contest as Record<string, unknown>).name).toHaveLength(120);
    const problems = payload.problems as Array<Record<string, unknown>>;
    expect(String(problems[0].name)).toHaveLength(80);
  });

  it("builds an OpenAI-compatible chat completions request body", () => {
    const prompt = promptFixture();
    const body = buildAiCoachRequestBody(prompt, "  gpt-4o-mini ");
    expect(body).toEqual({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "system prompt" },
        { role: "user", content: "user payload" },
      ],
      temperature: AI_COACH_TEMPERATURE,
      max_tokens: AI_COACH_MAX_TOKENS,
    });
    expect(Object.keys(body).sort()).toEqual([
      "max_tokens",
      "messages",
      "model",
      "temperature",
    ]);
  });

  it("extracts assistant text from string, array-part, and legacy text responses", () => {
    expect(
      extractAiCoachText({ choices: [{ message: { content: "  Keep it calm.  " } }] }),
    ).toBe("Keep it calm.");
    expect(
      extractAiCoachText({
        choices: [
          {
            message: {
              content: [
                { type: "text", text: "First " },
                { type: "image_url", image_url: "ignored" },
                { type: "text", text: "second" },
              ],
            },
          },
        ],
      }),
    ).toBe("First second");
    expect(extractAiCoachText({ choices: [{ text: "Legacy text" }] })).toBe(
      "Legacy text",
    );
    expect(extractAiCoachText({ choices: [{ message: { content: ["raw", { text: " part" }] } }] })).toBe(
      "raw part",
    );
  });

  it("returns null for empty or malformed provider payloads and bounds long outputs", () => {
    expect(extractAiCoachText(null)).toBeNull();
    expect(extractAiCoachText("nope")).toBeNull();
    expect(extractAiCoachText({})).toBeNull();
    expect(extractAiCoachText({ choices: [] })).toBeNull();
    expect(extractAiCoachText({ choices: [null] })).toBeNull();
    expect(extractAiCoachText({ choices: [{ message: { content: "   " } }] })).toBeNull();
    expect(extractAiCoachText({ choices: [{ message: { content: 42 } }] })).toBeNull();

    const long = extractAiCoachText({
      choices: [{ message: { content: "x".repeat(AI_COACH_MAX_OUTPUT_CHARS + 50) } }],
    });
    expect(long).not.toBeNull();
    expect(long?.length).toBe(AI_COACH_MAX_OUTPUT_CHARS + 1);
    expect(long?.endsWith("…")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */

describe("AI coach provider errors and direct fetch", () => {
  it("maps HTTP statuses to friendly messages", () => {
    expect(aiCoachErrorMessageForStatus(401)).toContain("API key was rejected (401)");
    expect(aiCoachErrorMessageForStatus(403)).toContain("refused access (403)");
    expect(aiCoachErrorMessageForStatus(404)).toContain("Endpoint or model not found (404)");
    expect(aiCoachErrorMessageForStatus(429)).toContain("rate-limiting");
    expect(aiCoachErrorMessageForStatus(500)).toContain("server error (500)");
    expect(aiCoachErrorMessageForStatus(503)).toContain("server error (503)");
    expect(aiCoachErrorMessageForStatus(400)).toContain("rejected the request (400)");
    expect(aiCoachErrorMessageForStatus(422)).toContain("rejected the request (422)");
    expect(aiCoachErrorMessageForStatus(418)).toContain("HTTP 418");
  });

  it("calls the provider directly with Authorization only and no key in the URL or body", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const text = await generateAiCoach({
      settings: VALID_SETTINGS,
      prompt: promptFixture(),
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return jsonResponse({
          choices: [{ message: { content: "  Grounded coaching text.  " } }],
        });
      }) as typeof fetch,
    });
    expect(text).toBe("Grounded coaching text.");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(calls[0].url).not.toContain("sk-test-key");
    expect(calls[0].init?.method).toBe("POST");
    expect(calls[0].init?.redirect).toBe("error");
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test-key");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers.Accept).toBe("application/json");
    expect(Object.keys(headers).some((key) => key.toLowerCase().includes("key") && key !== "Authorization")).toBe(false);

    const bodyText = String(calls[0].init?.body);
    expect(bodyText).not.toContain("sk-test-key");
    const body = JSON.parse(bodyText) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: "gpt-4o-mini",
      temperature: AI_COACH_TEMPERATURE,
      max_tokens: AI_COACH_MAX_TOKENS,
      messages: [
        { role: "system", content: "system prompt" },
        { role: "user", content: "user payload" },
      ],
    });
  });

  it("normalizes base URL trailing slashes before calling the provider", async () => {
    let calledUrl = "";
    await generateAiCoach({
      settings: { ...VALID_SETTINGS, baseUrl: "https://api.openai.com/v1///" },
      prompt: promptFixture(),
      fetchImpl: (async (input: RequestInfo | URL) => {
        calledUrl = String(input);
        return jsonResponse({ choices: [{ message: { content: "ok" } }] });
      }) as typeof fetch,
    });
    expect(calledUrl).toBe("https://api.openai.com/v1/chat/completions");
  });

  it("parses content array responses and removes no secrets from output", async () => {
    const result = await generateAiCoach({
      settings: VALID_SETTINGS,
      prompt: promptFixture(),
      fetchImpl: (async () =>
        jsonResponse({
          choices: [{ message: { content: [{ type: "text", text: "Part A. " }, { type: "text", text: "Part B." }] } }],
        })) as typeof fetch,
    });
    expect(result).toBe("Part A. Part B.");
  });

  it("rejects invalid settings before making any network call", async () => {
    let calls = 0;
    await expect(
      generateAiCoach({
        settings: { baseUrl: "http://remote.example.com", model: "m", apiKey: "k" },
        prompt: promptFixture(),
        fetchImpl: (async () => {
          calls += 1;
          return jsonResponse({});
        }) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "validation" });
    expect(calls).toBe(0);

    await expect(
      generateAiCoach({
        settings: VALID_SETTINGS,
        prompt: null as unknown as AiCoachPrompt,
        fetchImpl: (async () => {
          calls += 1;
          return jsonResponse({});
        }) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "validation" });
    expect(calls).toBe(0);
  });

  it("maps 401/403/404/429/5xx/other statuses to typed friendly errors without response bodies", async () => {
    const cases: Array<{ status: number; code: string; message: string }> = [
      { status: 401, code: "unauthorized", message: "rejected (401)" },
      { status: 403, code: "forbidden", message: "refused access (403)" },
      { status: 404, code: "not_found", message: "not found (404)" },
      { status: 429, code: "rate_limited", message: "rate-limiting" },
      { status: 500, code: "server_error", message: "server error (500)" },
      { status: 503, code: "server_error", message: "server error (503)" },
      { status: 400, code: "bad_request", message: "rejected the request (400)" },
      { status: 418, code: "bad_request", message: "HTTP 418" },
    ];
    for (const testCase of cases) {
      let caught: unknown;
      try {
        await generateAiCoach({
          settings: VALID_SETTINGS,
          prompt: promptFixture(),
          fetchImpl: (async () =>
            new Response("UPSTREAM_SECRET_BODY", {
              status: testCase.status,
              headers: { "Content-Type": "text/plain" },
            })) as typeof fetch,
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(AiCoachError);
      const typed = caught as AiCoachError;
      expect(typed.code).toBe(testCase.code);
      expect(typed.status).toBe(testCase.status);
      expect(typed.message).toContain(testCase.message);
      expect(typed.message).not.toContain("UPSTREAM_SECRET_BODY");
      expect(typed.message).not.toContain("sk-test-key");
    }
  });

  it("maps network failures, invalid JSON, empty responses, and oversized bodies to typed errors", async () => {
    await expect(
      generateAiCoach({
        settings: VALID_SETTINGS,
        prompt: promptFixture(),
        fetchImpl: (async () => {
          throw new TypeError("Failed to fetch");
        }) as typeof fetch,
      }),
    ).rejects.toMatchObject({
      code: "network",
      message: expect.stringContaining("Network error"),
    });

    await expect(
      generateAiCoach({
        settings: VALID_SETTINGS,
        prompt: promptFixture(),
        fetchImpl: (async () => new Response("not json", { status: 200 })) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });

    await expect(
      generateAiCoach({
        settings: VALID_SETTINGS,
        prompt: promptFixture(),
        fetchImpl: (async () => jsonResponse({ choices: [] })) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });

    await expect(
      generateAiCoach({
        settings: VALID_SETTINGS,
        prompt: promptFixture(),
        fetchImpl: (async () =>
          new Response("x".repeat(200_001), { status: 200 })) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("aborts and reports a friendly timeout when the provider hangs", async () => {
    let capturedSignal: AbortSignal | undefined;
    const hangingFetch = ((_: RequestInfo | URL, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    }) as typeof fetch;
    await expect(
      generateAiCoach({
        settings: VALID_SETTINGS,
        prompt: promptFixture(),
        fetchImpl: hangingFetch,
        timeoutMs: 15,
      }),
    ).rejects.toMatchObject({
      code: "timeout",
      message: expect.stringContaining("did not respond"),
    });
    expect(capturedSignal?.aborted).toBe(true);
  });
});
