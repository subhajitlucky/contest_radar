import { expect, test } from "@playwright/test";

for (const width of [390, 360]) {
  test(`header keeps timezone and account CTA visible at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/contests");

    const header = page.locator("header").first();
    const timezone = header.getByLabel("Time zone").filter({ visible: true }).first();
    const cta = header
      .getByRole("link", { name: /^(Sign in|Dashboard|Get alerts)$/ })
      .filter({ visible: true })
      .first();

    await expect(timezone).toBeVisible();
    await expect(cta).toBeVisible();

    const ctaBox = await cta.boundingBox();
    expect(ctaBox?.height ?? 0).toBeGreaterThanOrEqual(40);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

    const menuButton = header
      .getByRole("button", { name: /open menu/i })
      .filter({ visible: true })
      .first();
    await menuButton.click();
    const menu = page.locator("#public-mobile-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByLabel("Time zone")).toBeVisible();
    await expect(menu.getByRole("link", { name: "Contests" })).toBeVisible();
  });
}
