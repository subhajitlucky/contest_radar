"use client";

import { useEffect } from "react";
import { buildWebMcpTools } from "@/lib/agentProtocol";

type ModelContextBridge = {
  registerTool?: (tool: unknown) => void;
  provideContext?: (context: { tools: unknown[] }) => void;
};

/**
 * Progressive enhancement: when the browser exposes WebMCP (or an agent-ready
 * browser extension injects `navigator.modelContext`), publish ContestRadar's
 * read-only schedule tools to in-page agents. No-op in browsers without it.
 */
export default function WebMcpBridge() {
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const modelContext = (navigator as Navigator & { modelContext?: ModelContextBridge })
      .modelContext;
    if (!modelContext) return;
    try {
      const fetchImpl: typeof fetch = (input, init) => fetch(input, init);
      const tools = buildWebMcpTools(fetchImpl);
      if (typeof modelContext.registerTool === "function") {
        for (const tool of tools) modelContext.registerTool(tool);
      } else if (typeof modelContext.provideContext === "function") {
        modelContext.provideContext({ tools });
      }
    } catch (error) {
      console.debug(
        "[webmcp] registration skipped:",
        error instanceof Error ? error.message : "unsupported"
      );
    }
  }, []);

  return null;
}
