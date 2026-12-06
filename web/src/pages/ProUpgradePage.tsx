import { useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ErrorBanner } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api } from "../lib/api";

export function ProUpgradePage() {
  const { user, setGateBanner, updateUserLocal } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [country, setCountry] = useState("+62");
  const [phone, setPhone] = useState("");
  const [plan, setPlan] = useState<"monthly" | "annual">("monthly");
  const [method, setMethod] = useState<"qris" | "va">("qris");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const priceText = plan === "annual" ? "Rp249.000" : "Rp29.000";
  const cycleText = plan === "annual" ? "Per tahun (hemat 2 bulan)" : "Per bulan · batal kapan saja";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setGateBanner("Masuk atau buat akun terlebih dahulu untuk mengaktifkan Paket Pro AI.");
      navigate("/profil");
      return;
    }
    setErr(null);
    setLoading(true);
    try {
      const res = await api.checkoutPro({
        customer_name: name,
        customer_email: email,
        phone_country: country,
        phone,
        payment_method: method,
        plan,
        idempotency_key: crypto.randomUUID(),
      });
      updateUserLocal(res.user);
      setDoneMsg(res.note);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memproses transaksi.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell showBack backTo="/profil">
      <div className="max-w-xl mx-auto flex flex-col gap-6">
        <section className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-gold m-0">Paket Pro AI (Opsional)</p>
              <h1 className="font-display text-3xl font-bold text-text m-0 tabular-nums">{priceText}</h1>
              <p className="text-xs text-muted m-0">{cycleText}</p>
            </div>
            <span className="w-12 h-12 rounded-xl bg-gold-surface text-gold inline-flex items-center justify-center">
              <Sparkles className="w-6 h-6" aria-hidden="true" />
            </span>
          </div>

          <p className="text-xs text-muted m-0 leading-relaxed">
            Seluruh kitab, pencarian ibarat, daftar isi, Stabilo lima warna, dan unduhan PDF sudah <strong>100% gratis tanpa iklan</strong>. Paket Pro AI hanya untuk menutup biaya pemrosesan kecerdasan buatan:
          </p>

          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            {["Tanya AI 20x / hari", "Terjemah halaman AI", "Beri Harakat AI", "Pemetaan Pasal AI"].map((b) => (
              <span key={b} className="px-3 py-1 rounded-pill bg-success-surface text-success inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{b}</span>
              </span>
            ))}
          </div>

          <div role="tablist" aria-label="Pilih siklus langganan Pro AI" className="bg-surface-subtle p-1 rounded-pill grid grid-cols-2 gap-1 border border-border">
            <button
              type="button"
              role="tab"
              aria-selected={plan === "monthly"}
              onClick={() => setPlan("monthly")}
              className={`h-9 rounded-pill text-xs font-bold transition-colors ${
                plan === "monthly" ? "bg-surface text-text shadow-card" : "text-muted"
              }`}
            >
              Bulanan · Rp29.000
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={plan === "annual"}
              onClick={() => setPlan("annual")}
              className={`h-9 rounded-pill text-xs font-bold transition-colors ${
                plan === "annual" ? "bg-surface text-text shadow-card" : "text-muted"
              }`}
            >
              Tahunan · Rp249.000
            </button>
          </div>

          {err && <ErrorBanner message={err} />}
          {doneMsg && (
            <div role="status" className="bg-success-surface border border-success rounded-lg p-3 text-sm font-semibold text-success">
              {doneMsg}
            </div>
          )}

          {user?.tier === "pro" ? (
            <div className="bg-gold-surface rounded-lg p-4 text-sm font-bold text-gold">
              Paket Pro AI Anda sudah aktif. Tanya AI, Terjemah AI, Harakat AI, dan Pemetaan Pasal AI siap digunakan.
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Nama lengkap</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                />
              </label>

              <div className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Nomor HP atau WhatsApp</span>
                <div className="flex gap-2">
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    aria-label="Kode negara"
                    className="h-10 px-2.5 rounded-md border border-border-input bg-surface text-sm text-text"
                  >
                    <option value="+62">ID +62</option>
                    <option value="+60">MY +60</option>
                    <option value="+65">SG +65</option>
                    <option value="+966">SA +966</option>
                    <option value="+20">EG +20</option>
                  </select>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="flex-1 h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                {(["qris", "va"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={method === m}
                    onClick={() => setMethod(m)}
                    className={`flex-1 h-10 rounded-pill border text-xs font-bold uppercase ${
                      method === m
                        ? "bg-accent text-on-accent border-accent"
                        : "bg-surface text-text border-border"
                    }`}
                  >
                    {m === "qris" ? "QRIS" : "Virtual Account"}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 h-11 rounded-pill bg-accent text-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-accent-hover disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{loading ? "Memproses…" : `Aktifkan Pro AI · ${priceText} (Sandbox)`}</span>
              </button>
              <p className="text-xs text-muted text-center m-0">
                Mode sandbox lokal: mengaktifkan fitur Pro AI pada akun Anda tanpa tagihan nyata. Batal satu klik kapan saja.
              </p>
            </form>
          )}
        </section>
      </div>
    </AppShell>
  );
}
