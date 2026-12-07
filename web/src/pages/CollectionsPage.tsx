import { useEffect, useState } from "react";
import { BookOpen, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ProceduralBookCover } from "../components/ProceduralBookCover";
import { EmptyStateCard, ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api, Book } from "../lib/api";
import { t } from "../lib/i18n";

export function CollectionsPage() {
  const { user, locale } = useApp();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<{ collection: { id: string; last_volume: number; last_page: number }; book: Book }[]>([]);

  const load = async () => {
    if (!user) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.collections();
      setItems(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat koleksi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  const removeItem = async (bookId: string) => {
    await api.removeCollection(bookId);
    setItems((prev) => prev.filter((item) => item.book.id !== bookId));
  };

  return (
    <AppShell showBack backTo="/profil">
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-2xl font-bold text-text m-0">{t(locale, "collectionsTitle")}</h1>
        {error && <ErrorBanner message={error} onRetry={load} />}
        {loading && <SkeletonGrid count={4} />}

        {!loading && items.length === 0 && (
          <EmptyStateCard
            title="Belum ada kitab tersimpan"
            description="Ketuk tombol Simpan pada halaman detail kitab untuk menaruhnya di sini."
            actionLabel="Jelajahi katalog"
            onAction={() => navigate("/katalog")}
          />
        )}

        {!loading && items.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {items.map(({ book, collection }) => {
              const savedSheet = Math.max(1, collection?.last_page || 1);
              const savedVol = Math.max(1, collection?.last_volume || 1);
              return (
                <div key={book.id} className="bg-surface border border-border rounded-lg p-3 shadow-card flex flex-col gap-2.5">
                  <Link to={`/kitab/${book.slug}`} className="no-underline text-text flex flex-col gap-2">
                    <ProceduralBookCover book={book} />
                    <span className="text-sm font-bold line-clamp-2">{book.title_latin}</span>
                  </Link>
                  <span className="text-[11px] font-semibold text-muted tabular-nums">
                    Terakhir: Jilid {savedVol} · Lembar {savedSheet}
                  </span>
                  <div className="mt-auto flex flex-col gap-1.5">
                    <Link
                      to={`/teks/${book.slug}?sheet=${savedSheet}`}
                      className="h-8 rounded-pill bg-accent text-on-accent text-xs font-semibold inline-flex items-center justify-center gap-1 no-underline hover:bg-accent-hover"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Lanjutkan</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => removeItem(book.id)}
                      className="h-8 rounded-pill border border-border text-xs font-semibold text-danger inline-flex items-center justify-center gap-1 hover:bg-danger-surface"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
