import { useState } from "react";
import {
  Activity,
  Bookmark,
  ChevronRight,
  Crown,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  LogOut,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ErrorBanner } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api, setStoredToken } from "../lib/api";

export function ProfilePage() {
  const { user, locale, gateBanner, setGateBanner, updateUserLocal, refreshUser, logout, logoutAll, deleteAccount } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialRegister = searchParams.get("daftar") === "1";

  const [tab, setTab] = useState<"login" | "register">(initialRegister ? "register" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [promoterCode, setPromoterCode] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [editNameOpen, setEditNameOpen] = useState(false);
  const [newName, setNewName] = useState(user?.name || "");
  const [editPwOpen, setEditPwOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const switchTab = (next: "login" | "register") => {
    setTab(next);
    setErr(null);
    setInfoMsg(null);
    const sp = new URLSearchParams(searchParams);
    if (next === "register") sp.set("daftar", "1");
    else sp.delete("daftar");
    setSearchParams(sp);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSubmitting(true);
    try {
      const res = await api.login({ email, password });
      setStoredToken(res.token);
      updateUserLocal(res.user);
      setGateBanner(null);
      await refreshUser();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal masuk.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (password !== confirmPassword) {
      setErr("Konfirmasi kata sandi tidak cocok.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.register({
        name,
        email,
        password,
        promoter_code: promoterCode.trim() || undefined,
      });
      setStoredToken(res.token);
      updateUserLocal(res.user);
      setGateBanner(null);
      await refreshUser();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal mendaftar.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async () => {
    if (!email.trim()) {
      setErr("Isi kolom email terlebih dahulu untuk reset kata sandi.");
      return;
    }
    const res = await api.forgotPassword(email);
    setInfoMsg(res.message);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2) return;
    const res = await api.patchMe({ name: newName.trim() });
    updateUserLocal(res.user);
    setEditNameOpen(false);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    setPwMsg(null);
    if (newPassword.length < 6) {
      setPwErr("Kata sandi baru minimal 6 karakter.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwErr("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }
    setPwSaving(true);
    try {
      await api.patchMe({ new_password: newPassword });
      setNewPassword("");
      setConfirmNewPassword("");
      setPwMsg("Kata sandi berhasil diperbarui.");
      setEditPwOpen(false);
    } catch (e) {
      setPwErr(e instanceof Error ? e.message : "Gagal memperbarui kata sandi.");
    } finally {
      setPwSaving(false);
    }
  };

  if (user) {
    const initials = user.name
      .split(" ")
      .map((s) => s[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

    return (
      <AppShell>
        <div className="max-w-xl mx-auto flex flex-col gap-5">
          <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-pill bg-accent text-on-accent font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-bold text-text m-0 truncate">{user.name}</h1>
                <p className="text-xs text-muted m-0 truncate">{user.email}</p>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-pill text-xs font-bold ${
                user.role === "super_admin"
                  ? "bg-accent text-on-accent"
                  : user.tier === "pro"
                    ? "bg-gold-surface text-gold"
                    : "bg-surface-subtle text-text"
              }`}
            >
              {user.role === "super_admin"
                ? "Super Admin"
                : user.tier === "pro"
                  ? "Pro Aktif"
                  : "Akun Gratis"}
            </span>
          </section>

          {user.role === "super_admin" && (
            <Link
              to="/admin"
              className="bg-surface border-2 border-accent rounded-xl p-4 flex items-center justify-between gap-3 text-text no-underline shadow-card hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-sm font-bold">Dashboard Super Admin</div>
                  <div className="text-xs text-muted">
                    Kelola pengguna, katalog kitab, lembaran teks, transaksi Pro AI, &amp; kunci API
                  </div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
            </Link>
          )}

          {user.tier !== "pro" && user.role !== "super_admin" && (
            <Link
              to="/pro"
              className="bg-gold-surface border border-border rounded-xl p-4 flex items-center justify-between gap-3 text-gold no-underline hover:opacity-95"
            >
              <div className="flex items-center gap-3">
                <Crown className="w-5 h-5 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-sm font-bold">Aktifkan Paket Pro AI</div>
                  <div className="text-xs">Rp29.000/bln atau Rp249.000/thn · Khusus fitur AI (seluruh kitab sudah gratis)</div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 shrink-0" aria-hidden="true" />
            </Link>
          )}

          <div className="bg-surface border border-border rounded-xl divide-y divide-border overflow-hidden shadow-card">
            <button
              type="button"
              onClick={() => {
                setNewName(user.name);
                setEditNameOpen((v) => !v);
              }}
              className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-semibold text-text hover:bg-surface-subtle"
            >
              <span>Ubah nama tampilan</span>
              <ChevronRight className="w-4 h-4 text-muted" aria-hidden="true" />
            </button>

            {editNameOpen && (
              <form onSubmit={handleSaveName} className="px-5 py-3 bg-bg flex items-center gap-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                />
                <button type="submit" className="h-9 px-4 rounded-pill bg-accent text-on-accent text-xs font-semibold">
                  Simpan
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => {
                setPwErr(null);
                setPwMsg(null);
                setEditPwOpen((v) => !v);
              }}
              className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-semibold text-text hover:bg-surface-subtle"
            >
              <span>Ubah kata sandi</span>
              <ChevronRight className="w-4 h-4 text-muted" aria-hidden="true" />
            </button>

            {pwMsg && (
              <div role="status" className="px-5 py-2.5 bg-success-surface text-xs font-semibold text-success">
                {pwMsg}
              </div>
            )}

            {editPwOpen && (
              <form onSubmit={handleSavePassword} className="px-5 py-3.5 bg-bg flex flex-col gap-2.5">
                {pwErr && <ErrorBanner message={pwErr} />}
                <div>
                  <label htmlFor="profile-new-pw" className="text-xs font-semibold text-text block mb-1">
                    Kata sandi baru
                  </label>
                  <input
                    id="profile-new-pw"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full h-9 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                  />
                </div>
                <div>
                  <label htmlFor="profile-confirm-pw" className="text-xs font-semibold text-text block mb-1">
                    Konfirmasi kata sandi baru
                  </label>
                  <input
                    id="profile-confirm-pw"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="w-full h-9 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                  />
                </div>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="self-start h-9 px-4 rounded-pill bg-accent text-on-accent text-xs font-semibold disabled:opacity-60"
                >
                  {pwSaving ? "Menyimpan..." : "Simpan kata sandi"}
                </button>
              </form>
            )}

            <Link
              to="/profil/bahasa"
              className="px-5 py-3.5 flex items-center justify-between text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
            >
              <span className="inline-flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>Bahasa antarmuka ({locale.toUpperCase()})</span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted" aria-hidden="true" />
            </Link>

            <Link
              to="/profil/tampilan"
              className="px-5 py-3.5 flex items-center justify-between text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
            >
              <span className="inline-flex items-center gap-2.5">
                <Sliders className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>Tampilan baca</span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted" aria-hidden="true" />
            </Link>

            <Link
              to="/profil/aktivitas"
              className="px-5 py-3.5 flex items-center justify-between text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
            >
              <span className="inline-flex items-center gap-2.5">
                <Activity className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>Aktivitas baca</span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted" aria-hidden="true" />
            </Link>

            <Link
              to="/koleksi"
              className="px-5 py-3.5 flex items-center justify-between text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
            >
              <span className="inline-flex items-center gap-2.5">
                <Bookmark className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>Koleksi saya</span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted" aria-hidden="true" />
            </Link>

            <Link
              to="/bantuan"
              className="px-5 py-3.5 flex items-center justify-between text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
            >
              <span className="inline-flex items-center gap-2.5">
                <HelpCircle className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>Bantuan</span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={logout}
              className="h-11 rounded-pill border border-border-input text-text text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-surface-subtle"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Keluar</span>
            </button>

            <button
              type="button"
              onClick={logoutAll}
              className="h-10 rounded-pill border border-border text-muted text-xs font-semibold hover:bg-surface-subtle"
            >
              Keluar dari semua perangkat
            </button>

            {!confirmDeleteOpen ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="h-10 rounded-pill border border-danger text-danger text-xs font-semibold hover:bg-danger-surface"
              >
                Hapus akun permanen
              </button>
            ) : (
              <div className="bg-danger-surface border border-danger rounded-xl p-4 flex flex-col gap-2.5">
                <p className="text-xs font-semibold text-danger m-0">
                  Seluruh koleksi, stabilo, riwayat baca, dan obrolan AI Anda akan dihapus permanen. Lanjutkan?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="flex-1 h-9 rounded-pill bg-surface border border-border text-xs font-semibold text-text"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={deleteAccount}
                    className="flex-1 h-9 rounded-pill bg-danger text-on-accent text-xs font-semibold"
                  >
                    Ya, hapus akun
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-md mx-auto flex flex-col gap-5">
        <section className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col gap-4">
          <h1 className="font-display text-2xl font-bold text-text m-0">
            {tab === "login" ? "Masuk ke akun pembaca" : "Buat akun gratis"}
          </h1>
          <p className="text-sm text-muted m-0">
            Simpan koleksi, sorotan Stabilo, dan pakai pencarian Ibarat serta Tanya AI.
          </p>

          <div role="tablist" className="bg-surface-subtle p-1 rounded-pill grid grid-cols-2 gap-1 border border-border">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "login"}
              onClick={() => switchTab("login")}
              className={`h-9 rounded-pill text-sm font-semibold ${
                tab === "login" ? "bg-surface text-text shadow-card" : "text-muted"
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "register"}
              onClick={() => switchTab("register")}
              className={`h-9 rounded-pill text-sm font-semibold ${
                tab === "register" ? "bg-surface text-text shadow-card" : "text-muted"
              }`}
            >
              Buat akun
            </button>
          </div>

          {gateBanner && (
            <div role="status" className="bg-success-surface border border-success rounded-lg p-3 text-xs font-semibold text-success">
              {gateBanner}
            </div>
          )}

          {err && <ErrorBanner message={err} />}
          {infoMsg && (
            <div role="status" className="bg-success-surface rounded-lg p-3 text-xs font-semibold text-success">
              {infoMsg}
            </div>
          )}

          <a
            href="/api/v1/auth/google"
            className="h-10 rounded-pill border border-border-input bg-surface text-text text-sm font-semibold inline-flex items-center justify-center no-underline hover:bg-surface-subtle"
          >
            Masuk dengan Google
          </a>

          {tab === "login" ? (
            <form onSubmit={handleLogin} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Kata sandi</span>
                <div className="relative">
                  <input
                    type={showPw ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full h-10 pl-3 pr-10 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                  />
                  <button
                    type="button"
                    aria-label="Tampilkan kata sandi"
                    aria-pressed={showPw}
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-muted"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <button
                type="button"
                onClick={handleForgot}
                className="self-end text-xs font-semibold text-accent hover:underline"
              >
                Lupa kata sandi?
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="h-11 rounded-pill bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover disabled:opacity-50"
              >
                {submitting ? "Memproses…" : "Masuk"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Nama lengkap</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Anda"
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
                  placeholder="nama@email.com"
                  className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Kata sandi</span>
                <input
                  type={showPw ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Ulangi kata sandi</span>
                <input
                  type={showPw ? "text" : "password"}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Masukkan ulang kata sandi"
                  className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                <span>Kode promotor (boleh kosong)</span>
                <input
                  type="text"
                  value={promoterCode}
                  onChange={(e) => setPromoterCode(e.target.value)}
                  placeholder="Opsional"
                  className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-normal"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="h-11 rounded-pill bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover disabled:opacity-50"
              >
                {submitting ? "Mendaftar…" : "Daftar sekarang"}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-border flex flex-col gap-2">
            <Link to="/profil/bahasa" className="text-xs font-semibold text-text no-underline hover:text-accent">
              Pengaturan Bahasa / Language
            </Link>
            <Link to="/landing" className="text-xs font-semibold text-text no-underline hover:text-accent">
              Informasi aplikasi dan paket
            </Link>
            <div className="flex items-center gap-4">
              <Link to="/privasi" className="text-xs font-semibold text-text no-underline hover:text-accent">
                Privasi
              </Link>
              <Link to="/ketentuan" className="text-xs font-semibold text-text no-underline hover:text-accent">
                Ketentuan
              </Link>
            </div>
          </div>
          <p className="text-xs text-muted m-0 text-center">Perpus Islam · © 2026 Ujang Mustamar (MIT)</p>
        </section>
      </div>
    </AppShell>
  );
}
