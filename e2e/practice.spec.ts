import { expect, test } from "@playwright/test";

test.describe("Practice sets", () => {
  test("renders curated sets, problem links, tiers, and search", async ({ page }) => {
    await page.goto("/practice");

    await expect(
      page.getByRole("heading", { name: "Pick a set, work in order, hit the checkpoint" }),
    ).toBeVisible();
    await expect(page.getByText("Curated sets", { exact: true })).toBeVisible();
    await expect(page.getByText("Problems", { exact: true })).toBeVisible();
    await expect(page.getByText(/Showing 28 of 28 sets/i)).toBeVisible();

    const firstSet = page.locator("#set-arrays-prefix-sums");
    await expect(firstSet.getByRole("heading", { name: "Arrays, Prefix Sums & Bit Basics" })).toBeVisible();
    const firstProblem = firstSet.getByRole("link", { name: /Weird Algorithm/ });
    await expect(firstProblem).toHaveAttribute("href", "https://cses.fi/problemset/task/1068");
    await expect(firstProblem).toHaveAttribute("target", "_blank");
    await expect(firstProblem).toHaveAttribute("rel", /noopener/);
    await expect(firstSet.getByText("Checkpoint", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Advanced", exact: true }).click();
    await expect(page.getByText(/Showing 9 of 28 sets/i)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Fenwick Tree & Segment Tree", exact: true }),
    ).toBeVisible();

    await page.getByLabel("Search practice sets").fill("binary lifting");
    await expect(page.getByText(/Showing 1 of 28 sets/i)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Binary Lifting, LCA & Tree Queries", exact: true }),
    ).toBeVisible();

    await page.getByLabel("Search practice sets").fill("no-such-topic-xyz");
    await expect(page.getByText("No practice sets match that filter.")).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText(/Showing 28 of 28 sets/i)).toBeVisible();
  });

  test("tracks solved progress locally and keeps it across reloads", async ({ page }) => {
    await page.goto("/practice");

    const overall = page.getByRole("progressbar", { name: "Overall practice progress" });
    await expect(overall).toHaveAttribute("aria-valuenow", "0");

    const firstProblem = page.getByRole("checkbox", { name: "Mark Weird Algorithm solved" });
    await firstProblem.check();
    await expect(firstProblem).toBeChecked();
    await expect(overall).toHaveAttribute("aria-valuenow", "1");
    await expect(
      page.getByRole("progressbar", { name: "Arrays, Prefix Sums & Bit Basics progress" }),
    ).toHaveAttribute("aria-valuenow", "1");

    await page.reload();
    await expect(page.getByRole("progressbar", { name: "Overall practice progress" })).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
    await expect(page.getByRole("checkbox", { name: "Mark Weird Algorithm solved" })).toBeChecked();

    await page.getByRole("button", { name: "Continue next unsolved set" }).click();
    await expect(page.locator("#set-arrays-prefix-sums")).toBeInViewport();

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Clear saved progress" }).click();
    await expect(page.getByRole("progressbar", { name: "Overall practice progress" })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });

  test("keeps tracks and the reference index available", async ({ page }) => {
    await page.goto("/practice");

    await page.getByRole("tab", { name: "Tracks" }).click();
    await expect(
      page.getByRole("heading", { name: "Pick a track, then follow its sets in order" }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Browse advanced sets/ }).click();
    await expect(page.getByText(/Showing 9 of 28 sets/i)).toBeVisible();

    await page.getByRole("tab", { name: "Reference" }).click();
    await expect(
      page.getByRole("heading", { name: "Topic notes beyond the practice sets" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Data structures", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Algorithms", exact: true })).toBeVisible();
  });

  test("fits a 390px viewport without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/practice");
    await expect(page.locator("#set-arrays-prefix-sums")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
