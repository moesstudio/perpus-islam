import { expect, test } from "@playwright/test";
import { attachGuards, expectZeroAxeViolations, registerUserViaUi } from "./helpers";

test.describe("F07-F08 Auth, Settings, Activity, Help, Pro Upgrade & Account Deletion", () => {
  test("F07-N1 wrong password shows error cleanly without 5xx", async ({ page }) => {
    attachGuards(page, { allow401Console: true });
    await page.goto("/profil");
    await page.getByLabel("Email").fill("nonexistent@contoh.id");
    await page.getByLabel("Kata sandi", { exact: true }).fill("wrongpass");
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.getByRole("alert")).toContainText("Email atau kata sandi salah");
  });

  test("F07-H1, F08-H1, F07-N2 settings, language, activity, help, Pro unlock & delete account", async ({ page }) => {
    attachGuards(page);
    await registerUserViaUi(page, {
      name: "Santri E2E Tiga",
      email: "e2e-three@contoh.id",
      password: "password123",
    });
    await expectZeroAxeViolations(page);

    // S21 Reading Settings
    await page.goto("/profil/tampilan");
    await page.getByRole("button", { name: "amiri" }).click();
    await expect(page.getByRole("button", { name: "amiri" })).toHaveAttribute("aria-pressed", "true");
    await expectZeroAxeViolations(page);

    // S10 Language switch (EN -> ID)
    await page.goto("/profil/bahasa");
    await page.getByRole("button", { name: /English/i }).click();
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Explore classical Islamic scholarship" })
    ).toBeVisible();
    await page.goto("/profil/bahasa");
    await page.getByRole("button", { name: /Bahasa Indonesia/i }).click();

    // S20 Reading Activity
    await page.goto("/profil/aktivitas");
    await expect(page.getByRole("heading", { name: "Aktivitas baca" })).toBeVisible();
    await expect(page.getByText("Kitab dibaca")).toBeVisible();
    await expectZeroAxeViolations(page);

    // Landing Page & Legal pages SEO + WCAG check
    await page.goto("/landing");
    await expect(page.getByRole("heading", { name: /gratis tanpa iklan/i })).toBeVisible();
    await expectZeroAxeViolations(page);

    await page.goto("/privasi");
    await expect(page.getByRole("heading", { name: /Kebijakan Privasi Perpus Islam/i })).toBeVisible();
    await expectZeroAxeViolations(page);

    await page.goto("/ketentuan");
    await expect(page.getByRole("heading", { name: /Ketentuan Penggunaan Perpus Islam/i })).toBeVisible();
    await expectZeroAxeViolations(page);

    // S12 Help & FAQ
    await page.goto("/bantuan");
    await expect(page.getByRole("heading", { name: "Pusat bantuan" })).toBeVisible();
    await page.getByRole("button", { name: /perbedaan akun Gratis dan Pro AI/i }).click();
    await expect(page.getByText(/Seluruh kitab, pencarian ibarat Arab/i)).toBeVisible();
    await expectZeroAxeViolations(page);

    // Free user can directly read Al-Asybah without paying
    await page.goto("/teks/al-asybah-wan-nazhair");
    await expect(page.getByText("Al-Asybah wan Nazhair")).toBeVisible();

    // F08-H1 Activate Pro AI unlocks Terjemah AI & Harakat AI on sheets
    await page.goto("/pro");
    await page.getByRole("tab", { name: /Tahunan/i }).click();
    await page.getByLabel("Nomor HP atau WhatsApp").or(page.getByPlaceholder("0812xxxxxxxx")).fill("081234567890");
    await page.getByRole("button", { name: /Aktifkan Pro AI/i }).click();
    await expect(page.getByText(/sudah aktif/i)).toBeVisible();

    await page.goto("/teks/al-asybah-wan-nazhair");
    await page.getByRole("button", { name: "Terjemahkan" }).first().click();
    await expect(page.getByText(/Kaidah Pertama/i)).toBeVisible();

    // F07-N2 Permanent account deletion
    await page.goto("/profil");
    await page.getByRole("button", { name: "Hapus akun permanen" }).click();
    await page.getByRole("button", { name: "Ya, hapus akun" }).click();
    await expect(page.getByRole("heading", { name: "Masuk ke akun pembaca" })).toBeVisible();
  });
});
