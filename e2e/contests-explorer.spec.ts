import { expect, test } from "@playwright/test";

test.describe("contests explorer", () => {
  test("filters by quick date range chips while keeping URL state", async ({ page }) => {
    await page.goto("/contests");

    const seeded = page.getByText("E2E Practice Round").first();
    await expect(seeded).toBeVisible();

    const thisWeek = page.getByRole("button", { name: "This week" });
    await thisWeek.click();
    await expect(thisWeek).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/range=week/);
    await expect(seeded).toBeVisible();

    const liveNow = page.getByRole("button", { name: "Live now" });
    await liveNow.click();
    await expect(liveNow).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/range=live/);
    await expect(page.getByText("E2E Practice Round")).toHaveCount(0);

    const next24h = page.getByRole("button", { name: "Next 24h" });
    await next24h.click();
    await expect(next24h).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/range=next24h/);
    await expect(page.getByText("E2E Practice Round")).toHaveCount(0);

    await page.getByRole("group", { name: "Date range" }).getByRole("button", { name: "All" }).click();
    await expect(page).not.toHaveURL(/range=/);
    await expect(seeded).toBeVisible();
  });

  test("restores search, platform, view, range, and saved filters from the URL", async ({ page }) => {
    await page.goto("/contests");

    await page.getByLabel("Search contests").fill("E2E");
    await page.getByRole("button", { name: "Grid view" }).click();
    await page.getByRole("button", { name: "This week" }).click();
    await page.getByRole("button", { name: /^Codeforces/ }).click();

    await expect(page).toHaveURL(/q=E2E/);
    await expect(page).toHaveURL(/platform=codeforces/);
    await expect(page).toHaveURL(/view=grid/);
    await expect(page).toHaveURL(/range=week/);

    await page.getByRole("button", { name: /^Saved/ }).click();
    await expect(page).toHaveURL(/favorites=1/);

    await page.reload();

    await expect(page.getByLabel("Search contests")).toHaveValue("E2E");
    await expect(page.getByRole("button", { name: "Grid view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "This week" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: /^Codeforces/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: /^Saved/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page).toHaveURL(/favorites=1/);
    await expect(page).toHaveURL(/range=week/);
  });

  test("has no horizontal overflow and usable chip targets at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/contests");

    await expect(page.getByRole("button", { name: "This week" })).toBeVisible();

    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      return Math.max(root.scrollWidth, document.body.scrollWidth) - root.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(1);

    const chipBox = await page.getByRole("button", { name: "This week" }).boundingBox();
    expect(chipBox?.height ?? 0).toBeGreaterThanOrEqual(43);
  });
});
