import { Link } from "react-router-dom";
import { AppShell } from "../components/AppShell";

export function TermsPage() {
  return (
    <AppShell showBack backTo="/landing">
      <article className="max-w-3xl mx-auto bg-surface border border-border rounded-xl p-6 sm:p-8 shadow-card flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <p className="text-xs font-bold text-accent m-0">Syarat &amp; Ketentuan · Diperbarui 7 Desember 2026</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-text m-0">
            Ketentuan Penggunaan Perpus Islam
          </h1>
          <p className="text-sm text-muted m-0">
            Ketentuan ringkas mengenai akses gratis perpustakaan, layanan opsional Pro AI, dan sumber naskah kitab.
          </p>
        </header>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-text m-0">1. Akses Perpustakaan Gratis</h2>
          <p className="text-sm text-muted m-0">
            Seluruh koleksi kitab yang tersedia di server Perpus Islam, pencarian ibarat Arab, pembaca teks &amp; PDF.js, daftar isi pasal, Stabilo lima warna, dan unduhan berkas PDF disediakan secara gratis tanpa iklan.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-text m-0">2. Paket Pro AI &amp; Pembatalan</h2>
          <p className="text-sm text-muted m-0">
            Paket Pro AI (Rp29.000/bulan atau Rp249.000/tahun) bersifat opsional untuk menutup biaya pemrosesan kecerdasan buatan (Tanya AI, Terjemah AI, Harakat AI, Pemetaan Pasal AI). Anda dapat membatalkan pembaruan kapan saja tanpa biaya tersembunyi; apabila dihentikan, akses kitab dan unduhan tetap gratis penuh.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-text m-0">3. Lisensi Kode &amp; Sumber Kitab</h2>
          <p className="text-sm text-muted m-0">
            Perangkat lunak Perpus Islam dilisensikan di bawah{" "}
            <strong>Lisensi MIT (Copyright © 2026 Ujang Mustamar)</strong>. Naskah kitab bersumber dari korpus domain publik terbuka dan edisi yang dikurasi sendiri oleh pengelola server. Jawaban AI bersifat alat bantu mutalaah; rujuk kembali kitab muktabar dan guru untuk penetapan hukum fikih.
          </p>
        </section>

        <footer className="pt-4 border-t border-border text-xs text-muted flex flex-wrap justify-between gap-2">
          <Link to="/privasi" className="text-accent font-semibold hover:underline">
            Baca Kebijakan Privasi
          </Link>
          <span>Dukungan: hello@moestech.my.id</span>
        </footer>
      </article>
    </AppShell>
  );
}
