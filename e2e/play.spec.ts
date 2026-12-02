import { expect, test } from "@playwright/test";

test("a player finds today's problem and sees the explanation", async ({ page }) => {
  await page.goto("/play");
  await expect(page.getByRole("heading", { level: 1, name: "Rate-limit CSV exports" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ticket" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "House rules" })).toBeVisible();

  // A wrong line first: the board says so and keeps the answer hidden.
  await page.getByRole("button", { name: "src/export/handler.ts line 16" }).click();
  await page.getByRole("button", { name: "Requirement gap" }).click();
  await page.getByRole("button", { name: /Tape it/ }).click();
  await expect(page.getByText("Not this line.")).toBeVisible();

  // Then the right line and type.
  await page.getByRole("button", { name: "src/export/handler.ts line 17" }).click();
  await page.getByRole("button", { name: /Tape it/ }).click();
  await expect(page.getByText("Solved in 2 tries.")).toBeVisible();
  await expect(page.getByText(/keyed by req.ip/)).toBeVisible();
  await expect(page.getByText("const key = req.userId;")).toBeVisible();
});

test("three misses end the game, and a reload does not bring tries back", async ({ page }) => {
  await page.goto("/play");
  await page.getByRole("button", { name: "Bug" }).click();
  for (const line of [14, 15, 16]) {
    await page.getByRole("button", { name: `src/export/handler.ts line ${line}` }).click();
    await page.getByRole("button", { name: /Tape it/ }).click();
    await expect(page.getByRole("button", { name: `Tape it (${3 - (line - 13)} left)` })).toBeVisible();
  }
  await expect(page.getByText("No tries left. A new pull request opens tomorrow.")).toBeVisible();
  // The controls are disabled now, so focus moves to the outcome instead of being dropped.
  await expect(page.getByRole("status")).toBeFocused();

  await page.reload();
  await expect(page.getByText("No tries left. A new pull request opens tomorrow.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tape it (0 left)" })).toBeDisabled();
});

test("deleted lines cannot be picked", async ({ page }) => {
  await page.goto("/play");
  const deleted = page.locator("li", { hasText: 'import type { HttpResult } from "../lib/http";' });
  await expect(deleted.getByRole("button")).toHaveCount(0);
});

test("the board works from the keyboard and announces feedback", async ({ page }) => {
  await page.goto("/play");
  const line = page.getByRole("button", { name: "src/export/handler.ts line 16" });
  // The name says where the line is; the description reads its code.
  await expect(line).toHaveAccessibleDescription(/const now = deps\.clock\.now\(\);/);
  await line.focus();
  await page.keyboard.press("Enter");
  await expect(line).toHaveAttribute("aria-pressed", "true");

  const bug = page.getByRole("button", { name: "Bug" });
  await bug.focus();
  await page.keyboard.press("Space");
  await expect(bug).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: /Tape it/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Not this line.");
});
