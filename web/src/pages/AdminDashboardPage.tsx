import { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, KeyRound, Receipt, ShieldAlert, ShieldCheck, Trash2, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import {
  AdminBookRequest,
  AdminOrder,
  AdminSystemSettings,
  AdminUserRow,
  api,
  Book,
  BookPage,
} from "../lib/api";

type AdminTab = "ringkasan" | "pengguna" | "kitab" | "transaksi" | "pengaturan";

export function AdminDashboardPage() {
  const { user } = useApp();
  const [tab, setTab] = useState<AdminTab>("ringkasan");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<Awaited<ReturnType<typeof api.adminOverview>> | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [books, setBooks] = useState<Book[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [bookRequests, setBookRequests] = useState<AdminBookRequest[]>([]);
  const [settings, setSettings] = useState<AdminSystemSettings | null>(null);

  // Add Book Form
  const [titleLatin, setTitleLatin] = useState("");
  const [titleArabic, setTitleArabic] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [fanName, setFanName] = useState("Fiqih");
  const [mazhab, setMazhab] = useState("syafii");
  const [initialChapter, setInitialChapter] = useState("");
  const [initialArabic, setInitialArabic] = useState("");
  const [initialTranslation, setInitialTranslation] = useState("");

  // Manage Pages Drawer/Panel
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [bookPages, setBookPages] = useState<BookPage[]>([]);
  const [pageChapter, setPageChapter] = useState("");
  const [pageArabic, setPageArabic] = useState("");
  const [pageTranslation, setPageTranslation] = useState("");

  // Bulk JSON Import
  const [importJsonText, setImportJsonText] = useState("");

  // Settings form
  const [llmProvider, setLlmProvider] = useState<"gemini" | "openai">("gemini");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [openaiModel, setOpenaiModel] = useState("gpt-4o-mini");
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState("https://api.openai.com/v1");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [openaiApiKey, setOpenaiApiKey] = useState("");
  const [paymentProvider, setPaymentProvider] = useState<"sandbox" | "midtrans" | "xendit">("sandbox");
  const [announcementBanner, setAnnouncementBanner] = useState("");

  const loadAll = async (qUsers = userQuery) => {
    setLoading(true);
    setErr(null);
    try {
      const [ov, us, bk, ord, reqs, cfg] = await Promise.all([
        api.adminOverview(),
        api.adminListUsers(qUsers),
        api.adminListBooks(),
        api.adminListOrders(),
        api.adminListBookRequests(),
        api.adminGetSettings(),
      ]);
      setOverview(ov);
      setUsers(us.items);
      setBooks(bk.books);
      setOrders(ord.orders);
      setBookRequests(reqs.items);
      setSettings(cfg);
      setLlmProvider(cfg.llm_provider);
      setGeminiModel(cfg.gemini_model);
      setOpenaiModel(cfg.openai_model);
      setOpenaiBaseUrl(cfg.openai_base_url || "https://api.openai.com/v1");
      setPaymentProvider(cfg.payment_provider);
      setAnnouncementBanner(cfg.announcement_banner || "");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memuat Dashboard Super Admin.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === "super_admin") {
      loadAll("");
    } else {
      setLoading(false);
    }
  }, [user?.id, user?.role]);

  if (!user) {
    return (
      <AppShell showBack backTo="/profil">
        <div className="max-w-lg mx-auto bg-surface border border-border rounded-xl p-6 text-center shadow-card flex flex-col gap-3">
          <ShieldAlert className="w-8 h-8 text-accent mx-auto" aria-hidden="true" />
          <h1 className="font-display text-xl font-bold text-text m-0">Masuk Diperlukan</h1>
          <p className="text-sm text-muted m-0">
            Silakan masuk menggunakan akun Super Admin melalui halaman Profil untuk mengelola Perpus Islam.
          </p>
          <Link
            to="/profil"
            className="h-10 px-5 rounded-pill bg-accent text-on-accent text-sm font-semibold inline-flex items-center justify-center no-underline mx-auto"
          >
            Masuk di Profil
          </Link>
        </div>
      </AppShell>
    );
  }

  if (user.role !== "super_admin") {
    return (
      <AppShell showBack backTo="/profil">
        <div className="max-w-lg mx-auto bg-surface border border-border rounded-xl p-6 text-center shadow-card flex flex-col gap-3">
          <ShieldAlert className="w-8 h-8 text-danger mx-auto" aria-hidden="true" />
          <h1 className="font-display text-xl font-bold text-text m-0">Akses Ditolak (403)</h1>
          <p className="text-sm text-muted m-0">
            Halaman ini khusus untuk peran Super Admin. Akun Anda ({user.email}) saat ini berstatus pembaca.
          </p>
          <Link
            to="/profil"
            className="h-10 px-5 rounded-pill border border-border-input text-text text-sm font-semibold inline-flex items-center justify-center no-underline mx-auto"
          >
            Kembali ke Profil
          </Link>
        </div>
      </AppShell>
    );
  }

  const showOk = (msg: string) => {
    setErr(null);
    setNotice(msg);
  };

  const handleTogglePro = async (target: AdminUserRow) => {
    try {
      const nextTier = target.tier === "pro" ? "free" : "pro";
      await api.adminUpdateUser(target.id, { tier: nextTier });
      showOk(`Status ${target.email} diubah ke ${nextTier === "pro" ? "Pro AI" : "Gratis"}.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memperbarui paket pengguna.");
    }
  };

  const handleToggleRole = async (target: AdminUserRow) => {
    try {
      const nextRole = target.role === "super_admin" ? "user" : "super_admin";
      await api.adminUpdateUser(target.id, { role: nextRole });
      showOk(`Peran ${target.email} diubah menjadi ${nextRole}.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal mengubah peran pengguna.");
    }
  };

  const handleResetQuota = async (target: AdminUserRow) => {
    try {
      await api.adminUpdateUser(target.id, { reset_quotas: true });
      showOk(`Kuota AI harian ${target.email} berhasil direset.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal mereset kuota.");
    }
  };

  const handleRevokeSessions = async (target: AdminUserRow) => {
    try {
      const res = await api.adminRevokeSessions(target.id);
      showOk(`${res.revoked_sessions} sesi aktif milik ${target.email} dicabut.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal mencabut sesi.");
    }
  };

  const handleDeleteUser = async (target: AdminUserRow) => {
    try {
      await api.adminDeleteUser(target.id);
      showOk(`Akun ${target.email} berhasil dihapus.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menghapus pengguna.");
    }
  };

  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.adminCreateBook({
        title_latin: titleLatin,
        title_arabic: titleArabic,
        author_name: authorName,
        fan_name: fanName,
        mazhab,
        initial_pages: initialArabic.trim()
          ? [
              {
                sheet_number: 1,
                chapter_title: initialChapter.trim() || "Pasal Pembuka",
                content_arabic_raw: initialArabic.trim(),
                translation_id_cached: initialTranslation.trim() || undefined,
              },
            ]
          : [],
      });
      setTitleLatin("");
      setTitleArabic("");
      setAuthorName("");
      setInitialChapter("");
      setInitialArabic("");
      setInitialTranslation("");
      showOk(`Kitab "${res.book.title_latin}" ditambahkan dan langsung terindeks.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menambah kitab.");
    }
  };

  const openBookPages = async (book: Book) => {
    try {
      const res = await api.adminListBookPages(book.id);
      setSelectedBook(res.book);
      setBookPages(res.pages);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memuat lembaran kitab.");
    }
  };

  const handleAddBookPage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBook) return;
    try {
      await api.adminCreateBookPage(selectedBook.id, {
        chapter_title: pageChapter.trim() || `Pasal ${bookPages.length + 1}`,
        content_arabic_raw: pageArabic,
        translation_id_cached: pageTranslation.trim() || undefined,
      });
      setPageChapter("");
      setPageArabic("");
      setPageTranslation("");
      await openBookPages(selectedBook);
      await loadAll();
      showOk("Lembar teks Arab baru ditambahkan dan terindeks Tantivy.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menambah lembar kitab.");
    }
  };

  const handleDeleteBookPage = async (pageId: string) => {
    if (!selectedBook) return;
    try {
      await api.adminDeleteBookPage(selectedBook.id, pageId);
      await openBookPages(selectedBook);
      await loadAll();
      showOk("Lembar kitab dihapus.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menghapus lembar.");
    }
  };

  const handleDeleteBook = async (book: Book) => {
    try {
      await api.adminDeleteBook(book.id);
      if (selectedBook?.id === book.id) {
        setSelectedBook(null);
        setBookPages([]);
      }
      showOk(`Kitab "${book.title_latin}" dihapus dari katalog.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menghapus kitab.");
    }
  };

  const handleImportJson = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(importJsonText);
      const list = Array.isArray(parsed) ? parsed : parsed.books;
      if (!Array.isArray(list)) {
        setErr("Format JSON harus berupa array kitab atau objek { \"books\": [...] }.");
        return;
      }
      const res = await api.adminImportBooksJson(list);
      setImportJsonText("");
      showOk(`${res.imported_count} kitab berhasil diimpor (${res.slugs.join(", ")}).`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "JSON tidak valid atau gagal mengimpor.");
    }
  };

  const handleMarkOrderPaid = async (orderId: string) => {
    try {
      await api.adminMarkOrderPaid(orderId);
      showOk("Pembayaran ditandai lunas dan akun Pro AI pengguna aktif.");
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memproses status pembayaran.");
    }
  };

  const handleBookRequestStatus = async (
    id: string,
    status: "pending" | "approved" | "completed" | "rejected"
  ) => {
    try {
      await api.adminUpdateBookRequest(id, status);
      showOk("Status usulan kitab diperbarui.");
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memperbarui usulan kitab.");
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: Record<string, string> = {
        llm_provider: llmProvider,
        gemini_model: geminiModel,
        openai_model: openaiModel,
        openai_base_url: openaiBaseUrl.trim(),
        payment_provider: paymentProvider,
        announcement_banner: announcementBanner,
      };
      if (geminiApiKey.trim()) payload.gemini_api_key = geminiApiKey.trim();
      if (openaiApiKey.trim()) payload.openai_api_key = openaiApiKey.trim();

      const updated = await api.adminUpdateSettings(payload);
      setSettings(updated);
      setGeminiApiKey("");
      setOpenaiApiKey("");
      showOk("Pengaturan runtime sistem tersimpan.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menyimpan pengaturan sistem.");
    }
  };

  const tabs: { id: AdminTab; label: string; icon: typeof ShieldCheck }[] = [
    { id: "ringkasan", label: "Ringkasan", icon: ShieldCheck },
    { id: "pengguna", label: "Pengguna", icon: Users },
    { id: "kitab", label: "Kitab & Korpus", icon: BookOpen },
    { id: "transaksi", label: "Transaksi & Usulan", icon: Receipt },
    { id: "pengaturan", label: "Pengaturan Sistem", icon: KeyRound },
  ];

  return (
    <AppShell showBack backTo="/profil">
      <div className="flex flex-col gap-5">
        <header className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-accent uppercase tracking-wide">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Super Admin Panel</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-text m-0 mt-1">
              Kendali Pusat Perpus Islam
            </h1>
            <p className="text-xs text-muted m-0 mt-0.5">
              Masuk sebagai {user.name} ({user.email})
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadAll()}
            className="h-9 px-4 rounded-pill border border-border-input bg-surface text-xs font-semibold text-text hover:bg-surface-subtle"
          >
            Muat ulang data
          </button>
        </header>

        <div
          role="tablist"
          aria-label="Menu Super Admin"
          className="flex flex-wrap gap-2 bg-surface-subtle p-1.5 rounded-xl border border-border"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`h-9 px-4 rounded-pill text-xs font-semibold inline-flex items-center gap-1.5 ${
                  active ? "bg-accent text-on-accent" : "text-text hover:bg-surface"
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {err && <ErrorBanner message={err} />}
        {notice && (
          <div
            role="status"
            className="bg-success-surface border border-success rounded-xl px-4 py-3 text-xs font-semibold text-success flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {loading && <SkeletonGrid count={4} />}

        {!loading && tab === "ringkasan" && overview && (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {[
                { label: "Total Pengguna", val: overview.totals.users_total },
                { label: "Pengguna Pro AI", val: overview.totals.users_pro },
                { label: "Total Kitab", val: overview.totals.books_total },
                { label: "Total Lembaran", val: overview.totals.pages_total },
                { label: "Percakapan Tanya AI", val: overview.totals.ai_conversations_total },
                { label: "Usulan Kitab", val: overview.totals.book_requests_total },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-surface border border-border rounded-xl p-4 shadow-card"
                >
                  <div className="text-xs text-muted">{stat.label}</div>
                  <div className="text-2xl font-bold text-text tabular-nums mt-1">{stat.val}</div>
                </div>
              ))}
            </div>

            <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-3">
              <h2 className="text-base font-bold text-text m-0">Status Infrastruktur</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-lg bg-surface-subtle flex justify-between">
                  <span className="text-muted">Basis Data</span>
                  <strong className="text-text">{overview.system.database}</strong>
                </div>
                <div className="p-3 rounded-lg bg-surface-subtle flex justify-between">
                  <span className="text-muted">AI ({overview.system.llm_provider})</span>
                  <strong className="text-text">
                    {overview.system.llm_configured ? "Aktif" : "Belum diset"}
                  </strong>
                </div>
                <div className="p-3 rounded-lg bg-surface-subtle flex justify-between">
                  <span className="text-muted">Google OAuth</span>
                  <strong className="text-text">
                    {overview.system.google_oauth_configured ? "Aktif" : "Belum diset"}
                  </strong>
                </div>
                <div className="p-3 rounded-lg bg-surface-subtle flex justify-between">
                  <span className="text-muted">Pembayaran</span>
                  <strong className="text-text">{overview.system.payment_provider}</strong>
                </div>
                <div className="p-3 rounded-lg bg-surface-subtle flex justify-between">
                  <span className="text-muted">Email (Resend)</span>
                  <strong className="text-text">
                    {overview.system.resend_configured ? "Aktif" : "Belum diset"}
                  </strong>
                </div>
                <div className="p-3 rounded-lg bg-surface-subtle flex justify-between">
                  <span className="text-muted">PDF R2</span>
                  <strong className="text-text">
                    {overview.system.r2_configured ? "Eksternal R2" : "Generator Lokal Rust"}
                  </strong>
                </div>
              </div>
            </section>
          </div>
        )}

        {!loading && tab === "pengguna" && (
          <div className="flex flex-col gap-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadAll(userQuery);
              }}
              className="flex items-center gap-2"
            >
              <label htmlFor="admin-user-search" className="sr-only">
                Cari pengguna
              </label>
              <input
                id="admin-user-search"
                type="search"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Cari nama, email, atau peran pengguna..."
                className="flex-1 h-10 px-4 rounded-pill border border-border-input bg-surface text-sm text-text"
              />
              <button
                type="submit"
                className="h-10 px-5 rounded-pill bg-accent text-on-accent text-xs font-semibold"
              >
                Cari
              </button>
            </form>

            <div className="flex flex-col gap-2.5">
              {users.map((u) => {
                const isSelf = u.id === user.id;
                return (
                  <div
                    key={u.id}
                    className="bg-surface border border-border rounded-xl p-4 shadow-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-text">{u.name}</strong>
                        <span className="px-2 py-0.5 rounded-pill text-[11px] font-bold bg-surface-subtle text-text">
                          {u.role}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-pill text-[11px] font-bold ${
                            u.tier === "pro"
                              ? "bg-gold-surface text-gold"
                              : "bg-surface-subtle text-muted"
                          }`}
                        >
                          {u.tier === "pro" ? "Pro AI" : "Gratis"}
                        </span>
                      </div>
                      <div className="text-xs text-muted mt-0.5 truncate">{u.email}</div>
                      <div className="text-[11px] text-muted mt-1 tabular-nums">
                        Tanya AI: {u.ai_daily_used}/{u.ai_daily_limit} · Terjemah:{" "}
                        {u.translate_quota_used}/{u.translate_quota_limit} · Sesi aktif:{" "}
                        {u.active_sessions}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {u.role !== "super_admin" && (
                        <button
                          type="button"
                          onClick={() => handleTogglePro(u)}
                          className="h-8 px-3 rounded-pill bg-accent text-on-accent text-xs font-semibold"
                        >
                          {u.tier === "pro" ? "Turunkan Gratis" : "Aktifkan Pro AI"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => handleToggleRole(u)}
                        className="h-8 px-3 rounded-pill border border-border-input bg-surface text-xs font-semibold text-text disabled:opacity-40"
                      >
                        {u.role === "super_admin" ? "Jadikan User" : "Jadikan Admin"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetQuota(u)}
                        className="h-8 px-3 rounded-pill border border-border-input bg-surface text-xs font-semibold text-text"
                      >
                        Reset Kuota
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevokeSessions(u)}
                        className="h-8 px-3 rounded-pill border border-border-input bg-surface text-xs font-semibold text-text"
                      >
                        Cabut Sesi
                      </button>
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => handleDeleteUser(u)}
                        aria-label={`Hapus akun ${u.email}`}
                        className="h-8 px-3 rounded-pill border border-danger text-xs font-semibold text-danger disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!loading && tab === "kitab" && (
          <div className="flex flex-col gap-5">
            <form
              onSubmit={handleCreateBook}
              className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-3"
            >
              <h2 className="text-base font-bold text-text m-0">Tambah Kitab Baru</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="book-latin" className="text-xs font-semibold text-text block mb-1">
                    Judul Latin
                  </label>
                  <input
                    id="book-latin"
                    required
                    value={titleLatin}
                    onChange={(e) => setTitleLatin(e.target.value)}
                    placeholder="Contoh: Safinatun Najah"
                    className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                  />
                </div>
                <div>
                  <label htmlFor="book-arabic" className="text-xs font-semibold text-text block mb-1">
                    Judul Arab
                  </label>
                  <input
                    id="book-arabic"
                    dir="rtl"
                    required
                    value={titleArabic}
                    onChange={(e) => setTitleArabic(e.target.value)}
                    placeholder="سفينة النجاة"
                    className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text font-arabic-naskh"
                  />
                </div>
                <div>
                  <label htmlFor="book-author" className="text-xs font-semibold text-text block mb-1">
                    Pengarang
                  </label>
                  <input
                    id="book-author"
                    required
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Syekh Salim bin Sumair"
                    className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="book-fan" className="text-xs font-semibold text-text block mb-1">
                      Fan Ilmu
                    </label>
                    <input
                      id="book-fan"
                      required
                      value={fanName}
                      onChange={(e) => setFanName(e.target.value)}
                      className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                    />
                  </div>
                  <div>
                    <label htmlFor="book-mazhab" className="text-xs font-semibold text-text block mb-1">
                      Mazhab
                    </label>
                    <select
                      id="book-mazhab"
                      value={mazhab}
                      onChange={(e) => setMazhab(e.target.value)}
                      className="w-full h-10 px-2 rounded-md border border-border-input bg-surface text-sm text-text"
                    >
                      <option value="syafii">Syafi'i</option>
                      <option value="maliki">Maliki</option>
                      <option value="hanafi">Hanafi</option>
                      <option value="hanbali">Hanbali</option>
                      <option value="general">Umum</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border">
                <div>
                  <label htmlFor="book-chapter" className="text-xs font-semibold text-text block mb-1">
                    Pasal Lembar 1 (opsional)
                  </label>
                  <input
                    id="book-chapter"
                    value={initialChapter}
                    onChange={(e) => setInitialChapter(e.target.value)}
                    placeholder="فصل في أركان الإسلام"
                    className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                  />
                </div>
                <div>
                  <label htmlFor="book-tr" className="text-xs font-semibold text-text block mb-1">
                    Terjemah Ringkas (opsional)
                  </label>
                  <input
                    id="book-tr"
                    value={initialTranslation}
                    onChange={(e) => setInitialTranslation(e.target.value)}
                    placeholder="Rukun Islam ada lima perkara..."
                    className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="book-raw-ar" className="text-xs font-semibold text-text block mb-1">
                  Teks Arab Lembar 1 (opsional)
                </label>
                <textarea
                  id="book-raw-ar"
                  dir="rtl"
                  rows={2}
                  value={initialArabic}
                  onChange={(e) => setInitialArabic(e.target.value)}
                  placeholder="أركان الإسلام خمسة..."
                  className="w-full p-3 rounded-md border border-border-input bg-surface text-sm text-text font-arabic-naskh"
                />
              </div>
              <button
                type="submit"
                className="self-start h-10 px-5 rounded-pill bg-accent text-on-accent text-xs font-semibold"
              >
                Simpan Kitab &amp; Indeks
              </button>
            </form>

            {selectedBook && (
              <section className="bg-surface border-2 border-accent rounded-xl p-5 shadow-card flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-text m-0">
                    Lembaran: {selectedBook.title_latin} ({bookPages.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSelectedBook(null)}
                    className="h-8 px-3 rounded-pill border border-border-input text-xs font-semibold text-text"
                  >
                    Tutup
                  </button>
                </div>

                <form onSubmit={handleAddBookPage} className="grid grid-cols-1 gap-2">
                  <input
                    type="text"
                    value={pageChapter}
                    onChange={(e) => setPageChapter(e.target.value)}
                    placeholder="Judul pasal..."
                    aria-label="Judul pasal baru"
                    className="h-9 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                  />
                  <textarea
                    required
                    dir="rtl"
                    rows={2}
                    value={pageArabic}
                    onChange={(e) => setPageArabic(e.target.value)}
                    placeholder="Teks Arab lembar baru..."
                    aria-label="Teks Arab lembar baru"
                    className="p-3 rounded-md border border-border-input bg-surface text-sm text-text font-arabic-naskh"
                  />
                  <input
                    type="text"
                    value={pageTranslation}
                    onChange={(e) => setPageTranslation(e.target.value)}
                    placeholder="Terjemahan Indonesia (opsional)..."
                    aria-label="Terjemahan Indonesia lembar baru"
                    className="h-9 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                  />
                  <button
                    type="submit"
                    className="self-start h-9 px-4 rounded-pill bg-accent text-on-accent text-xs font-semibold"
                  >
                    Tambah Lembar Arab
                  </button>
                </form>

                <div className="divide-y divide-border">
                  {bookPages.map((pg) => (
                    <div key={pg.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-text">
                          Lembar {pg.sheet_number} · {pg.chapter_title}
                        </div>
                        <p dir="rtl" className="text-sm font-arabic-naskh text-muted m-0 mt-1">
                          {pg.content_arabic_raw}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBookPage(pg.id)}
                        className="h-7 px-2.5 rounded-pill border border-danger text-danger text-xs font-semibold shrink-0"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-3">
              <h2 className="text-base font-bold text-text m-0">
                Daftar Kitab Aktif ({books.length})
              </h2>
              <div className="divide-y divide-border">
                {books.map((bk) => (
                  <div
                    key={bk.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-text">
                        {bk.title_latin}{" "}
                        <span className="font-arabic-naskh text-muted font-normal">
                          ({bk.title_arabic})
                        </span>
                      </div>
                      <div className="text-xs text-muted">
                        {bk.author_name} · {bk.fan_name} · {bk.total_digital_sheets} lembar ·{" "}
                        {bk.mazhab}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openBookPages(bk)}
                        className="h-8 px-3 rounded-pill border border-border-input bg-surface text-xs font-semibold text-text"
                      >
                        Kelola Lembaran
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBook(bk)}
                        className="h-8 px-3 rounded-pill border border-danger text-xs font-semibold text-danger"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <form
              onSubmit={handleImportJson}
              className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-3"
            >
              <label htmlFor="bulk-import-json" className="text-base font-bold text-text">
                Import Kitab Massal (JSON)
              </label>
              <textarea
                id="bulk-import-json"
                rows={4}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder='[{"title_latin":"Taqrib","title_arabic":"التقريب","author_name":"Abu Syuja","fan_name":"Fiqih","mazhab":"syafii","initial_pages":[{"chapter_title":"الطهارة","content_arabic_raw":"المياه التي يجوز التطهير بها..."}]}]'
                className="w-full p-3 rounded-md border border-border-input bg-surface text-xs font-mono text-text"
              />
              <button
                type="submit"
                className="self-start h-9 px-4 rounded-pill bg-accent text-on-accent text-xs font-semibold"
              >
                Import JSON ke Katalog
              </button>
            </form>
          </div>
        )}

        {!loading && tab === "transaksi" && (
          <div className="flex flex-col gap-5">
            <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-3">
              <h2 className="text-base font-bold text-text m-0">
                Transaksi Paket Pro AI ({orders.length})
              </h2>
              {orders.length === 0 ? (
                <p className="text-xs text-muted m-0">Belum ada transaksi tercatat.</p>
              ) : (
                <div className="divide-y divide-border">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <strong className="text-text">{ord.customer_name}</strong> ({ord.customer_email})
                        <div className="text-muted mt-0.5 tabular-nums">
                          {ord.order_type} · Rp{ord.amount_minor.toLocaleString("id-ID")} ·{" "}
                          {ord.payment_method.toUpperCase()} · Status: <strong>{ord.status}</strong>
                        </div>
                      </div>
                      {ord.status !== "paid" && (
                        <button
                          type="button"
                          onClick={() => handleMarkOrderPaid(ord.id)}
                          className="h-8 px-3 rounded-pill bg-accent text-on-accent font-semibold"
                        >
                          Konfirmasi Lunas
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-3">
              <h2 className="text-base font-bold text-text m-0">
                Usulan Kitab Pembaca ({bookRequests.length})
              </h2>
              {bookRequests.length === 0 ? (
                <p className="text-xs text-muted m-0">Belum ada usulan kitab dari pembaca.</p>
              ) : (
                <div className="divide-y divide-border">
                  {bookRequests.map((rq) => (
                    <div
                      key={rq.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <strong className="text-text">{rq.requested_title}</strong>{" "}
                        {rq.requested_author ? `— ${rq.requested_author}` : ""}
                        {rq.notes && <div className="text-muted mt-0.5">{rq.notes}</div>}
                      </div>
                      <select
                        aria-label={`Status usulan ${rq.requested_title}`}
                        value={rq.status}
                        onChange={(e) =>
                          handleBookRequestStatus(
                            rq.id,
                            e.target.value as "pending" | "approved" | "completed" | "rejected"
                          )
                        }
                        className="h-8 px-2.5 rounded-pill border border-border-input bg-surface text-xs text-text font-semibold"
                      >
                        <option value="pending">pending</option>
                        <option value="approved">approved</option>
                        <option value="completed">completed</option>
                        <option value="rejected">rejected</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {!loading && tab === "pengaturan" && settings && (
          <form
            onSubmit={handleSaveSettings}
            className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-4"
          >
            <h2 className="text-base font-bold text-text m-0">Pengaturan Runtime &amp; Kunci AI</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cfg-llm" className="text-xs font-semibold text-text block mb-1">
                  Provider LLM Utama
                </label>
                <select
                  id="cfg-llm"
                  value={llmProvider}
                  onChange={(e) => setLlmProvider(e.target.value as "gemini" | "openai")}
                  className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI / LM Studio (Compatible)</option>
                </select>
              </div>
              <div>
                <label htmlFor="cfg-pay" className="text-xs font-semibold text-text block mb-1">
                  Gateway Pembayaran Pro AI
                </label>
                <select
                  id="cfg-pay"
                  value={paymentProvider}
                  onChange={(e) =>
                    setPaymentProvider(e.target.value as "sandbox" | "midtrans" | "xendit")
                  }
                  className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                >
                  <option value="sandbox">Sandbox (Uji Coba)</option>
                  <option value="midtrans">Midtrans (Produksi)</option>
                  <option value="xendit">Xendit (Produksi)</option>
                </select>
              </div>
              <div>
                <label htmlFor="cfg-gem-model" className="text-xs font-semibold text-text block mb-1">
                  Model Gemini
                </label>
                <input
                  id="cfg-gem-model"
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                />
              </div>
              <div>
                <label htmlFor="cfg-oai-model" className="text-xs font-semibold text-text block mb-1">
                  Model OpenAI / LM Studio
                </label>
                <input
                  id="cfg-oai-model"
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  placeholder="Contoh: gpt-4o-mini atau nama model Qwen di LM Studio"
                  className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                />
              </div>
              <div>
                <label htmlFor="cfg-gem-key" className="text-xs font-semibold text-text block mb-1">
                  Gemini API Key Baru{" "}
                  {settings.gemini_api_key_masked ? `(${settings.gemini_api_key_masked})` : "(belum diset)"}
                </label>
                <input
                  id="cfg-gem-key"
                  type="password"
                  autoComplete="off"
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder="Kosongkan jika tidak diubah"
                  className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                />
              </div>
              <div>
                <label htmlFor="cfg-oai-key" className="text-xs font-semibold text-text block mb-1">
                  OpenAI / LM Studio API Key Baru{" "}
                  {settings.openai_api_key_masked ? `(${settings.openai_api_key_masked})` : "(belum diset)"}
                </label>
                <input
                  id="cfg-oai-key"
                  type="password"
                  autoComplete="off"
                  value={openaiApiKey}
                  onChange={(e) => setOpenaiApiKey(e.target.value)}
                  placeholder="Kosongkan jika tidak diubah"
                  className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="cfg-oai-base-url" className="text-xs font-semibold text-text block mb-1">
                  Base URL OpenAI / LM Studio
                </label>
                <input
                  id="cfg-oai-base-url"
                  type="url"
                  value={openaiBaseUrl}
                  onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1 atau https://domain-tunnel-anda/v1"
                  className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                />
                <p className="text-[11px] text-muted mt-1 mb-0">
                  Untuk LM Studio dari server cloud (Render), gunakan URL HTTPS publik (mis. Cloudflare Tunnel / ngrok) yang mengarah ke port LM Studio + <code>/v1</code>.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="cfg-banner" className="text-xs font-semibold text-text block mb-1">
                Banner Pengumuman Beranda (opsional)
              </label>
              <input
                id="cfg-banner"
                value={announcementBanner}
                onChange={(e) => setAnnouncementBanner(e.target.value)}
                placeholder="Contoh: Korpus kitab baru telah ditambahkan — 100% gratis!"
                className="w-full h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
              />
            </div>

            <button
              type="submit"
              className="self-start h-10 px-5 rounded-pill bg-accent text-on-accent text-xs font-semibold"
            >
              Simpan Pengaturan Sistem
            </button>
          </form>
        )}
      </div>
    </AppShell>
  );
}
