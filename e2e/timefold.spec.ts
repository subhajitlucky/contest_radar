import { expect, test } from "@playwright/test";

test.describe("Timefold planner", () => {
  test("renders controls and builds a plan from the live schedule", async ({
    page,
  }) => {
    await page.goto("/timefold");
    await expect(
      page.getByRole("heading", { level: 1, name: /actually fit/i }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: /Shape your week/i })).toBeVisible();

    const sleepGuard = page.getByRole("checkbox", { name: /Sleep guard/i });
    if (await sleepGuard.isChecked()) {
      await sleepGuard.uncheck();
    }

    await expect(page.getByText(/clash-free round.* selected/i)).toBeVisible();
    await expect(page.getByRole("link", { name: "E2E Practice Round" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Download \.ics/i })).toBeVisible();
    await expect(page).toHaveURL(/\/timefold\?.*weeklyCap=/);
  });

  test("serves the plan JSON and an ICS export with the same options", async ({
    request,
  }) => {
    const query =
      "days=7&platforms=codeforces&weeklyCap=2&dailyMinutes=180&maxPerDay=1&upsolveMinutes=30&sleepGuard=0&sleepStart=23&sleepEnd=7&timeZone=UTC";

    const planResponse = await request.get(`/api/timefold?${query}`);
    expect(planResponse.status()).toBe(200);
    const payload = await planResponse.json();
    expect(payload.ok).toBe(true);
    expect(payload.plan.options.days).toBe(7);
    expect(payload.plan.options.timeZone).toBe("UTC");
    expect(payload.plan.totals.selectedCount).toBeGreaterThanOrEqual(1);
    expect(payload.plan.totals.clashesDodged).toBe(0);

    const icsResponse = await request.get(`/api/timefold.ics?${query}`);
    expect(icsResponse.status()).toBe(200);
    expect(icsResponse.headers()["content-type"]).toContain("text/calendar");
    expect(icsResponse.headers()["content-disposition"]).toContain(
      "contestradar-timefold-7d.ics",
    );
    const ics = await icsResponse.text();
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
  });
});
