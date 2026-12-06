import AxeBuilder from "@axe-core/playwright";
import { expect, Page } from "@playwright/test";

export function attachGuards(page: Page, opts: { allow401Console?: boolean } = {}) {
  page.on("pageerror", (err) => {
    throw new Error(`Uncaught pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const txt = msg.text();
      if (opts.allow401Console && txt.includes("401")) {
        return;
      }
      throw new Error(`Console error: ${txt}`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 500) {
      throw new Error(`HTTP ${res.status()} on ${res.url()}`);
    }
  });
}

export async function expectZeroAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(results.violations).toEqual([]);
}

export async function registerUserViaUi(
  page: Page,
  user: { name: string; email: string; password: string }
) {
  await page.goto("/profil?daftar=1");
  await page.getByLabel("Nama lengkap").fill(user.name);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(user.password);
  await page.getByLabel("Ulangi kata sandi").fill(user.password);
  await page.getByRole("button", { name: "Daftar sekarang" }).click();
  await expect(page.getByRole("heading", { name: user.name })).toBeVisible();
}
