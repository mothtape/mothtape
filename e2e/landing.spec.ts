import { expect, test } from "@playwright/test";

test("the landing hero renders a real diff under labelled sample paths", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "See how you read a diff." })).toBeVisible();

  const board = page.getByTestId("hero-board");
  await expect(board).toBeVisible();
  await expect(board).toContainText("four sample reading paths");
  await expect(board).toContainText("Qodo's pass");
  await expect(board).toContainText("Sample reading paths, generated for this preview");
  await expect(board.locator("canvas")).toBeVisible();
});

test("with no practice puzzle, the hero shows today's PR and never its answer", async ({ page }) => {
  await page.goto("/");
  const board = page.getByTestId("hero-board");
  await expect(board).toContainText("Today's PR #412");
  await expect(board).toContainText("The paths mark no line");
  // No verdict chip, no taped line, nothing from the answer key.
  await expect(board).not.toContainText("Requirement gap");
  const html = await page.content();
  for (const secret of ["req.userId", "keyed by req.ip", "line 17", "Qodo · 1 pass", "Qodo found it"]) {
    expect(html).not.toContain(secret);
  }
});

test("the main CTA opens today's PR", async ({ page }) => {
  await page.goto("/");
  const cta = page.getByRole("link", { name: "Review today's PR" });
  await expect(cta).toHaveAttribute("href", "/play");
  await expect(page.getByRole("link", { name: "Replay a past PR" })).toHaveAttribute("href", "/play");
  await cta.click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByRole("heading", { level: 1, name: "Rate-limit CSV exports" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Today's PR" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("the sections below the fold are readable", async ({ page }) => {
  await page.goto("/");
  for (const name of [
    "How a day works",
    "Three kinds of problem",
    "Every puzzle proves its problem",
    "Your trail is your result",
    "Built by a software factory",
  ]) {
    const heading = page.getByRole("heading", { level: 2, name });
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "Watch the factory" })).toHaveAttribute("href", "/factory");
});

test("the archive is a placeholder with a way back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Archive" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The archive is coming." })).toBeVisible();
  // Answers leave the server only with a solving guess; the placeholder must not promise more.
  await expect(page.getByRole("main")).not.toContainText(/answer/i);
  await page.getByRole("link", { name: "Back to the start" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "See how you read a diff." })).toBeVisible();
});
