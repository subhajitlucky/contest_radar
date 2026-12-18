import { NextResponse } from "next/server";
import { MCP_PROTOCOL_VERSION, MCP_SERVER_INFO, MCP_TOOLS, handleMcpPayload } from "@/lib/mcp";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    name: MCP_SERVER_INFO.name,
    version: MCP_SERVER_INFO.version,
    protocolVersion: MCP_PROTOCOL_VERSION,
    transport: "http-post",
    endpoint: "/api/mcp",
    tools: MCP_TOOLS.map((tool) => tool.name),
  });
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400 }
    );
  }

  const result = await handleMcpPayload(payload);
  if (result.body === null) {
    return new Response(null, { status: result.status });
  }
  return NextResponse.json(result.body, { status: result.status });
}
