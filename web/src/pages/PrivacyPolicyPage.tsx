import { Link } from "react-router-dom";
import { AppShell } from "../components/AppShell";

export function PrivacyPolicyPage() {
  return (
    <AppShell showBack backTo="/landing">
      <article className="max-w-3xl mx-auto bg-surface border border-border rounded-xl p-6 sm:p-8 shadow-card flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <p className="text-xs font-bold text-accent m-0">Kebijakan Privasi · Diperbarui 7 Desember 2026</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-text m-0">
            Kebijakan Privasi Perpus Islam
          </h1>
          <p className="text-sm text-muted m-0">
            Perpus Islam menghormati ketenangan membaca Anda: zero iklan, zero pelacak periklanan pihak ketiga, dan kendali penuh atas data akun Anda.
          </p>
        </header>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-text m-0">1. Data yang Kami Simpan</h2>
          <ul className="text-sm text-muted m-0 pl-5 flex flex-col gap-1.5">
            <li><strong>Data Akun:</strong> Nama tampilan, alamat email, dan hash kata sandi (Argon2id).</li>
            <li><strong>Aktivitas Belajar:</strong> Koleksi kitab tersimpan, sorotan Stabilo lima warna, riwayat baca harian, serta riwayat obrolan Tanya AI (khusus pengguna Pro AI).</li>
            <li><strong>Cookie Esensial:</strong> Hanya satu cookie sesi <code>HttpOnly</code> untuk menjaga status login Anda (tanpa cookie iklan).</li>
          </ul>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-text m-0">2. Pemroses Data Pihak Ketiga</h2>
          <p className="text-sm text-muted m-0">
            Kami hanya meneruskan data seperlunya kepada penyedia infrastruktur resmi sesuai fitur yang Anda gunakan:
          </p>
          <ul className="text-sm text-muted m-0 pl-5 flex flex-col gap-1.5">
            <li><strong>Penyedia Hosting &amp; Basis Data PostgreSQL:</strong> Menyimpan akun, koleksi, sorotan Stabilo, dan log aktivitas baca secara terenkripsi.</li>
            <li><strong>Google OAuth 2.0 (Opsional):</strong> Hanya dipakai bila Anda memilih tombol Masuk dengan Google (cakupan minimal: <code>openid email profile</code>).</li>
            <li><strong>Google Gemini / OpenAI (Opsional — Pro AI):</strong> Hanya menerima pertanyaan atau lembar teks Arab saat Anda menekan Tanya AI, Terjemah AI, atau Beri Harakat AI.</li>
            <li><strong>Midtrans / Xendit (Opsional — Pro AI):</strong> Memproses transaksi aktivasi Paket Pro AI melalui QRIS atau Virtual Account.</li>
            <li><strong>Resend:</strong> Mengirim email atur ulang kata sandi dan bukti aktivasi Paket Pro AI.</li>
            <li><strong>Cloudflare R2 (Opsional):</strong> Menyajikan berkas PDF kitab pindaian apabila diaktifkan oleh pengelola server.</li>
          </ul>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-text m-0">3. Penghapusan Akun Permanen</h2>
          <p className="text-sm text-muted m-0">
            Anda dapat menghapus seluruh akun, koleksi, Stabilo, riwayat baca, dan obrolan AI secara permanen kapan saja melalui menu{" "}
            <Link to="/profil" className="text-accent font-semibold hover:underline">
              Profil → Hapus akun permanen
            </Link>
            .
          </p>
        </section>

        <footer className="pt-4 border-t border-border text-xs text-muted flex flex-wrap justify-between gap-2">
          <span>Kontak privasi: hello@moestech.my.id</span>
          <span>Hak Cipta © 2026 Ujang Mustamar (MIT)</span>
        </footer>
      </article>
    </AppShell>
  );
}
