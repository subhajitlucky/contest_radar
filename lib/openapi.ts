const PLATFORMS = ["codeforces", "leetcode", "codechef", "atcoder", "hackerrank"];

const ERROR_CONTENT = {
  "application/json": {
    schema: { $ref: "#/components/schemas/Error" },
  },
};

const RATE_LIMIT_HEADERS = {
  "X-RateLimit-Limit": { $ref: "#/components/headers/RateLimitLimit" },
  "X-RateLimit-Remaining": { $ref: "#/components/headers/RateLimitRemaining" },
  "X-RateLimit-Reset": { $ref: "#/components/headers/RateLimitReset" },
  "X-API-Version": { $ref: "#/components/headers/ApiVersion" },
};

const PLATFORM_PARAMETER = {
  name: "platform",
  in: "query",
  required: false,
  description:
    "Filter to one platform. Omit for all platforms. Invalid values return 400 rather than an unfiltered list.",
  schema: { type: "string", enum: PLATFORMS },
};

const BAD_REQUEST = {
  description: "Invalid query parameter, such as an unknown platform.",
  content: ERROR_CONTENT,
};

const UNAUTHORIZED = {
  description:
    "An API key credential was supplied but is invalid, revoked, or malformed. Responses are intentionally generic.",
  headers: {
    "WWW-Authenticate": {
      schema: { type: "string" },
      description: 'Bearer realm="api"',
    },
  },
  content: ERROR_CONTENT,
};

const TOO_MANY_REQUESTS = {
  description:
    "Quota exceeded. Anonymous callers get 60 requests per minute per client; API keys get their configured hourly limit (default 600/hour, 60-10000).",
  headers: {
    ...RATE_LIMIT_HEADERS,
    "Retry-After": { $ref: "#/components/headers/RetryAfter" },
  },
  content: ERROR_CONTENT,
};

const SERVER_ERROR = {
  description: "Unexpected server error. Details are logged server-side only.",
  content: ERROR_CONTENT,
};

const SERVICE_UNAVAILABLE = {
  description:
    "Authentication or quota storage is temporarily unavailable (for example a key was supplied while the database is not configured).",
  content: ERROR_CONTENT,
};

const OPTIONAL_AUTH_SECURITY = [{}, { ApiKeyAuth: [] }, { BearerAuth: [] }];

const JSON_CACHE_HEADERS = {
  ...RATE_LIMIT_HEADERS,
  "Cache-Control": {
    description:
      "private, no-store for authenticated API-key requests; public, s-maxage=60, stale-while-revalidate=120 for anonymous requests.",
    schema: { type: "string" },
  },
  Vary: {
    description: "Authorization, x-api-key",
    schema: { type: "string" },
  },
};

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "ContestRadar API",
    version: "1.0.0",
    summary: "Versioned read-only contest schedule API",
    description: [
      "Read-only JSON and iCalendar endpoints for upcoming programming contests across Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank.",
      "",
      "Authentication is optional. Anonymous callers receive 60 requests per minute per client. API keys raise the quota to a per-key hourly limit (default 600 requests per hour, configurable from 60 to 10000 per key). Send a key as `Authorization: Bearer cr_live_...` or `X-API-Key: cr_live_...`. API keys are managed from a signed-in session at https://contestradar.vercel.app/developers or via the session-authenticated `/api/user/api-keys` endpoint.",
      "",
      "Rate limit information is returned in `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` (Unix seconds) headers. Responses that fail quota return HTTP 429 with `Retry-After`. Every v1 response includes `X-API-Version: 1`. Per-key daily request counts (today, 7 days, 30 days) and the current hourly window are shown alongside each key on https://contestradar.vercel.app/developers and in `GET /api/user/api-keys`.",
      "",
      "Outbound contest webhooks are available to signed-in accounts at https://contestradar.vercel.app/developers (or via the session-authenticated `/api/user/webhooks` endpoints). Up to five HTTPS endpoints receive signed JSON `POST` deliveries for `contest.added`, `contest.updated`, and `contest.removed` events, with an HMAC-SHA256 `X-ContestRadar-Signature: sha256=<hex>` header computed over the raw request body using the webhook's `whsec_` signing secret.",
      "",
      "Versioning and deprecation policy: `/api/v1` is stable. Within v1 we only make additive, backwards-compatible changes. Breaking changes are released under a new major path prefix (for example `/api/v2`) with at least six months of overlap and advance notice in the developer documentation. Legacy unversioned endpoints remain available for existing integrations, but new integrations should use `/api/v1`.",
    ].join("\n"),
  },
  servers: [{ url: "https://contestradar.vercel.app" }],
  tags: [
    { name: "Contests", description: "Upcoming contest schedule" },
    { name: "Stats", description: "Aggregate schedule counts" },
    { name: "Calendar", description: "iCalendar feeds" },
    { name: "Meta", description: "API specification and discovery" },
  ],
  paths: {
    "/api/v1/contests": {
      get: {
        operationId: "listContests",
        summary: "List upcoming contests",
        tags: ["Contests"],
        description:
          "Returns upcoming contests across all platforms, or filtered to one platform. Anonymous requests are cached publicly for 60 seconds; authenticated key requests are private and not stored.",
        security: OPTIONAL_AUTH_SECURITY,
        parameters: [PLATFORM_PARAMETER],
        responses: {
          "200": {
            description: "Upcoming contests.",
            headers: JSON_CACHE_HEADERS,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ContestsResponse" },
              },
            },
          },
          "400": BAD_REQUEST,
          "401": UNAUTHORIZED,
          "429": TOO_MANY_REQUESTS,
          "500": SERVER_ERROR,
          "503": SERVICE_UNAVAILABLE,
        },
      },
    },
    "/api/v1/contests/{id}": {
      get: {
        operationId: "getContest",
        summary: "Get one contest by id",
        tags: ["Contests"],
        description:
          "Accepts a bare contest id such as `2277` or a namespaced id such as `codeforces:2277`.",
        security: OPTIONAL_AUTH_SECURITY,
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            description: "Bare contest id or namespaced id such as codeforces:2277.",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": {
            description: "The matching contest.",
            headers: JSON_CACHE_HEADERS,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ContestResponse" },
              },
            },
          },
          "401": UNAUTHORIZED,
          "404": {
            description: "No contest matches the supplied id.",
            headers: RATE_LIMIT_HEADERS,
            content: ERROR_CONTENT,
          },
          "429": TOO_MANY_REQUESTS,
          "500": SERVER_ERROR,
          "503": SERVICE_UNAVAILABLE,
        },
      },
    },
    "/api/v1/stats": {
      get: {
        operationId: "getStats",
        summary: "Get contest schedule stats",
        tags: ["Stats"],
        description:
          "Returns total, upcoming, active, and next-24h counts plus a per-platform breakdown.",
        security: OPTIONAL_AUTH_SECURITY,
        responses: {
          "200": {
            description: "Aggregate schedule statistics.",
            headers: JSON_CACHE_HEADERS,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/StatsResponse" },
              },
            },
          },
          "401": UNAUTHORIZED,
          "429": TOO_MANY_REQUESTS,
          "500": SERVER_ERROR,
          "503": SERVICE_UNAVAILABLE,
        },
      },
    },
    "/api/v1/calendar.ics": {
      get: {
        operationId: "getCalendar",
        summary: "Download an iCalendar feed",
        tags: ["Calendar"],
        description:
          "Returns a live iCalendar feed for all platforms or one platform. Anonymous responses are cached publicly for five minutes; authenticated responses are private and not stored.",
        security: OPTIONAL_AUTH_SECURITY,
        parameters: [PLATFORM_PARAMETER],
        responses: {
          "200": {
            description: "iCalendar feed.",
            headers: {
              ...RATE_LIMIT_HEADERS,
              "Content-Disposition": {
                description: 'attachment; filename="contestradar.ics" or a platform-specific filename.',
                schema: { type: "string" },
              },
              "Cache-Control": {
                description:
                  "private, no-store for authenticated requests; public, s-maxage=300, stale-while-revalidate=600 for anonymous requests.",
                schema: { type: "string" },
              },
              Vary: {
                description: "Authorization, x-api-key",
                schema: { type: "string" },
              },
            },
            content: {
              "text/calendar": {
                schema: { type: "string" },
              },
            },
          },
          "400": BAD_REQUEST,
          "401": UNAUTHORIZED,
          "429": TOO_MANY_REQUESTS,
          "500": SERVER_ERROR,
          "503": SERVICE_UNAVAILABLE,
        },
      },
    },
    "/api/v1/openapi.json": {
      get: {
        operationId: "getOpenApiDocument",
        summary: "Get this OpenAPI document",
        tags: ["Meta"],
        description: "Publicly cached machine-readable description of the v1 API.",
        security: [],
        responses: {
          "200": {
            description: "OpenAPI 3.1 document.",
            content: {
              "application/json": {
                schema: { type: "object" },
              },
            },
          },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: "apiKey",
        in: "header",
        name: "x-api-key",
        description:
          "API key created at /developers. Keys start with cr_live_. Alternative to Authorization: Bearer <key>.",
      },
      BearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "API key",
        description:
          "Send Authorization: Bearer cr_live_.... Alternative to the X-API-Key header.",
      },
    },
    headers: {
      RateLimitLimit: {
        description: "Requests allowed in the current quota window.",
        schema: { type: "integer" },
      },
      RateLimitRemaining: {
        description: "Requests remaining in the current quota window.",
        schema: { type: "integer" },
      },
      RateLimitReset: {
        description: "Unix timestamp (seconds) when the current quota window resets.",
        schema: { type: "integer" },
      },
      ApiVersion: {
        description: "API major version. Always 1 for these endpoints.",
        schema: { type: "string", const: "1" },
      },
      RetryAfter: {
        description: "Seconds to wait before retrying after a 429 response.",
        schema: { type: "integer", minimum: 1 },
      },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["success", "apiVersion", "error"],
        properties: {
          success: { type: "boolean", const: false },
          apiVersion: { type: "integer", const: 1 },
          error: { type: "string" },
        },
      },
      Meta: {
        type: "object",
        required: ["auth"],
        properties: {
          auth: { type: "string", enum: ["api-key", "anonymous"] },
        },
      },
      Contest: {
        type: "object",
        required: [
          "id",
          "name",
          "platform",
          "platformKey",
          "startTime",
          "duration",
          "url",
        ],
        properties: {
          id: { oneOf: [{ type: "string" }, { type: "integer" }] },
          name: { type: "string" },
          platform: { type: "string" },
          platformKey: { type: "string", enum: PLATFORMS },
          startTime: { type: "string", format: "date-time" },
          endTime: { type: "string", format: "date-time" },
          duration: { type: "integer", description: "Duration in minutes." },
          type: { type: "string" },
          difficulty: { type: "string" },
          participants: { type: "integer" },
          description: { type: "string" },
          url: { type: "string", format: "uri" },
          phase: { type: "string" },
          isRegistrationOpen: { type: "boolean" },
        },
      },
      PlatformStats: {
        type: "object",
        required: ["platform", "platformKey", "totalContests", "upcoming", "active"],
        properties: {
          platform: { type: "string" },
          platformKey: { type: "string", enum: PLATFORMS },
          totalContests: { type: "integer" },
          upcoming: { type: "integer" },
          active: { type: "integer" },
        },
      },
      Stats: {
        type: "object",
        required: ["totalContests", "upcoming", "active", "platforms", "next24h"],
        properties: {
          totalContests: { type: "integer" },
          upcoming: { type: "integer" },
          active: { type: "integer" },
          next24h: { type: "integer" },
          platforms: {
            type: "array",
            items: { $ref: "#/components/schemas/PlatformStats" },
          },
        },
      },
      ContestsResponse: {
        type: "object",
        required: ["success", "apiVersion", "data", "count", "timestamp", "meta"],
        properties: {
          success: { type: "boolean", const: true },
          apiVersion: { type: "integer", const: 1 },
          data: {
            type: "array",
            items: { $ref: "#/components/schemas/Contest" },
          },
          count: { type: "integer" },
          timestamp: { type: "string", format: "date-time" },
          meta: { $ref: "#/components/schemas/Meta" },
        },
      },
      ContestResponse: {
        type: "object",
        required: ["success", "apiVersion", "data", "timestamp", "meta"],
        properties: {
          success: { type: "boolean", const: true },
          apiVersion: { type: "integer", const: 1 },
          data: { $ref: "#/components/schemas/Contest" },
          timestamp: { type: "string", format: "date-time" },
          meta: { $ref: "#/components/schemas/Meta" },
        },
      },
      StatsResponse: {
        type: "object",
        required: ["success", "apiVersion", "data", "timestamp", "meta"],
        properties: {
          success: { type: "boolean", const: true },
          apiVersion: { type: "integer", const: 1 },
          data: { $ref: "#/components/schemas/Stats" },
          timestamp: { type: "string", format: "date-time" },
          meta: { $ref: "#/components/schemas/Meta" },
        },
      },
    },
  },
  "x-webhooks": {
    description:
      "Session-authenticated outbound webhooks for signed-in accounts. Manage endpoints at /developers or with GET/POST /api/user/webhooks and PATCH/DELETE /api/user/webhooks/{id}.",
    events: ["contest.added", "contest.updated", "contest.removed"],
    signatureHeader: "X-ContestRadar-Signature",
    signatureFormat: "sha256=<HMAC-SHA256 hex of raw request body keyed with the whsec_ signing secret>",
    deliveryHeaders: {
      "User-Agent": "ContestRadar-Webhooks/1.0",
      "X-ContestRadar-Event": "Event name",
      "X-ContestRadar-Delivery": "Delivery id",
    },
    payload: {
      id: "string",
      event: "contest.added | contest.updated | contest.removed",
      createdAt: "ISO-8601 timestamp",
      data: {
        platform: "string",
        contestId: "string",
        change: { previous: "object | null", current: "object | null" },
      },
    },
  },
  "x-legacy-endpoints": [
    {
      method: "GET",
      path: "/api/contests",
      note: "Unversioned legacy endpoint; remains available for existing integrations. Prefer /api/v1/contests.",
    },
    {
      method: "GET",
      path: "/api/contests/{id}",
      note: "Unversioned legacy endpoint; prefer /api/v1/contests/{id}.",
    },
    {
      method: "GET",
      path: "/api/stats",
      note: "Unversioned legacy endpoint; prefer /api/v1/stats.",
    },
    {
      method: "GET",
      path: "/api/calendar.ics",
      note: "Unversioned legacy endpoint; prefer /api/v1/calendar.ics. Invalid platform values are unfiltered on the legacy route.",
    },
  ],
};

export function getOpenApiSpec() {
  return openApiSpec;
}
