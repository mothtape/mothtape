import { expect, test } from "@playwright/test";

test("a player finds today's problem and sees the explanation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: "Rate-limit CSV exports" })).toBeVisible();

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
});

test("three misses end the game, and a reload does not bring tries back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Bug" }).click();
  for (const line of [14, 15, 16]) {
    await page.getByRole("button", { name: `src/export/handler.ts line ${line}` }).click();
    await page.getByRole("button", { name: /Tape it/ }).click();
    await expect(page.getByRole("button", { name: `Tape it (${3 - (line - 13)} left)` })).toBeVisible();
  }
  await expect(page.getByText("No tries left. A new pull request opens tomorrow.")).toBeVisible();

  await page.reload();
  await expect(page.getByText("No tries left. A new pull request opens tomorrow.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tape it (0 left)" })).toBeDisabled();
});

test("deleted lines cannot be picked", async ({ page }) => {
  await page.goto("/");
  const deleted = page.locator("li", { hasText: 'import type { HttpResult } from "../lib/http";' });
  await expect(deleted.getByRole("button")).toHaveCount(0);
});
