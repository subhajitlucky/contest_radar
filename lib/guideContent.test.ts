import { describe, expect, it } from "vitest";
import {
  GUIDE_ADVANCED_ENDPOINTS,
  GUIDE_CHEAT_SHEET,
  GUIDE_FAQ,
  GUIDE_GROUPS,
  GUIDE_LIMITS,
  GUIDE_PLAYBOOK,
  GUIDE_QUICK_START,
  buildGuideMarkdown,
} from "./guideContent";

describe("ContestRadar guide content", () => {
  it("has unique group and feature ids and valid internal links", () => {
    const groupIds = GUIDE_GROUPS.map((group) => group.id);
    expect(new Set(groupIds).size).toBe(groupIds.length);
    const featureIds = GUIDE_GROUPS.flatMap((group) => group.features.map((feature) => feature.id));
    expect(new Set(featureIds).size).toBe(featureIds.length);
    for (const group of GUIDE_GROUPS) {
      expect(group.features.length).toBeGreaterThan(0);
      for (const feature of group.features) {
        expect(feature.what.length).toBeGreaterThan(20);
        expect(feature.who.length).toBeGreaterThan(10);
        expect(feature.steps.length).toBeGreaterThanOrEqual(3);
        expect(feature.limit.length).toBeGreaterThan(10);
        expect(feature.href.startsWith("/")).toBe(true);
      }
    }
    for (const step of GUIDE_QUICK_START) {
      expect(step.href.startsWith("/")).toBe(true);
      expect(step.title.length).toBeGreaterThan(5);
    }
    for (const row of GUIDE_CHEAT_SHEET) {
      expect(row.href.startsWith("/")).toBe(true);
    }
  });

  it("covers the full contest workflow and honest limitations", () => {
    const text = JSON.stringify(GUIDE_GROUPS);
    for (const needle of [
      "Timefold",
      "Autopilot",
      "Companion",
      "Policy-Aware Contest Copilot",
      "Practice",
      "Daily Curriculum",
      "Ghost Coach",
      "Agent Core",
      "Integrity",
      "Registration",
      "Teams",
      "Portable Skill",
      "MCP",
    ]) {
      expect(text).toContain(needle);
    }
    expect(GUIDE_LIMITS.some((limit) => /does not register/i.test(limit))).toBe(true);
    expect(GUIDE_PLAYBOOK.length).toBeGreaterThanOrEqual(4);
    expect(GUIDE_ADVANCED_ENDPOINTS.some((row) => row.value.includes("/api/mcp"))).toBe(true);
    expect(GUIDE_FAQ.length).toBeGreaterThanOrEqual(6);
  });

  it("exports a complete Markdown version", () => {
    const markdown = buildGuideMarkdown();
    expect(markdown).toContain("# ContestRadar Guide");
    expect(markdown).toContain("## Quick start");
    expect(markdown).toContain("## Cheat sheet");
    expect(markdown).toContain("## Feature guide");
    expect(markdown).toContain("## Contest week playbook");
    expect(markdown).toContain("## What ContestRadar does not do");
    expect(markdown).toContain("## FAQ");
    expect(markdown).toContain("https://contestradar.vercel.app/guide");
    expect(markdown.length).toBeGreaterThan(5000);
  });
});
