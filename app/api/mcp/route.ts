import { NextRequest, NextResponse } from "next/server";
import { MCP_PROTOCOL_VERSION, MCP_SERVER_INFO, MCP_TOOLS, handleMcpPayload } from "@/lib/mcp";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    name: MCP_SERVER_INFO.name,
    version: MCP_SERVER_INFO.version,
    protocolVersion: MCP_PROTOCOL_VERSION,
    transport: "http-post",
    endpoint: "/api/mcp",
    authentication: "Optional Bearer token: cr_agent_... for personal tools, cr_arena_... for Agent Arena tools (agent_arena_status, agent_arena_submit, agent_arena_code_status, agent_arena_code_submit). Read-only schedule and arena tools work anonymously.",
    tools: MCP_TOOLS.map((tool) => tool.name),
  });
}

export async function POST(request: NextRequest) {
  const limit = await rateLimit("mcp", clientKey(request), 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const result = await handleMcpPayload(payload, {
    authorization: request.headers.get("authorization"),
  });
  if (result.body === null) {
    return new Response(null, { status: result.status });
  }
  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store" },
  });
}
