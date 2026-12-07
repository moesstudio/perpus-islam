import { expect, test } from "@playwright/test";
import { attachGuards, expectZeroAxeViolations, registerUserViaUi } from "./helpers";

test.describe("F09 Super Admin Dashboard", () => {
  test("F09-RBAC regular user sees 403 notice, Super Admin manages users, books & settings", async ({
    page,
  }) => {
    attachGuards(page);

    // 1. Register normal user and confirm /admin blocks them cleanly
    await registerUserViaUi(page, {
      name: "Pembaca Biasa AdminTest",
      email: "biasa-admin-test@contoh.id",
      password: "password123",
    });
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Akses Ditolak (403)" })).toBeVisible();
    await expectZeroAxeViolations(page);

    // 2. Log out and sign in as bootstrapped Super Admin
    await page.goto("/profil");
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await page.getByLabel("Email").fill("admin@moestech.my.id");
    await page.getByLabel("Kata sandi", { exact: true }).fill("TestAdminPass123!");
    await page.getByRole("button", { name: "Masuk", exact: true }).click();

    await expect(page.getByText("Super Admin", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Dashboard Super Admin/i })).toBeVisible();
    await page.getByRole("link", { name: /Dashboard Super Admin/i }).click();

    await expect(page.getByRole("heading", { name: "Kendali Pusat Perpus Islam" })).toBeVisible();
    await expect(page.getByText("Status Infrastruktur")).toBeVisible();
    await expectZeroAxeViolations(page);

    // 3. Users tab: upgrade regular user to Pro AI
    await page.getByRole("tab", { name: "Pengguna" }).click();
    await expect(page.getByText("biasa-admin-test@contoh.id")).toBeVisible();
    const activateProBtn = page.getByRole("button", { name: "Aktifkan Pro AI" }).first();
    await activateProBtn.click();
    await expect(page.getByRole("status")).toContainText("Pro AI");
    await expectZeroAxeViolations(page);

    // 4. Books tab: create new book + Arabic sheet, verify it shows in catalog & clean up
    await page.getByRole("tab", { name: "Kitab & Korpus" }).click();
    await page.getByLabel("Judul Latin").fill("Safinatun Najah Test");
    await page.getByLabel("Judul Arab").fill("سفينة النجاة");
    await page.getByLabel("Pengarang").fill("Syekh Salim bin Sumair");
    await page.getByLabel("Teks Arab Lembar 1 (opsional)").fill("أركان الإسلام خمسة شهادة أن لا إله إلا الله");
    await page.getByRole("button", { name: /Simpan Kitab/i }).click();
    await expect(page.getByRole("status")).toContainText("Safinatun Najah Test");

    // Verify new book appears in public catalog
    await page.goto("/katalog?q=Safinatun");
    await expect(page.getByText("Safinatun Najah Test")).toBeVisible();

    // Return to /admin and delete the test book cleanly
    await page.goto("/admin");
    await page.getByRole("tab", { name: "Kitab & Korpus" }).click();
    const rowDeleteButtons = page.locator("section", { hasText: "Daftar Kitab Aktif" }).getByRole("button", { name: "Hapus" });
    await rowDeleteButtons.last().click();
    await expect(page.getByRole("status")).toContainText("dihapus dari katalog");

    // 5. Transactions & Settings tabs render cleanly with zero Axe AA issues
    await page.getByRole("tab", { name: "Transaksi & Usulan" }).click();
    await expect(page.getByRole("heading", { name: /Transaksi Paket Pro AI/i })).toBeVisible();
    await page.getByRole("tab", { name: "Pengaturan Sistem" }).click();
    await expect(page.getByRole("heading", { name: /Pengaturan Runtime & Kunci AI/i })).toBeVisible();
    await expectZeroAxeViolations(page);

    // 6. Super Admin can change password directly from /profil UI
    await page.goto("/profil");
    await page.getByRole("button", { name: "Ubah kata sandi" }).click();
    await page.getByLabel("Kata sandi baru", { exact: true }).fill("RotatedAdminPass456!");
    await page.getByLabel("Konfirmasi kata sandi baru").fill("RotatedAdminPass456!");
    await page.getByRole("button", { name: "Simpan kata sandi" }).click();
    await expect(page.getByRole("status")).toContainText("Kata sandi berhasil diperbarui");
    await expectZeroAxeViolations(page);
  });
});
