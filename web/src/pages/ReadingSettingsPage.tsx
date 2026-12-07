import { useState } from "react";
import { AppShell } from "../components/AppShell";
import { useApp } from "../context/AppContext";
import { api } from "../lib/api";

export function ReadingSettingsPage() {
  const { preferences, updatePreferences } = useApp();
  const [notice, setNotice] = useState<string | null>(null);

  const fontClass =
    preferences.arabic_font_family === "amiri"
      ? "font-arabic-amiri"
      : preferences.arabic_font_family === "scheherazade"
      ? "font-arabic-scheherazade"
      : preferences.arabic_font_family === "naskh"
      ? "font-arabic-naskh"
      : "font-arabic-uthmanic";

  const fontSizeRem = (1.375 * (preferences.arabic_font_scale_pct / 100)).toFixed(3);

  const clearHistory = async () => {
    await api.clearHistory();
    setNotice("Riwayat Lanjutkan Membaca berhasil dihapus.");
  };

  return (
    <AppShell showBack backTo="/profil">
      <div className="max-w-xl mx-auto flex flex-col gap-5">
        <h1 className="font-display text-2xl font-bold text-text m-0">Tampilan baca</h1>

        {notice && (
          <div role="status" className="bg-success-surface border border-success rounded-lg p-3 text-xs font-semibold text-success">
            {notice}
          </div>
        )}

        <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-text m-0">Mode malam pembaca makna</h2>
            <p className="text-xs text-muted m-0">Halaman edisi makna dibuka dalam latar gelap</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.pdf_night_mode}
            onClick={() => updatePreferences({ pdf_night_mode: !preferences.pdf_night_mode })}
            className={`h-9 px-4 rounded-pill text-xs font-bold ${
              preferences.pdf_night_mode ? "bg-accent text-on-accent" : "bg-surface-subtle text-text"
            }`}
          >
            {preferences.pdf_night_mode ? "Aktif" : "Mati"}
          </button>
        </section>

        <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-text m-0">Kolom katalog bawaan</h2>
            <p className="text-xs text-muted m-0">Kerapatan kartu di halaman katalog</p>
          </div>
          <div className="inline-flex bg-surface-subtle p-1 rounded-pill border border-border">
            {([2, 3] as const).map((col) => (
              <button
                key={col}
                type="button"
                aria-pressed={preferences.catalog_columns === col}
                onClick={() => updatePreferences({ catalog_columns: col })}
                className={`h-8 px-3.5 rounded-pill text-xs font-bold ${
                  preferences.catalog_columns === col ? "bg-surface text-accent shadow-card" : "text-muted"
                }`}
              >
                {col} kolom
              </button>
            ))}
          </div>
        </section>

        <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-4">
          <h2 className="text-sm font-bold text-text m-0">Tampilan teks kitab Arab</h2>

          <div className="bg-paper-reader border border-border rounded-xl p-5 text-right">
            <p
              lang="ar"
              dir="rtl"
              style={{ fontSize: `${fontSizeRem}rem`, lineHeight: 2.1 }}
              className={`${fontClass} text-text m-0`}
            >
              {preferences.prefer_harakat
                ? "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ — الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ"
                : "بسم الله الرحمن الرحيم — الحمد لله رب العالمين"}
            </p>
          </div>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted">
            <span className="tabular-nums">Ukuran huruf ({preferences.arabic_font_scale_pct}%)</span>
            <input
              type="range"
              min={80}
              max={150}
              value={preferences.arabic_font_scale_pct}
              onChange={(e) => updatePreferences({ arabic_font_scale_pct: Number(e.target.value) })}
              className="w-full accent-accent"
            />
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-muted">Harakat bawaan</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={preferences.prefer_harakat}
                onClick={() => updatePreferences({ prefer_harakat: true })}
                className={`h-10 rounded-md border text-xs font-semibold ${
                  preferences.prefer_harakat ? "bg-accent text-on-accent border-accent" : "bg-surface text-text border-border"
                }`}
              >
                Dengan harakat
              </button>
              <button
                type="button"
                aria-pressed={!preferences.prefer_harakat}
                onClick={() => updatePreferences({ prefer_harakat: false })}
                className={`h-10 rounded-md border text-xs font-semibold ${
                  !preferences.prefer_harakat ? "bg-accent text-on-accent border-accent" : "bg-surface text-text border-border"
                }`}
              >
                Tanpa harakat
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-muted">Jenis huruf Arab</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {([
                { id: "uthmanic", label: "Uthmanic HAFS" },
                { id: "naskh", label: "naskh" },
                { id: "amiri", label: "amiri" },
                { id: "scheherazade", label: "scheherazade" },
              ] as const).map((font) => (
                <button
                  key={font.id}
                  type="button"
                  aria-pressed={preferences.arabic_font_family === font.id}
                  onClick={() => updatePreferences({ arabic_font_family: font.id })}
                  className={`h-10 rounded-md border text-xs font-semibold ${
                    font.id === "uthmanic" ? "" : "capitalize"
                  } ${
                    preferences.arabic_font_family === font.id
                      ? "bg-accent text-on-accent border-accent"
                      : "bg-surface text-text border-border"
                  }`}
                >
                  {font.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => updatePreferences({ reset: true })}
            className="h-10 rounded-pill border border-border-input text-xs font-semibold text-text hover:bg-surface-subtle"
          >
            Kembalikan ke bawaan
          </button>
        </section>

        <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-text m-0">Hapus riwayat baca</h2>
            <p className="text-xs text-muted m-0">Menghapus kartu Lanjutkan Membaca di beranda</p>
          </div>
          <button
            type="button"
            onClick={clearHistory}
            className="h-9 px-4 rounded-pill border border-danger text-danger text-xs font-semibold hover:bg-danger-surface"
          >
            Hapus
          </button>
        </section>
      </div>
    </AppShell>
  );
}
