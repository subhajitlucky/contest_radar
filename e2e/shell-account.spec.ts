import { expect, test } from "@playwright/test";
import { createTestAccount, signInContext, type TestAccount } from "./helpers";

test.describe("Public and app shell separation", () => {
  let account: TestAccount;

  test.beforeEach(async ({ context, baseURL }) => {
    account = await createTestAccount("shell");
    await signInContext(context, account, baseURL);
  });

  test.afterEach(async () => {
    await account?.cleanup();
  });

  test("signed-in public routes stay inside the dashboard shell", async ({ page }) => {
    for (const route of [
      "/",
      "/contests",
      "/alerts",
      "/developers",
      "/support",
      "/about",
      "/timefold",
      "/calendar",
    ]) {
      const response = await page.goto(route);
      expect(response?.status(), route).toBe(200);
      await expect(page.locator(".public-main"), route).toHaveCount(0);
      await expect(page.locator("aside.app-sidebar"), route).toBeVisible();
      await expect(page.locator("header.app-topbar"), route).toBeVisible();
      await expect(
        page.locator("aside.app-sidebar").getByRole("link", { name: "Overview" }),
        route,
      ).toBeVisible();
    }
  });

  test("sidebar navigation keeps the dashboard shell across public feature routes", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    const sidebar = page.locator("aside.app-sidebar");
    await expect(sidebar).toBeVisible();

    await sidebar.getByRole("link", { name: "Schedule" }).click();
    await page.waitForURL(/\/contests$/);
    await expect(page.locator("aside.app-sidebar")).toBeVisible();
    await expect(page.locator("header.app-topbar")).toBeVisible();
    await expect(page.locator(".public-main")).toHaveCount(0);
    await expect(
      page.locator("aside.app-sidebar").getByRole("link", { name: "Schedule" }),
    ).toHaveAttribute("aria-current", "page");

    await page.locator("aside.app-sidebar").getByRole("link", { name: "Timefold" }).click();
    await page.waitForURL(/\/timefold$/);
    await expect(page.locator("aside.app-sidebar")).toBeVisible();
    await expect(page.locator("header.app-topbar")).toBeVisible();
    await expect(page.locator(".public-main")).toHaveCount(0);

    await page.locator("aside.app-sidebar").getByRole("link", { name: "Alerts" }).click();
    await page.waitForURL(/\/alerts$/);
    await expect(page.locator("aside.app-sidebar")).toBeVisible();
    await expect(page.locator("header.app-topbar")).toBeVisible();
  });

  test("signed-in app routes use the dashboard shell", async ({ page }) => {
    for (const route of ["/dashboard", "/profile", "/upsolve", "/teams", "/watch"]) {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await expect(page.locator("aside.app-sidebar")).toBeVisible();
      await expect(page.locator("header.app-topbar")).toBeVisible();
      await expect(page.locator(".public-main")).toHaveCount(0);
    }
  });

  test("desktop sidebar shows the account email and signs out", async ({ page }) => {
    await page.goto("/dashboard");
    const sidebar = page.locator("aside.app-sidebar");
    await expect(sidebar.getByText(account.email)).toBeVisible();

    const signOut = sidebar.getByRole("button", { name: "Sign out" });
    await expect(signOut).toBeVisible();
    await signOut.click();

    await page.waitForURL("/");
    await expect(page.getByRole("button", { name: "Account menu" })).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /^(Sign in|Get alerts)$/ }).filter({ visible: true }).first(),
    ).toBeVisible();

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("account menu signs out from a signed-in public route on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/support");
    await expect(page.locator("aside.app-sidebar")).toBeHidden();
    await expect(page.locator("header.app-topbar")).toBeVisible();
    await expect(page.locator(".public-main")).toHaveCount(0);

    await page
      .getByRole("button", { name: "Account menu" })
      .filter({ visible: true })
      .first()
      .click();

    const menu = page.getByRole("menu", { name: "Account" });
    await expect(menu).toBeVisible();
    await expect(menu.getByText(account.email)).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Profile" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Upsolve queue" })).toBeVisible();

    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL("/");
    await expect(page.locator("header.app-topbar")).toHaveCount(0);
    await expect(page.locator(".public-main")).toBeVisible();
    await expect(
      page.getByRole("link", { name: /^(Sign in|Get alerts)$/ }).filter({ visible: true }).first(),
    ).toBeVisible();
  });

  test("mobile dashboard account menu signs out without overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard");

    await expect(page.locator("aside.app-sidebar")).toBeHidden();
    const accountButton = page
      .getByRole("button", { name: "Account menu" })
      .filter({ visible: true })
      .first();
    await expect(accountButton).toBeVisible();
    await accountButton.click();

    const menu = page.getByRole("menu", { name: "Account" });
    await expect(menu).toBeVisible();
    await expect(menu.getByText(account.email)).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL("/");
    await expect(page.getByRole("button", { name: "Account menu" })).toHaveCount(0);
  });

  test("signed-in public route keeps the app shell and account menu at 360px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto("/support");

    await expect(page.locator("aside.app-sidebar")).toBeHidden();
    await expect(page.locator("header.app-topbar")).toBeVisible();
    await expect(page.locator(".public-main")).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Mobile primary" }),
    ).toBeVisible();

    const accountButton = page
      .getByRole("button", { name: "Account menu" })
      .filter({ visible: true })
      .first();
    await expect(accountButton).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

    await accountButton.click();
    await expect(page.getByRole("menu", { name: "Account" })).toBeVisible();
    await expect(
      page.getByRole("menu", { name: "Account" }).getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
  });
});
