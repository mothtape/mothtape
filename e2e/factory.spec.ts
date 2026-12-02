import { expect, test } from "@playwright/test";

test("the factory page shows the replay, the gates and labelled illustrative runs", async ({ page }) => {
  await page.goto("/factory");
  await expect(page.getByRole("heading", { level: 1, name: "Every puzzle passed Qodo first." })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Factory" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText(/illustrative until the live ledger is wired/)).toBeVisible();

  const gates = page.locator("#gates");
  await expect(gates.getByRole("heading", { level: 2, name: "The gates" })).toBeVisible();
  for (const name of ["Ticket", "Coding agent", "Qodo local review", "CI", "Qodo PR review", "A person merges", "Sealed"]) {
    await expect(gates.getByRole("heading", { level: 3, name, exact: true })).toBeVisible();
  }
  await expect(gates.getByText("planned")).toBeVisible();

  const runs = page.locator("#runs");
  await expect(runs.getByText("Illustrative until the live ledger is wired")).toBeVisible();
  await expect(runs.getByText("illustrative", { exact: true })).toHaveCount(3);
});

test("a gate opens its artifact and Escape returns to the replay", async ({ page }) => {
  await page.goto("/factory");
  const gate = page.getByRole("button", { name: /^Ticket/ });
  await gate.click();
  await expect(gate).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("heading", { level: 3, name: "Issue #442" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to replay" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(gate).toHaveAttribute("aria-expanded", "false");
  await expect(gate).toBeFocused();
});

test("the final gate opens its own artifact, and the active gate is the current step", async ({ page }) => {
  await page.goto("/factory");
  // Opening a gate jumps the replay to that gate's last step; paused, it stays there.
  await page.getByRole("button", { name: "Pause" }).click();
  const sealed = page.getByRole("button", { name: /^Sealed/ });
  await sealed.click();
  await expect(page.getByRole("heading", { level: 3, name: "Sealed and published" })).toBeVisible();
  await page.keyboard.press("Escape");
  // The final gate is the current step too, not only done.
  await expect(sealed).toHaveAttribute("aria-current", "step");

  const human = page.getByRole("button", { name: /^Human/ });
  await human.click();
  await page.keyboard.press("Escape");
  await expect(human).toHaveAttribute("aria-current", "step");
  await expect(sealed).not.toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("figure").getByRole("status")).toContainText("Approved and merged by a maintainer");
});
