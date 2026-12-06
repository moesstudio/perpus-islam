import { expect, test } from "@playwright/test";
import { attachGuards, expectZeroAxeViolations, registerUserViaUi } from "./helpers";

test.describe("F04-F05 Ibarat Search & Tanya AI RAG", () => {
  test.beforeEach(async ({ page }) => {
    attachGuards(page);
  });

  test("F04-N1 guest searching Ibarat is redirected to login gate with banner", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Ibarat" }).click();
    await page.getByLabel("Kolom pencarian beranda").fill("الوضوء");
    await page.getByRole("button", { name: "Cari" }).click();
    await expect(page).toHaveURL(/\/profil/);
    await expect(page.getByRole("status")).toContainText("Masuk atau buat akun");
  });

  test("F04-H1 & F05-H1 authenticated user runs Tantivy Ibarat search and Tanya AI", async ({ page }) => {
    await registerUserViaUi(page, {
      name: "Santri E2E Satu",
      email: "e2e-one@contoh.id",
      password: "password123",
    });

    // F04: Ibarat full-text Arabic search via Tantivy (100% open & free)
    await page.goto("/ibarat?q=" + encodeURIComponent("فروض الوضوء"));
    await expect(page.getByRole("heading", { name: "Cari ibarat Arab" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Fathul Qarib al-Mujib" }).first()).toBeVisible();
    await expect(page.getByText(/seluruh hasil terbuka gratis/i)).toBeVisible();
    await expectZeroAxeViolations(page);

    await page.getByRole("link", { name: /Buka lembar/i }).first().click();
    await expect(page).toHaveURL(/\/teks\/fathul-qarib/);

    // F05: Tanya AI displays Pro AI card cleanly for Free user, and answers with citations after Pro AI activation
    await page.goto("/tanya");
    await expect(page.getByRole("heading", { name: "Tanya AI berujukan kitab" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Lihat Paket Pro AI" })).toBeVisible();
    await expectZeroAxeViolations(page);

    await page.goto("/pro");
    await page.getByLabel("Nomor HP atau WhatsApp").or(page.getByPlaceholder("0812xxxxxxxx")).fill("081234567890");
    await page.getByRole("button", { name: /Aktifkan Pro AI/i }).click();
    await expect(page.getByText(/sudah aktif/i)).toBeVisible();

    await page.goto("/tanya");
    await page
      .getByRole("button", { name: "Apa saja yang membatalkan wudhu di Fathul Qarib?" })
      .click();
    await expect(page.getByText("Sumber rujukan kitab:")).toBeVisible();
    await expect(page.getByRole("link", { name: /Fathul Qarib al-Mujib/i }).first()).toBeVisible();

    await page.getByRole("button", { name: "Riwayat" }).click();
    const dialog = page.getByRole("dialog", { name: "Riwayat obrolan" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: /membatalkan wudhu/i })).toBeVisible();
  });
});
