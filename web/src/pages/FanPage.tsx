import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ProceduralBookCover } from "../components/ProceduralBookCover";
import { ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api, Book, Fan } from "../lib/api";
import { t } from "../lib/i18n";

export function FanPage() {
  const { locale } = useApp();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"count_desc" | "az">("count_desc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalBooks, setTotalBooks] = useState(0);
  const [items, setItems] = useState<{ fan: Fan; preview_books: Book[] }[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.fans({ q, sort });
      setTotalBooks(res.total_books);
      setItems(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat fan ilmu.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [q, sort]);

  const topFan = items[0];

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <section className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-text m-0">{t(locale, "fanTitle")}</h1>
            <p className="text-sm text-muted m-0 tabular-nums">
              {items.length} bidang ilmu dan {totalBooks} kitab terindeks.
            </p>
          </div>

          <div className="w-full h-3 rounded-pill bg-surface-subtle overflow-hidden flex gap-0.5" aria-hidden="true">
            {items.slice(0, 6).map(({ fan }) => {
              const pct = totalBooks > 0 ? Math.max(4, Math.round((fan.book_count / totalBooks) * 100)) : 10;
              return <div key={fan.id} style={{ width: `${pct}%` }} className="bg-accent h-full rounded-pill" />;
            })}
          </div>

          {topFan && (
            <div className="bg-bg rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-accent m-0">Bidang ilmu terbanyak</p>
                <h2 className="text-xl font-bold text-text m-0">{topFan.fan.name}</h2>
                <p className="text-sm text-muted m-0 tabular-nums">{topFan.fan.book_count} kitab tersedia</p>
              </div>
              <Link
                to={`/katalog?fan=${topFan.fan.slug}`}
                className="h-10 px-5 rounded-pill bg-accent text-on-accent text-sm font-semibold inline-flex items-center gap-2 no-underline hover:bg-accent-hover"
              >
                <span>Buka rak</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari fan ilmu"
              aria-label="Cari fan ilmu"
              className="w-full h-10 pl-10 pr-4 rounded-pill border border-border-input bg-surface text-sm text-text"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSort("count_desc")}
              className={`h-9 px-4 rounded-pill text-xs font-semibold border ${
                sort === "count_desc" ? "bg-accent text-on-accent border-accent" : "bg-surface text-text border-border"
              }`}
            >
              Terbanyak
            </button>
            <button
              type="button"
              onClick={() => setSort("az")}
              className={`h-9 px-4 rounded-pill text-xs font-semibold border ${
                sort === "az" ? "bg-accent text-on-accent border-accent" : "bg-surface text-text border-border"
              }`}
            >
              A sampai Z
            </button>
          </div>
        </div>

        {error && <ErrorBanner message={error} onRetry={load} />}
        {loading && <SkeletonGrid count={4} />}

        {!loading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map(({ fan, preview_books }) => (
              <Link
                key={fan.id}
                to={`/katalog?fan=${fan.slug}`}
                className="bg-surface border border-border rounded-xl p-5 shadow-card no-underline text-text flex flex-col justify-between gap-4 hover:border-accent transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="w-10 h-10 rounded-md bg-surface-subtle text-accent inline-flex items-center justify-center">
                    <BookOpen className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className="text-2xl font-bold text-accent tabular-nums">{fan.book_count}</span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-text m-0">{fan.name}</h3>
                  <p className="text-xs text-muted m-0">
                    {preview_books.length > 0 ? preview_books.map((b) => b.title_latin).join(", ") : "Siap diisi dari korpus terbuka"}
                  </p>
                </div>

                {preview_books.length > 0 && (
                  <div className="flex -space-x-3 pt-1">
                    {preview_books.map((b) => (
                      <div key={b.id} className="w-12">
                        <ProceduralBookCover book={b} size="sm" />
                      </div>
                    ))}
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
