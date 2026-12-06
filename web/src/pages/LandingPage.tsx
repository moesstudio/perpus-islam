import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Highlighter,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { AppShell } from "../components/AppShell";

const FAQS = [
  {
    q: "Apakah benar seluruh koleksi kitab 100% gratis dan bebas iklan?",
    a: "Benar. Seluruh kitab, pembaca teks Arab & PDF.js, pencarian ibarat, daftar isi, Stabilo lima warna, koleksi, dan unduhan PDF gratis sepenuhnya tanpa iklan pop-up.",
  },
  {
    q: "Mengapa fitur AI memakai paket Pro AI berbayar?",
    a: "Setiap permintaan Tanya AI, Terjemah AI, dan Beri Harakat AI memanggil model bahasa eksternal berbayar. Memisahkan biaya AI membuat perpustakaan inti tetap gratis selamanya bagi semua santri.",
  },
  {
    q: "Bisakah mengimpor korpus terbuka seperti OpenITI atau berkas JSON sendiri?",
    a: "Ya. Perpus Islam dilengkapi utilitas CLI importer untuk memvalidasi, menormalkan teks Arab, dan mengindeks korpus terbuka ke server Anda sendiri.",
  },
  {
    q: "Bagaimana cara memasang di HP Android atau iPhone?",
    a: "Buka melalui Chrome (Android) atau Safari (iPhone) lalu pilih Tambahkan ke Layar Utama. Aplikasi berjalan responsif di ponsel, iPad mode lanskap, dan desktop.",
  },
];

export function LandingPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <AppShell>
      <div className="flex flex-col gap-10">
        {/* 1. Hero */}
        <section className="bg-surface border border-border rounded-xl p-6 sm:p-10 shadow-card grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 flex flex-col gap-5">
            <div className="inline-flex items-center gap-2.5">
              <img
                src="/brand-mark.png"
                alt="Logo Perpus Islam"
                className="w-10 h-10 rounded-lg object-cover shadow-card"
              />
              <span className="text-sm font-bold text-accent">Perpus Islam · 100% Bebas Iklan</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-text m-0">
              Ruang baca kitab klasik gratis tanpa iklan — bayar hanya jika butuh AI
            </h1>
            <p className="text-base text-muted m-0">
              Untuk santri, asatidz, dan peneliti yang membutuhkan pencarian ibarat Arab instan, pembaca kertas nyaman di ponsel hingga iPad, serta unduhan PDF tanpa batas.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/"
                className="h-11 px-6 rounded-pill bg-accent text-on-accent font-semibold text-sm inline-flex items-center gap-2 no-underline hover:bg-accent-hover transition-colors"
              >
                <span>Buka Perpustakaan Gratis</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to="/pro"
                className="h-11 px-5 rounded-pill border border-border-input text-text font-semibold text-sm inline-flex items-center no-underline hover:bg-surface-subtle transition-colors"
              >
                Lihat Paket Pro AI
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <img
              src="/preview-hero.png"
              alt="Pratinjau ruang baca Perpus Islam pada perangkat desktop"
              className="w-full rounded-xl border border-border shadow-glass object-cover"
            />
          </div>
        </section>

        {/* 2. The Problem */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="Masalah yang diselesaikan">
          <div className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col gap-2">
            <h2 className="text-lg font-bold text-text m-0">Tanpa iklan pop-up &amp; bebas unduhan macet</h2>
            <p className="text-sm text-muted m-0 leading-relaxed">
              Aplikasi kitab konvensional kerap memotong konsentrasi belajar dengan iklan sulit ditutup, pembaruan yang gagal memuat teks, dan unduhan kitab satu per satu yang sering terhenti.
            </p>
          </div>
          <div className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col gap-2">
            <h2 className="text-lg font-bold text-text m-0">Layar baca lega &amp; pencarian frasa Arab cepat</h2>
            <p className="text-sm text-muted m-0 leading-relaxed">
              Menu yang terlalu tebal menyisakan sedikit ruang untuk matan kitab, sementara pencarian frasa majemuk tanpa harakat sering meleset. Di Perpus Islam, seluruh kontrol dibuat ringkas dan ringan.
            </p>
          </div>
        </section>

        {/* 3. How It Works */}
        <section className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col gap-4">
          <h2 className="text-xl font-bold text-text m-0">Cara kerja dalam tiga langkah</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { step: "1", title: "Cari kitab atau ibarat", desc: "Ketik judul, pengarang, atau potongan teks Arab tanpa harakat untuk menemukan jilid dan halaman." },
              { step: "2", title: "Baca & tandai Stabilo", desc: "Gunakan kertas baca bebas silau, lompat pasal via Daftar Isi, dan sorot teks dengan 5 warna." },
              { step: "3", title: "Unduh PDF atau pakai AI", desc: "Unduh PDF langsung secara gratis, dan aktifkan Pro AI hanya bila membutuhkan Tanya AI atau terjemah otomatis." },
            ].map((item) => (
              <div key={item.step} className="bg-bg rounded-lg p-4 border border-border flex flex-col gap-1.5">
                <span className="w-7 h-7 rounded-pill bg-accent text-on-accent text-xs font-bold inline-flex items-center justify-center tabular-nums">
                  {item.step}
                </span>
                <h3 className="text-base font-bold text-text m-0">{item.title}</h3>
                <p className="text-sm text-muted m-0">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Features tied to fixes */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Keunggulan utama">
          {[
            { icon: Search, title: "Cari Ibarat Rust + Tantivy", desc: "Menormalisasi harakat dan huruf sambung seperti و secara instan tanpa syarat minimal empat huruf." },
            { icon: BookOpen, title: "Kertas Baca Nyaman", desc: "Tiga pilihan huruf Arab (Naskh, Amiri, Scheherazade) serta dukungan penuh lanskap tablet dan desktop." },
            { icon: Highlighter, title: "Stabilo & Daftar Isi", desc: "Lima warna Stabilo tersimpan di server, salin rujukan otomatis, dan navigasi pasal kitab." },
            { icon: Download, title: "Pembaca & Unduhan PDF", desc: "Canvas PDF.js lengkap dengan mode malam dan unduhan .pdf gratis tanpa kuota batas kitab." },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-2">
                <Icon className="w-5 h-5 text-accent" aria-hidden="true" />
                <h2 className="text-base font-bold text-text m-0">{item.title}</h2>
                <p className="text-sm text-muted m-0">{item.desc}</p>
              </div>
            );
          })}
        </section>

        {/* 5. Pricing */}
        <section className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-text m-0">Harga jujur: kitab gratis, bayar hanya untuk AI</h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success bg-success-surface px-3 py-1 rounded-pill">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Batal satu klik, tanpa biaya tersembunyi</span>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-muted">
                  <th className="py-3 pr-4">Fasilitas</th>
                  <th className="py-3 px-4">Pembaca (Rp0 selamanya)</th>
                  <th className="py-3 pl-4">Pro AI (Rp29.000/bln atau Rp249.000/thn)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-border">
                  <td className="py-3 pr-4 font-semibold">Seluruh koleksi kitab &amp; cari ibarat</td>
                  <td className="py-3 px-4 font-semibold text-success">100% Terbuka Gratis</td>
                  <td className="py-3 pl-4 font-semibold text-success">100% Terbuka Gratis</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="py-3 pr-4 font-semibold">Pembaca PDF, Stabilo 5 warna &amp; unduh PDF</td>
                  <td className="py-3 px-4 font-semibold text-success">Tanpa batas · bebas iklan</td>
                  <td className="py-3 pl-4 font-semibold text-success">Tanpa batas · bebas iklan</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="py-3 pr-4 font-semibold">Tanya AI berujukan kitab</td>
                  <td className="py-3 px-4 text-muted">Tidak aktif</td>
                  <td className="py-3 pl-4 font-semibold text-accent tabular-nums">20 pertanyaan / hari</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold">Terjemah AI, Beri Harakat AI &amp; Petakan Pasal AI</td>
                  <td className="py-3 px-4 text-muted">Tidak aktif</td>
                  <td className="py-3 pl-4 font-semibold text-accent">Aktif penuh (200 lembar)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 6. FAQ */}
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold text-text m-0">Pertanyaan umum</h2>
          {FAQS.map((faq, idx) => {
            const open = openIdx === idx;
            return (
              <div key={faq.q} className="bg-surface border border-border rounded-xl overflow-hidden">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenIdx(open ? null : idx)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left font-semibold text-sm text-text"
                >
                  <span>{faq.q}</span>
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                {open && <p className="px-5 pb-4 m-0 text-sm text-muted">{faq.a}</p>}
              </div>
            );
          })}
        </section>

        {/* 7. Final CTA */}
        <section className="bg-surface border border-border rounded-xl p-6 sm:p-8 shadow-card flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-bold text-text m-0">Mulai mengkaji kitab dengan tenang hari ini</h2>
            <p className="text-sm text-muted m-0">
              Gratis selamanya untuk membaca, mencari ibarat, dan mengunduh PDF tanpa gangguan iklan.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/"
              className="h-11 px-6 rounded-pill bg-accent text-on-accent text-sm font-bold inline-flex items-center gap-2 no-underline hover:bg-accent-hover transition-colors"
            >
              <span>Buka Perpustakaan</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              to="/pro"
              className="h-11 px-5 rounded-pill border border-border-input text-text text-sm font-semibold inline-flex items-center gap-1.5 no-underline hover:bg-surface-subtle transition-colors"
            >
              <Check className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>Cek Paket Pro AI</span>
            </Link>
            <span className="sr-only">
              <Sparkles aria-hidden="true" />
            </span>
          </div>
        </section>

        <footer className="pt-4 border-t border-border text-xs text-muted flex flex-wrap items-center justify-between gap-3">
          <span>Perpus Islam — Hak Cipta © 2026 Ujang Mustamar · Lisensi MIT</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/privasi" className="text-text font-semibold no-underline hover:text-accent">
              Kebijakan Privasi
            </Link>
            <Link to="/ketentuan" className="text-text font-semibold no-underline hover:text-accent">
              Ketentuan Penggunaan
            </Link>
            <Link to="/bantuan" className="text-text font-semibold no-underline hover:text-accent">
              Bantuan
            </Link>
          </div>
        </footer>
      </div>
    </AppShell>
  );
}
