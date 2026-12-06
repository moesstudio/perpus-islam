import { useEffect, useState } from "react";
import { ArrowRight, Lock, Search } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { EmptyStateCard, ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api } from "../lib/api";

export function IbaratSearchPage() {
  const { user, setGateBanner } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get("q") || "فروض الوضوء";

  const [input, setInput] = useState(initialQ);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    total_matches: number;
    pro_locked_count: number;
    results: {
      rank: number;
      book_id: string;
      slug: string;
      title_latin: string;
      title_arabic: string;
      access_tier: "free" | "pro";
      volume: number;
      page: number;
      sheet: number;
      locked: boolean;
      excerpt: string | null;
    }[];
  } | null>(null);

  useEffect(() => {
    if (!user) {
      setGateBanner("Masuk atau buat akun terlebih dahulu untuk mencari ibarat lintas kitab.");
      navigate("/profil");
      return;
    }
    const q = searchParams.get("q") || initialQ;
    if (!q.trim()) return;
    setLoading(true);
    setError(null);
    api
      .searchIbarat(q)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal mencari ibarat."))
      .finally(() => setLoading(false));
  }, [user?.id, searchParams]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setSearchParams({ q: input.trim() });
  };

  return (
    <AppShell showBack backTo="/">
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-text m-0">Cari ibarat Arab</h1>
          <p className="text-sm text-muted m-0">
            Pencarian langsung ke isi lembaran kitab tanpa memotong jatah Tanya AI.
          </p>
        </div>

        <form onSubmit={submit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              dir="rtl"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="مثال: لمس المرأة ينقض الوضوء"
              aria-label="Potongan ibarat Arab"
              className="w-full h-11 pl-11 pr-4 rounded-pill border border-border-input bg-surface text-sm text-text font-arabic-naskh"
            />
          </div>
          <button type="submit" className="h-11 px-5 rounded-pill bg-accent text-on-accent text-sm font-semibold">
            Cari
          </button>
        </form>

        {error && <ErrorBanner message={error} />}
        {loading && <SkeletonGrid count={2} />}

        {!loading && data && (
          <>
            <p className="text-sm font-semibold text-muted m-0 tabular-nums">
              {data.total_matches} ibarat terdekat ditemukan — seluruh hasil terbuka gratis
            </p>

            {data.results.length === 0 ? (
              <EmptyStateCard
                title="Ibarat tidak ditemukan"
                description="Coba kurangi kata kunci atau pastikan penulisan huruf Arab sudah tepat."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.results.map((item) => (
                  <div
                    key={`${item.book_id}-${item.sheet}`}
                    className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-pill bg-surface-subtle text-accent text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0">
                          {item.rank}
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-base font-bold text-text m-0 truncate">{item.title_latin}</h2>
                          <span className="text-xs text-muted tabular-nums">
                            Juz {item.volume} Hlm {item.page}
                          </span>
                        </div>
                      </div>
                      {item.access_tier === "pro" && (
                        <span className="px-2.5 py-0.5 rounded-pill bg-gold-surface text-gold text-xs font-bold">
                          Pro
                        </span>
                      )}
                    </div>

                    {item.locked ? (
                      <div className="rounded-lg bg-surface-subtle p-4 text-center flex flex-col items-center gap-2">
                        <Lock className="w-5 h-5 text-gold" aria-hidden="true" />
                        <p className="text-xs font-semibold text-muted m-0">
                          Potongan ibarat ini berada di kitab Pro.
                        </p>
                        <Link
                          to="/pro"
                          className="text-xs font-bold text-accent no-underline hover:underline inline-flex items-center gap-1"
                        >
                          <span>Buka dengan Pro</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    ) : (
                      <>
                        <p
                          lang="ar"
                          dir="rtl"
                          className="font-arabic-naskh text-lg leading-loose text-text bg-paper-reader rounded-lg p-3 m-0"
                        >
                          {item.excerpt}
                        </p>
                        <Link
                          to={`/teks/${item.slug}?sheet=${item.sheet}`}
                          className="self-end text-xs font-bold text-accent no-underline hover:underline inline-flex items-center gap-1"
                        >
                          <span>Buka lembar {item.sheet}</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
