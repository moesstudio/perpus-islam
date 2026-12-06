import { expect, test } from "@playwright/test";
import { attachGuards, expectZeroAxeViolations } from "./helpers";

test.describe("F01-F03 Discovery, Catalog, Authors, Fans & Mobile Layout", () => {
  test.beforeEach(async ({ page }) => {
    attachGuards(page);
  });

  test("F01-H1 browse home -> catalog -> filter Fiqih -> Fathul Qarib detail + axe", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Jelajahi warisan ilmu ulama klasik/i })
    ).toBeVisible();
    await expectZeroAxeViolations(page);

    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Katalog" }).click();
    await expect(page.getByRole("heading", { name: /Katalog kitab dan pengarang/i })).toBeVisible();

    await page.getByRole("button", { name: /Fan: Semua/i }).click();
    await page.getByRole("dialog", { name: "Pilih Fan Ilmu" }).getByRole("button", { name: /^Fiqih\b/i }).click();

    await page.getByRole("link", { name: /Fathul Qarib al-Mujib/i }).first().click();
    await expect(page.getByRole("heading", { name: "Fathul Qarib al-Mujib" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Baca teks Arab" })).toBeVisible();
    await expectZeroAxeViolations(page);
  });

  test("F01-E1 empty catalog search shows empty state and resets cleanly", async ({ page }) => {
    await page.goto("/katalog");
    const search = page.getByLabel("Cari katalog");
    await search.fill("zzzzzzzz");
    await expect(page.getByRole("heading", { name: "Kitab belum ditemukan di katalog" })).toBeVisible();
    await page.getByRole("button", { name: "Setel ulang filter" }).click();
    await expect(page.getByRole("link", { name: /Fathul Qarib al-Mujib/i }).first()).toBeVisible();
  });

  test("F02-H1 catalog Per pengarang tab -> sort A-Z -> author detail", async ({ page }) => {
    await page.goto("/katalog?tab=pengarang");
    await page.getByRole("button", { name: "A sampai Z" }).click();
    await page.getByRole("link", { name: /Imam Jalaluddin as-Suyuthi/i }).click();
    await expect(page.getByRole("heading", { name: "Imam Jalaluddin as-Suyuthi" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Karya tersedia" })).toBeVisible();
    await expectZeroAxeViolations(page);
  });

  test("F03-H1 fan directory -> Buka rak filters catalog", async ({ page }) => {
    await page.goto("/fan");
    await expect(page.getByRole("heading", { name: /Direktori bidang ilmu/i })).toBeVisible();
    await page.getByRole("link", { name: "Buka rak" }).click();
    await expect(page).toHaveURL(/\/katalog\?fan=/);
    await expectZeroAxeViolations(page);
  });

  test("RESP-1 zero horizontal overflow on mobile 390x844", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ["/", "/katalog", "/fan"]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);
    }
  });
});
