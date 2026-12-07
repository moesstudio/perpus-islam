import { useEffect, useState } from "react";
import { ArrowRight, Crown, Lock, PlusCircle, Search } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ProceduralBookCover } from "../components/ProceduralBookCover";
import { ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api, Author, Book, Fan } from "../lib/api";
import { t } from "../lib/i18n";

export function HomePage() {
  const { user, locale, setGateBanner } = useApp();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"kitab" | "pengarang" | "ibarat">("kitab");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    stats: { total_books: number; total_authors: number; total_fans: number; total_pages: number };
    continue_reading: { book: Book; last_volume: number; last_page: number; last_sheet: number } | null;
    recent_reads?: { book: Book; last_volume: number; last_page: number; last_sheet: number; updated_at?: string }[];
    free_books: Book[];
    most_read: Book[];
    syafii_books: Book[];
    popular_fans: Fan[];
    featured_authors: Author[];
  } | null>(null);

  const [reqOpen, setReqOpen] = useState(false);
  const [reqTitle, setReqTitle] = useState("");
  const [reqAuthor, setReqAuthor] = useState("");
  const [reqDone, setReqDone] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.home();
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat beranda.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (mode === "kitab") {
      navigate(q ? `/katalog?q=${encodeURIComponent(q)}` : "/katalog");
    } else if (mode === "pengarang") {
      navigate(q ? `/katalog?tab=pengarang&q=${encodeURIComponent(q)}` : "/katalog?tab=pengarang");
    } else {
      if (!user) {
        setGateBanner("Masuk atau buat akun terlebih dahulu untuk mencari ibarat lintas kitab.");
        navigate("/profil");
        return;
      }
      navigate(q ? `/ibarat?q=${encodeURIComponent(q)}` : "/ibarat");
    }
  };

  const handleBookClick = (slug: string) => {
    navigate(`/kitab/${slug}`);
  };

  const submitBookRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reqTitle.trim().length < 3) return;
    await api.createBookRequest({
      requested_title: reqTitle.trim(),
      requested_author: reqAuthor.trim() || undefined,
    });
    setReqDone(true);
    setReqTitle("");
    setReqAuthor("");
  };

  const placeholder =
    mode === "kitab"
      ? "Cari judul kitab (contoh: Fathul Qarib)"
      : mode === "pengarang"
      ? "Cari nama pengarang (contoh: as-Suyuthi)"
      : "Tulis potongan ibarat Arab (contoh: فروض الوضوء)";

  return (
    <AppShell>
      <div className="flex flex-col gap-8">
        <section className="bg-surface border border-border rounded-xl p-6 sm:p-8 shadow-card grid grid-cols-1 lg:grid-cols-[1.35fr_0.65fr] gap-6 items-center">
          <div className="flex flex-col gap-4 min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-text m-0">
              {t(locale, "heroTitle")}
            </h1>
            <p className="text-sm sm:text-base text-muted m-0 max-w-xl">
              {t(locale, "heroSubtitle")}
            </p>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Mode pencarian">
              {(["kitab", "pengarang", "ibarat"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`h-9 px-4 rounded-pill text-sm font-semibold border transition-colors ${
                    mode === m
                      ? "bg-accent text-on-accent border-accent"
                      : "bg-transparent text-text border-border-input hover:bg-surface-subtle"
                  }`}
                >
                  {m === "kitab" ? t(locale, "searchBook") : m === "pengarang" ? t(locale, "searchAuthor") : t(locale, "searchIbarat")}
                </button>
              ))}
            </div>
            <form onSubmit={handleSearch} role="search" className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="search"
                  dir={mode === "ibarat" ? "rtl" : "ltr"}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={placeholder}
                  aria-label="Kolom pencarian beranda"
                  className="w-full h-11 pl-10 pr-4 rounded-pill border border-border-input bg-surface text-text text-sm placeholder:text-muted"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-5 rounded-pill bg-accent text-on-accent text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-accent-hover transition-colors shrink-0"
              >
                <span>{t(locale, "searchAction")}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { val: data?.stats.total_books ?? 18, lbl: "Kitab tersedia" },
              { val: data?.stats.total_authors ?? 12, lbl: "Pengarang" },
              { val: data?.stats.total_fans ?? 10, lbl: "Fan ilmu" },
              { val: data?.stats.total_pages ?? 54, lbl: "Lembar teks Arab" },
            ].map((s) => (
              <div key={s.lbl} className="bg-bg rounded-lg p-4 flex flex-col gap-0.5">
                <span className="text-2xl font-bold text-accent tabular-nums">{s.val}</span>
                <span className="text-xs text-muted">{s.lbl}</span>
              </div>
            ))}
          </div>
        </section>

        {!user ? (
          <Link
            to="/profil?daftar=1"
            className="bg-gold-surface border border-border rounded-xl px-5 py-3.5 flex items-center justify-between gap-3 text-gold font-semibold text-sm no-underline hover:opacity-95"
          >
            <span className="inline-flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Daftar gratis untuk membuka seluruh kitab, pencarian ibarat penuh, Stabilo lima warna, dan unduhan PDF tanpa batas.</span>
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : (
          data?.continue_reading && (
            <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <div className="w-16 shrink-0">
                    <ProceduralBookCover book={data.continue_reading.book} size="sm" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-accent m-0">{t(locale, "continueReading")}</p>
                    <h2 className="text-base font-bold text-text m-0 truncate">{data.continue_reading.book.title_latin}</h2>
                    <p className="text-xs text-muted m-0 tabular-nums">
                      Jilid {data.continue_reading.last_volume || 1} · Lembar {data.continue_reading.last_sheet} dari{" "}
                      {data.continue_reading.book.total_digital_sheets}
                    </p>
                    <div className="mt-2 h-1.5 w-full max-w-xs rounded-pill bg-surface-subtle overflow-hidden">
                      <div
                        className="h-full bg-accent rounded-pill"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              4,
                              Math.round(
                                (data.continue_reading.last_sheet /
                                  Math.max(1, data.continue_reading.book.total_digital_sheets)) *
                                  100
                              )
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
                <Link
                  to={`/teks/${data.continue_reading.book.slug}?sheet=${data.continue_reading.last_sheet}`}
                  className="h-10 px-5 rounded-pill bg-accent text-on-accent text-sm font-semibold inline-flex items-center gap-2 no-underline hover:bg-accent-hover shrink-0"
                >
                  <span>{t(locale, "resumeAction")}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>

              {data.recent_reads && data.recent_reads.length > 1 && (
                <div className="pt-3 border-t border-border flex flex-col gap-2">
                  <span className="text-xs font-semibold text-muted">Riwayat terakhir dibaca</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {data.recent_reads.slice(1, 4).map((item) => (
                      <Link
                        key={item.book.id}
                        to={`/teks/${item.book.slug}?sheet=${item.last_sheet}`}
                        className="rounded-lg border border-border bg-bg/60 px-3 py-2 flex items-center justify-between gap-2 no-underline text-text hover:bg-surface-subtle transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{item.book.title_latin}</div>
                          <div className="text-[11px] text-muted tabular-nums">
                            Jilid {item.last_volume || 1} · Lembar {item.last_sheet}
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )
        )}

        {error && <ErrorBanner message={error} onRetry={load} />}
        {loading && <SkeletonGrid count={4} />}

        {data && (
          <>
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-text m-0">{t(locale, "freeSection")}</h2>
                <Link to="/katalog" className="text-sm font-semibold text-accent no-underline hover:underline">
                  Lihat semua
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                {data.free_books.slice(0, 10).map((book) => (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => handleBookClick(book.slug)}
                    className="bg-surface border border-border rounded-lg p-3 shadow-card text-left flex flex-col gap-2.5 hover:-translate-y-0.5 transition-transform"
                  >
                    <ProceduralBookCover book={book} />
                    <span className="text-sm font-bold text-text line-clamp-2">{book.title_latin}</span>
                    <span className="text-xs text-muted truncate">{book.fan_name}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-3">
                <h2 className="text-lg font-bold text-text m-0">{t(locale, "mostRead")}</h2>
                <div className="flex flex-col divide-y divide-border">
                  {data.most_read.map((book, idx) => (
                    <Link
                      key={book.id}
                      to={`/kitab/${book.slug}`}
                      className="py-3 flex items-center justify-between gap-3 no-underline text-text hover:text-accent"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-pill bg-surface-subtle text-accent text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{book.title_latin}</div>
                          <div className="text-xs text-muted truncate">{book.author_name}</div>
                        </div>
                      </div>
                      <span className="text-xs text-muted tabular-nums shrink-0">{book.read_count} bacaan</span>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-2">
                  <div className="inline-flex items-center gap-2 text-gold text-sm font-bold">
                    <Crown className="w-4 h-4" aria-hidden="true" />
                    <span>Akses penuh Pro</span>
                  </div>
                  <h2 className="text-lg font-bold text-text m-0">Buka semua kitab muktabar dan alat bantu AI</h2>
                  <p className="text-sm text-muted m-0">
                    Nikmati Tanya AI 5 pertanyaan per hari, terjemah 100 lembar, harakat otomatis, dan pemetaan pasal kitab panjang.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/pro"
                    className="h-10 px-5 rounded-pill bg-accent text-on-accent text-sm font-semibold inline-flex items-center no-underline hover:bg-accent-hover"
                  >
                    Lihat paket Pro
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setReqDone(false);
                      setReqOpen((v) => !v);
                    }}
                    className="h-10 px-4 rounded-pill border border-border-input text-text text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-surface-subtle"
                  >
                    <PlusCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Ajukan penambahan kitab</span>
                  </button>
                </div>
                {reqOpen && (
                  <form onSubmit={submitBookRequest} className="pt-3 border-t border-border flex flex-col gap-2.5">
                    <input
                      type="text"
                      required
                      value={reqTitle}
                      onChange={(e) => setReqTitle(e.target.value)}
                      placeholder="Judul kitab yang diajukan"
                      className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                    />
                    <input
                      type="text"
                      value={reqAuthor}
                      onChange={(e) => setReqAuthor(e.target.value)}
                      placeholder="Nama pengarang (opsional)"
                      className="h-10 px-3 rounded-md border border-border-input bg-surface text-sm text-text"
                    />
                    <div className="flex items-center justify-between gap-2">
                      {reqDone ? (
                        <span className="text-xs font-semibold text-success">Pengajuan kitab berhasil dikirim.</span>
                      ) : (
                        <span className="text-xs text-muted">Akan diprioritaskan dari korpus terbuka.</span>
                      )}
                      <button type="submit" className="h-9 px-4 rounded-pill bg-accent text-on-accent text-xs font-semibold">
                        Kirim usulan
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
