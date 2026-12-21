import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createTestAccount, signInContext, type TestAccount } from "./helpers";

test.describe("Dashboard first-run activation", () => {
  let account: TestAccount;

  test.beforeEach(async ({ context, baseURL }) => {
    account = await createTestAccount("activation");
    await signInContext(context, account, baseURL);
  });

  test.afterEach(async () => {
    if (!account) return;
    await account
      .query("DELETE FROM alert_subscriptions WHERE destination = $1", [account.email])
      .catch(() => {});
    await account.cleanup();
  });

  test("shows the handle-first empty state and linked pending steps", async ({ page }) => {
    await page.goto("/dashboard");

    const panel = page.locator('[data-activation="pending"]');
    await expect(panel).toBeVisible();
    await expect(
      panel.getByRole("heading", { name: "Activate your contest signal." }),
    ).toBeVisible();
    await expect(panel.getByText("0 of 4 complete")).toBeVisible();
    await expect(panel.getByText("4 steps left")).toBeVisible();
    await expect(
      panel.getByRole("progressbar", { name: "First-run setup progress" }),
    ).toHaveAttribute("aria-valuenow", "0");

    const empty = panel.locator("[data-activation-empty]");
    await expect(empty).toBeVisible();
    await expect(empty.getByText("Rating-aware features need a handle first.")).toBeVisible();
    await expect(empty.getByRole("link", { name: "Link your first handle" })).toHaveAttribute(
      "href",
      "/profile#link-codeforces",
    );

    await expect(panel.locator('[data-step="codeforces-handle"]')).toHaveAttribute(
      "data-done",
      "false",
    );
    await expect(panel.getByRole("link", { name: "Link Codeforces handle" })).toHaveAttribute(
      "href",
      "/profile#link-codeforces",
    );
    await expect(panel.getByRole("link", { name: "Add platform handle" })).toHaveAttribute(
      "href",
      "/profile#performance-handles",
    );
    await expect(panel.getByRole("link", { name: "Set up alerts" })).toHaveAttribute(
      "href",
      "/alerts",
    );
    await expect(panel.getByRole("link", { name: "Generate agent plan" })).toHaveAttribute(
      "href",
      "/agent",
    );
  });

  test("updates progress from live account data and collapses when complete", async ({
    page,
  }) => {
    await account.query("UPDATE users SET cf_handle = $1 WHERE id = $2", [
      "tourist",
      account.userId,
    ]);
    await page.goto("/dashboard");

    let panel = page.locator('[data-activation="pending"]');
    await expect(panel).toBeVisible();
    await expect(panel.getByText("2 of 4 complete")).toBeVisible();
    await expect(
      panel.getByRole("progressbar", { name: "First-run setup progress" }),
    ).toHaveAttribute("aria-valuenow", "50");
    await expect(panel.locator("[data-activation-empty]")).toHaveCount(0);
    await expect(panel.locator('[data-step="codeforces-handle"]')).toHaveAttribute(
      "data-done",
      "true",
    );
    await expect(panel.locator('[data-step="platform-handles"]')).toHaveAttribute(
      "data-done",
      "true",
    );
    await expect(panel.locator('[data-step="alerts"]')).toHaveAttribute("data-done", "false");
    await expect(panel.locator('[data-step="agent-plan"]')).toHaveAttribute(
      "data-done",
      "false",
    );

    await account.query(
      `INSERT INTO alert_subscriptions
         (channel, destination, platforms, lead_minutes, confirmed, unsubscribe_token, user_id)
       VALUES ('email', $1, ARRAY['codeforces'], 60, TRUE, $2, $3)`,
      [account.email, randomUUID(), account.userId],
    );
    await account.query(
      `INSERT INTO agent_runs (id, user_id, kind, status, summary, plan)
       VALUES ($1, $2, 'weekly', 'proposed', 'E2E activation plan', '{}'::jsonb)`,
      [randomUUID(), account.userId],
    );

    await page.reload();
    panel = page.locator('[data-activation="complete"]');
    await expect(panel).toBeVisible();
    await expect(panel.getByText("4 of 4 complete")).toBeVisible();
    await expect(panel.getByText("All steps done")).toBeVisible();
    await expect(panel.getByRole("link", { name: "Agent Core" })).toHaveAttribute(
      "href",
      "/agent",
    );
    await expect(page.locator('[data-activation="pending"]')).toHaveCount(0);
  });

  test("keeps the activation panel within a 360px viewport", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto("/dashboard");
    await expect(page.locator('[data-activation="pending"]')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  });
});
