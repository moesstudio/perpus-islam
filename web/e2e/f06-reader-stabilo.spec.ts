import { expect, test } from "@playwright/test";
import { attachGuards, expectZeroAxeViolations, registerUserViaUi } from "./helpers";

test.describe("F06 Book Reader, Stabilo 5-Color, Makna Mode & Collections", () => {
  test.beforeEach(async ({ page }) => {
    attachGuards(page);
  });

  test("F06-H1, F06-E1, F06-E2 collections + text reader + Stabilo persistence + makna reader", async ({ page }) => {
    await registerUserViaUi(page, {
      name: "Santri E2E Dua",
      email: "e2e-two@contoh.id",
      password: "password123",
    });

    // F06-E2: Bookmark -> Koleksi Saya -> Hapus
    await page.goto("/kitab/fathul-qarib");
    await page.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByRole("button", { name: "Tersimpan" })).toBeVisible();

    await page.goto("/koleksi");
    await expect(page.getByRole("link", { name: /Fathul Qarib al-Mujib/i })).toBeVisible();
    await expectZeroAxeViolations(page);
    await page.getByRole("button", { name: "Hapus" }).click();
    await expect(page.getByRole("heading", { name: "Belum ada kitab tersimpan" })).toBeVisible();

    // F06-H1: Text Reader (Free user sees Pro AI banner cleanly on Terjemahkan/Harakat) + TOC + Jump + Stabilo persistence
    await page.goto("/teks/fathul-qarib");
    await expect(page.getByText("Fathul Qarib al-Mujib")).toBeVisible();
    await expectZeroAxeViolations(page);

    await page.getByRole("button", { name: "Terjemahkan" }).first().click();
    await expect(page.getByText(/Terjemah & Harakat AI tersedia pada Paket Pro AI/i)).toBeVisible();

    await page.getByRole("button", { name: "Beri harakat" }).first().click();
    await expect(page.getByRole("link", { name: "Lihat Paket Pro AI" })).toBeVisible();

    // S18 Daftar Isi drawer + jump + AI chapter map Pro gate
    await page.getByRole("button", { name: "Daftar isi pasal" }).click();
    const tocDialog = page.getByRole("dialog", { name: "Daftar isi pasal" });
    await expect(tocDialog).toBeVisible();
    await expect(tocDialog.getByText(/Lembar 1/)).toBeVisible();
    await tocDialog.getByRole("button", { name: "Petakan pasal dengan AI" }).click();
    await expect(tocDialog.getByText(/Pemetaan pasal AI tersedia untuk akun Pro/i)).toBeVisible();
    await tocDialog.getByRole("button", { name: /Lembar 2/i }).click();
    await expect(tocDialog).toHaveCount(0);
    await expectZeroAxeViolations(page);

    await page.getByRole("button", { name: /\/ 3/ }).click();
    const jumpDialog = page.getByRole("dialog", { name: "Pergi ke lembar" });
    await expect(jumpDialog).toBeVisible();
    await jumpDialog.getByRole("spinbutton").fill("2");
    await jumpDialog.getByRole("button", { name: "Buka" }).click();

    await page.getByRole("button", { name: "Buka alat Stabilo" }).click();
    await expect(page.getByRole("toolbar", { name: "Alat Stabilo lima warna" })).toBeVisible();
    await page.locator("#sheet-1 p span").first().click();

    // Reload and confirm Stabilo persisted from Rust backend
    await page.reload();
    await expect(page.locator("#sheet-1 p span.stabilo-yellow")).toBeVisible();

    await page.getByRole("button", { name: "Buka alat Stabilo" }).click();
    await page.getByRole("button", { name: "Urung" }).click();
    await expect(page.locator("#sheet-1 p span.stabilo-yellow")).toHaveCount(0);

    // Tutup Stabilo dock, uji Pengaturan baca, Cari ibarat & Simpan terakhir baca pada lembar 2
    await page.getByRole("button", { name: "Selesai" }).click();
    await page.getByRole("button", { name: "Pengaturan baca" }).click();
    const settingsDialog = page.getByRole("dialog", { name: "Pengaturan baca" });
    await expect(settingsDialog).toBeVisible();
    await settingsDialog.getByRole("button", { name: "Perbesar huruf" }).click();
    await settingsDialog.getByRole("button", { name: "2 Halaman (Kitab)" }).click();
    await settingsDialog.getByRole("button", { name: "Selesai" }).click();

    await expect(page.locator("#sheet-1 p").first()).toHaveCSS("text-align", "justify");
    await expect(page.locator("#sheet-1")).toBeVisible();
    await expect(page.locator("#sheet-2")).toBeVisible();
    await expectZeroAxeViolations(page);

    await page.getByRole("button", { name: "Mode dua halaman kitab" }).click();

    await page.getByRole("button", { name: "Cari ibarat dalam kitab" }).click();
    await expect(page.getByPlaceholder(/Ketik ibarat/)).toBeVisible();
    await page.getByRole("button", { name: "Tutup pencarian ibarat" }).click();

    await page.locator("#sheet-2").getByRole("button", { name: "Simpan posisi" }).click();
    await expect(page.getByText(/Terakhir baca disimpan:/)).toBeVisible();

    await page.goto("/koleksi");
    await expect(page.getByText(/Lembar 2/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Lanjutkan" }).first()).toHaveAttribute("href", "/teks/fathul-qarib?sheet=2");

    await page.goto("/kitab/fathul-qarib");
    await expect(page.getByRole("button", { name: /Lanjutkan baca \(Lembar 2\)/i })).toBeVisible();

    // F06-E1: Makna Reader + PDF.js Canvas + Night mode + Zoom + Menu modal
    await page.goto("/baca/fathul-qarib?t=makna");
    await expect(page.getByText(/Edisi Makna/)).toBeVisible();
    const pdfCanvas = page.locator("canvas").first();
    await expect(pdfCanvas).toBeVisible({ timeout: 15_000 });
    const box = await pdfCanvas.boundingBox();
    expect(box && box.width > 0 && box.height > 0).toBeTruthy();
    await expectZeroAxeViolations(page);

    await page.getByRole("button", { name: "Mode malam" }).click();
    await page.getByRole("button", { name: "Perbesar" }).click();
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("dialog")).toContainText("Fathul Qarib al-Mujib");
  });
});
