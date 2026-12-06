import { Check } from "lucide-react";
import { AppShell } from "../components/AppShell";
import { useApp } from "../context/AppContext";
import { UiLocale } from "../lib/i18n";

const OPTIONS: { code: UiLocale; badge: string; label: string }[] = [
  { code: "id", badge: "ID", label: "Bahasa Indonesia" },
  { code: "ar", badge: "AR", label: "العربية" },
  { code: "en", badge: "EN", label: "English" },
];

export function LanguagePage() {
  const { locale, setLocale } = useApp();

  return (
    <AppShell showBack backTo="/profil">
      <div className="max-w-lg mx-auto flex flex-col gap-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-text m-0">Bahasa antarmuka</h1>
          <p className="text-sm text-muted m-0">
            Mengubah bahasa tombol dan menu aplikasi. Isi teks kitab tetap dalam bahasa Arab aslinya.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          {OPTIONS.map((opt) => {
            const active = locale === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLocale(opt.code)}
                aria-pressed={active}
                className={`bg-surface border rounded-xl p-4 shadow-card flex items-center justify-between gap-3 text-left transition-colors ${
                  active ? "border-accent" : "border-border hover:bg-surface-subtle"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-md bg-surface-subtle text-accent text-xs font-bold inline-flex items-center justify-center">
                    {opt.badge}
                  </span>
                  <span className="text-base font-bold text-text">{opt.label}</span>
                </div>
                {active && <Check className="w-5 h-5 text-accent" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
