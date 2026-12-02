import { expect, test, type Page } from "@playwright/test";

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

async function missThreeOnPractice(page: Page) {
  await page.goto("/play?puzzle=004");
  await page.getByRole("button", { name: "Bug" }).click();
  for (const line of [6, 7, 8]) {
    await page.getByRole("button", { name: `src/invites/invites.ts line ${line}`, exact: true }).click();
    await page.getByRole("button", { name: /Tape it/ }).click();
    await expect(page.getByRole("button", { name: `Tape it (${3 - (line - 5)} left)` })).toBeVisible();
  }
}

test("three misses on a practice puzzle reveal the answer, also after a reload", async ({ page }) => {
  await missThreeOnPractice(page);
  await expect(page.getByText("Out of tries")).toBeVisible();
  await expect(page.getByText("src/invites/invites.ts:57")).toBeVisible();
  await expect(page.getByText(/Solved in/)).toHaveCount(0);

  await page.reload();
  await expect(page.getByText("Out of tries")).toBeVisible();
  await expect(page.getByText("src/invites/invites.ts:57")).toBeVisible();
});

test("a refused reveal shows only that the answer is not available", async ({ page }) => {
  await page.route("**/api/puzzles/004/reveal", (route) => route.fulfill({ status: 403, json: { error: "not_yet" } }));
  await missThreeOnPractice(page);
  await expect(page.getByText("The answer is not available yet.")).toBeVisible();
  await expect(page.getByText("Out of tries")).toHaveCount(0);
  await expect(page.getByText("src/invites/invites.ts:57")).toHaveCount(0);
});

test("today's puzzle never asks for the reveal", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/reveal")) asked.push(req.url());
  });
  await page.goto("/play");
  await page.getByRole("button", { name: "Bug" }).click();
  for (const line of [14, 15, 16]) {
    await page.getByRole("button", { name: `src/export/handler.ts line ${line}` }).click();
    await page.getByRole("button", { name: /Tape it/ }).click();
  }
  await expect(page.getByText("No tries left. A new pull request opens tomorrow.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No tries left. A new pull request opens tomorrow.")).toBeVisible();
  expect(asked).toEqual([]);
});

test("today's puzzle, missed out after midnight, asks for the reveal", async ({ page }) => {
  // The server's clock is pinned, so midnight is played by the guess route saying the day has passed.
  await page.route("**/api/guess", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), isToday: false } });
  });
  const reveal = { answer: { file: "src/export/handler.ts", line: 17, type: "requirement" }, explanation: "e2e", fix: "e2e" };
  await page.route("**/api/puzzles/001/reveal", (route) => route.fulfill({ status: 200, json: reveal }));

  await page.goto("/play");
  await page.getByRole("button", { name: "Bug" }).click();
  for (const line of [14, 15, 16]) {
    await page.getByRole("button", { name: `src/export/handler.ts line ${line}` }).click();
    await page.getByRole("button", { name: /Tape it/ }).click();
  }
  await expect(page.getByText("Out of tries")).toBeVisible();
  await expect(page.getByText("src/export/handler.ts:17")).toBeVisible();
  await expect(page.getByText("No tries left. A new pull request opens tomorrow.")).toHaveCount(0);
});

test("an unknown or malformed puzzle id is a 404", async ({ page }) => {
  for (const id of ["999", "abc"]) {
    // The page streams under Cache Components, so the status line is already 200 when notFound() runs.
    await page.goto(`/play?puzzle=${id}`);
    await expect(page.getByText("This page could not be found.")).toBeVisible();
    await expect(page.getByRole("button", { name: /Tape it/ })).toHaveCount(0);
  }
});
