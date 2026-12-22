import { expect, test } from "@playwright/test";
import { createTestAccount, signInContext } from "./helpers";

test.describe("ContestRadar guide", () => {
  test("public guide renders quick start, feature guide, playbook, limits, and FAQ", async ({
    page,
  }) => {
    await page.goto("/guide");

    await expect(
      page.getByRole("heading", { level: 1, name: /Everything ContestRadar does/i }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your first five minutes." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "I want to…" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Every feature, explained simply." }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Contest week, step by step." }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "What ContestRadar does not do." }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Frequently asked questions." }),
    ).toBeVisible();

    await expect(page.getByRole("heading", { name: "Contest Agent Core" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Portable Skill & Reputation Passport" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Verified Skill Passport Network" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Agent Arena", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Arena Studio, Code Archive & Agent Bridge" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download Markdown" })).toHaveAttribute(
      "href",
      "/guide.md",
    );

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("Markdown guide downloads with cacheable text/markdown content", async ({ request }) => {
    const response = await request.get("/guide.md");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/markdown");
    const body = await response.text();
    expect(body).toContain("# ContestRadar Guide");
    expect(body).toContain("## Quick start");
    expect(body).toContain("## Contest week playbook");
  });

  test("signed-in sidebar links to the guide", async ({ page, context, baseURL }) => {
    const account = await createTestAccount("guide");
    try {
      await signInContext(context, account, baseURL);
      await page.goto("/dashboard");
      const guideLink = page.getByRole("link", { name: "Guide", exact: true }).first();
      await expect(guideLink).toBeVisible();
      await guideLink.click();
      await expect(page).toHaveURL(/\/guide$/);
      await expect(page.getByRole("link", { name: "Open dashboard" })).toBeVisible();
    } finally {
      await account.cleanup();
    }
  });
});
