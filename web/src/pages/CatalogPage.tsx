import { useEffect, useState } from "react";
import { ChevronDown, Columns2, Columns3, Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { FilterSheetModal } from "../components/FilterSheetModal";
import { ProceduralBookCover } from "../components/ProceduralBookCover";
import { EmptyStateCard, ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api, Author, Book, Fan } from "../lib/api";
import { t } from "../lib/i18n";

export function CatalogPage() {
  const { locale, preferences } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = searchParams.get("tab") === "pengarang" ? "pengarang" : "kitab";
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [fan, setFan] = useState(searchParams.get("fan") || "all");
  const [mazhab, setMazhab] = useState(searchParams.get("mazhab") || "all");
  const [digitalOnly, setDigitalOnly] = useState(false);
  const [cols, setCols] = useState<2 | 3>(preferences.catalog_columns);
  const [page, setPage] = useState(1);
  const [authorSort, setAuthorSort] = useState<"books_desc" | "az">("books_desc");

  const [fans, setFans] = useState<Fan[]>([]);
  const [booksData, setBooksData] = useState<{ items: Book[]; total: number; total_pages: number }>({
    items: [],
    total: 0,
    total_pages: 1,
  });
  const [authorsData, setAuthorsData] = useState<{
    total: number;
    items: { author: Author; fan_names: string[]; preview_books: Book[] }[];
  }>({ total: 0, items: [] });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"fan" | "mazhab" | null>(null);

  useEffect(() => {
    api.fans({}).then((res) => setFans(res.items.map((x) => x.fan))).catch(() => {});
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === "kitab") {
        const res = await api.books({ q, fan, mazhab, digital_only: digitalOnly, page, per_page: 12 });
        setBooksData({ items: res.items, total: res.total, total_pages: res.total_pages });
      } else {
        const res = await api.authors({ q, sort: authorSort });
        setAuthorsData(res);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat katalog.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab, q, fan, mazhab, digitalOnly, page, authorSort]);

  const setTab = (next: "kitab" | "pengarang") => {
    const sp = new URLSearchParams(searchParams);
    if (next === "pengarang") sp.set("tab", "pengarang");
    else sp.delete("tab");
    setSearchParams(sp);
    setPage(1);
  };

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-2xl font-bold text-text m-0">{t(locale, "catalogTitle")}</h1>

          <div role="tablist" className="bg-surface-subtle p-1 rounded-pill inline-flex gap-1 border border-border">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "kitab"}
              onClick={() => setTab("kitab")}
              className={`h-9 px-5 rounded-pill text-sm font-semibold transition-colors ${
                activeTab === "kitab" ? "bg-surface text-text shadow-card" : "text-muted"
              }`}
            >
              Kitab
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "pengarang"}
              onClick={() => setTab("pengarang")}
              className={`h-9 px-5 rounded-pill text-sm font-semibold transition-colors ${
                activeTab === "pengarang" ? "bg-surface text-text shadow-card" : "text-muted"
              }`}
            >
              Per pengarang
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder={activeTab === "kitab" ? "Ketik minimal 3 huruf untuk mencari judul kitab" : "Cari nama pengarang"}
            aria-label="Cari katalog"
            className="w-full h-11 pl-11 pr-4 rounded-pill border border-border-input bg-surface text-sm text-text placeholder:text-muted"
          />
        </div>

        {activeTab === "kitab" ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSheet("fan")}
                  className="h-10 px-4 rounded-pill bg-surface border border-border text-sm font-semibold text-text inline-flex items-center gap-2 hover:bg-surface-subtle"
                >
                  <span>Fan: {fan === "all" ? "Semua" : fans.find((f) => f.slug === fan)?.name || fan}</span>
                  <ChevronDown className="w-4 h-4 text-muted" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setSheet("mazhab")}
                  className="h-10 px-4 rounded-pill bg-surface border border-border text-sm font-semibold text-text inline-flex items-center gap-2 hover:bg-surface-subtle"
                >
                  <span>Mazhab: {mazhab === "all" ? "Semua" : mazhab}</span>
                  <ChevronDown className="w-4 h-4 text-muted" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={digitalOnly}
                  onClick={() => setDigitalOnly((v) => !v)}
                  className={`h-10 px-4 rounded-pill border text-sm font-semibold transition-colors ${
                    digitalOnly
                      ? "bg-accent text-on-accent border-accent"
                      : "bg-surface text-text border-border hover:bg-surface-subtle"
                  }`}
                >
                  Teks digital: {digitalOnly ? "Aktif" : "Semua"}
                </button>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-muted tabular-nums">
                  {booksData.total} kitab ditemukan
                </span>
                <div className="inline-flex bg-surface-subtle p-1 rounded-md border border-border">
                  <button
                    type="button"
                    aria-label="Tampilan dua kolom"
                    aria-pressed={cols === 2}
                    onClick={() => setCols(2)}
                    className={`w-8 h-8 rounded-sm inline-flex items-center justify-center ${
                      cols === 2 ? "bg-surface text-accent shadow-card" : "text-muted"
                    }`}
                  >
                    <Columns2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Tampilan tiga kolom"
                    aria-pressed={cols === 3}
                    onClick={() => setCols(3)}
                    className={`w-8 h-8 rounded-sm inline-flex items-center justify-center ${
                      cols === 3 ? "bg-surface text-accent shadow-card" : "text-muted"
                    }`}
                  >
                    <Columns3 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {error && <ErrorBanner message={error} onRetry={loadData} />}
            {loading && <SkeletonGrid count={6} />}

            {!loading && booksData.items.length === 0 && (
              <EmptyStateCard
                title="Kitab belum ditemukan di katalog"
                description="Coba kata kunci lain atau setel ulang filter Fan Ilmu dan Mazhab."
                actionLabel="Setel ulang filter"
                onAction={() => {
                  setQ("");
                  setFan("all");
                  setMazhab("all");
                  setDigitalOnly(false);
                }}
              />
            )}

            {!loading && booksData.items.length > 0 && (
              <div
                className={`grid gap-4 ${
                  cols === 2 ? "grid-cols-2 md:grid-cols-4" : "grid-cols-3 md:grid-cols-5"
                }`}
              >
                {booksData.items.map((book) => (
                  <Link
                    key={book.id}
                    to={`/kitab/${book.slug}`}
                    className="bg-surface border border-border rounded-lg p-3 shadow-card no-underline text-text flex flex-col gap-2.5 hover:-translate-y-0.5 transition-transform"
                  >
                    <ProceduralBookCover book={book} />
                    <h2 className="text-sm font-bold text-text m-0 line-clamp-2">{book.title_latin}</h2>
                    <p className="text-xs text-muted m-0 truncate">{book.author_name}</p>
                  </Link>
                ))}
              </div>
            )}

            {booksData.total_pages > 1 && (
              <nav aria-label="Paginasi katalog" className="flex items-center justify-center gap-2 pt-4">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-9 px-4 rounded-pill bg-surface border border-border text-sm font-semibold disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <span className="text-sm text-muted tabular-nums px-2">
                  Halaman {page} dari {booksData.total_pages}
                </span>
                <button
                  type="button"
                  disabled={page >= booksData.total_pages}
                  onClick={() => setPage((p) => Math.min(booksData.total_pages, p + 1))}
                  className="h-9 px-4 rounded-pill bg-surface border border-border text-sm font-semibold disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </nav>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAuthorSort("books_desc")}
                  className={`h-9 px-4 rounded-pill text-xs font-semibold border ${
                    authorSort === "books_desc"
                      ? "bg-accent text-on-accent border-accent"
                      : "bg-surface text-text border-border"
                  }`}
                >
                  Kitab terbanyak
                </button>
                <button
                  type="button"
                  onClick={() => setAuthorSort("az")}
                  className={`h-9 px-4 rounded-pill text-xs font-semibold border ${
                    authorSort === "az"
                      ? "bg-accent text-on-accent border-accent"
                      : "bg-surface text-text border-border"
                  }`}
                >
                  A sampai Z
                </button>
              </div>
              <span className="text-xs text-muted tabular-nums">{authorsData.total} pengarang</span>
            </div>

            {loading ? (
              <SkeletonGrid count={4} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {authorsData.items.map(({ author, fan_names, preview_books }) => (
                  <Link
                    key={author.id}
                    to={`/pengarang/${author.slug}`}
                    className="bg-surface border border-border rounded-xl p-4 shadow-card no-underline text-text flex items-center justify-between gap-4 hover:border-accent transition-colors"
                  >
                    <div className="min-w-0 flex flex-col gap-1">
                      <h2 className="text-base font-bold text-text m-0 truncate">{author.name_latin}</h2>
                      <p lang="ar" dir="rtl" className="font-arabic-naskh text-base text-muted m-0">
                        {author.name_arabic}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1 text-xs text-muted tabular-nums">
                        <span className="px-2 py-0.5 rounded-pill bg-surface-subtle text-text font-semibold">
                          {author.book_count} kitab
                        </span>
                        <span>{fan_names.join(", ")}</span>
                      </div>
                    </div>
                    <div className="flex -space-x-4 shrink-0">
                      {preview_books.slice(0, 2).map((b) => (
                        <div key={b.id} className="w-12">
                          <ProceduralBookCover book={b} size="sm" />
                        </div>
                      ))}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <FilterSheetModal
        open={sheet === "fan"}
        title="Pilih Fan Ilmu"
        selected={fan}
        onSelect={(val) => {
          setFan(val);
          setPage(1);
        }}
        onClose={() => setSheet(null)}
        options={[
          { value: "all", label: "Semua fan ilmu" },
          ...fans.map((f) => ({ value: f.slug, label: f.name, count: f.book_count })),
        ]}
      />

      <FilterSheetModal
        open={sheet === "mazhab"}
        title="Pilih Mazhab"
        selected={mazhab}
        onSelect={(val) => {
          setMazhab(val);
          setPage(1);
        }}
        onClose={() => setSheet(null)}
        options={[
          { value: "all", label: "Semua mazhab" },
          { value: "syafii", label: "Syafii" },
          { value: "maliki", label: "Maliki" },
          { value: "hanafi", label: "Hanafi" },
          { value: "hanbali", label: "Hanbali" },
          { value: "general", label: "Umum" },
        ]}
      />
    </AppShell>
  );
}
