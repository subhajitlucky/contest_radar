import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { buildA2AAgentCard, resolveA2ASkillName, skillFromQuery } from "@/lib/agentProtocol";
import { handleMcpPayload } from "@/lib/mcp";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET() {
  return NextResponse.json(buildA2AAgentCard(), { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const limit = await rateLimit("a2a", clientKey(request), 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }, 400);
  }
  const rpc = body as Record<string, unknown>;
  const id = (rpc.id as string | number | null | undefined) ?? null;
  const method = typeof rpc.method === "string" ? rpc.method : "";
  if (method !== "message/send" && method !== "tasks/send") {
    return json(
      { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method || "unknown"}` } },
      200
    );
  }
  const params =
    rpc.params && typeof rpc.params === "object" && !Array.isArray(rpc.params)
      ? (rpc.params as Record<string, unknown>)
      : {};
  const message =
    params.message && typeof params.message === "object" && !Array.isArray(params.message)
      ? (params.message as Record<string, unknown>)
      : {};
  const parts = Array.isArray(message.parts) ? message.parts : [];
  const text = parts
    .map((part) =>
      part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
        ? String((part as { text: string }).text)
        : ""
    )
    .join(" ")
    .trim();
  const metadata =
    params.metadata && typeof params.metadata === "object" && !Array.isArray(params.metadata)
      ? (params.metadata as Record<string, unknown>)
      : {};
  const requestedSkill =
    typeof metadata.skill === "string"
      ? metadata.skill
      : typeof params.skill === "string"
        ? params.skill
        : null;
  const requestedArgs =
    metadata.arguments && typeof metadata.arguments === "object" && !Array.isArray(metadata.arguments)
      ? (metadata.arguments as Record<string, unknown>)
      : {};
  const inferred = requestedSkill
    ? { name: resolveA2ASkillName(requestedSkill), arguments: requestedArgs }
    : skillFromQuery(text || "upcoming contests");

  const mcp = await handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: inferred.name, arguments: inferred.arguments },
    },
    { authorization: request.headers.get("authorization") }
  );
  const mcpBody = Array.isArray(mcp.body) ? mcp.body[0] : mcp.body;
  const result = (mcpBody as { result?: { content?: Array<{ text?: string }>; isError?: boolean }; error?: { message?: string } } | undefined);
  const outputText =
    result?.result?.content?.[0]?.text ??
    result?.error?.message ??
    "No response from ContestRadar.";
  const taskId = randomUUID();
  return json({
    jsonrpc: "2.0",
    id,
    result: {
      id: taskId,
      contextId: taskId,
      kind: "task",
      status: { state: result?.result?.isError ? "failed" : "completed", timestamp: new Date().toISOString() },
      artifacts: [
        {
          artifactId: `artifact-${taskId}`,
          name: inferred.name,
          parts: [{ kind: "text", text: outputText }],
        },
      ],
    },
  });
}
