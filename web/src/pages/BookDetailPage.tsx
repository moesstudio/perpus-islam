import { useEffect, useState } from "react";
import { Bookmark, BookOpen, Download, FileText } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ProceduralBookCover } from "../components/ProceduralBookCover";
import { ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api, Author, Book, Fan, getStoredToken } from "../lib/api";

export function BookDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, setGateBanner } = useApp();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [author, setAuthor] = useState<Author | null>(null);
  const [fan, setFan] = useState<Fan | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const [lastRead, setLastRead] = useState<{ last_volume: number; last_page: number; last_sheet: number } | null>(null);
  const [recs, setRecs] = useState<Book[]>([]);
  const [dlMessage, setDlMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    let localLast: { last_volume: number; last_page: number; last_sheet: number } | null = null;
    try {
      const raw = localStorage.getItem(`perpus_last_read_${slug}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.last_sheet === "number" && parsed.last_sheet > 0) {
          localLast = {
            last_volume: Number(parsed.last_volume) || 1,
            last_page: Number(parsed.last_page) || parsed.last_sheet,
            last_sheet: Number(parsed.last_sheet),
          };
        }
      }
    } catch {
      // Abaikan localStorage yang tidak valid
    }

    api
      .bookDetail(slug)
      .then((res) => {
        setBook(res.book);
        setAuthor(res.author);
        setFan(res.fan);
        setBookmarked(res.is_bookmarked);
        setLastRead(res.last_read ?? localLast);
        setRecs(res.recommendations);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Kitab tidak ditemukan."))
      .finally(() => setLoading(false));
  }, [slug, user?.id]);

  const requireAuthOr = (action: () => void) => {
    if (!user) {
      setGateBanner("Masuk atau buat akun terlebih dahulu untuk membuka dan menyimpan kitab.");
      navigate("/profil");
      return;
    }
    action();
  };

  const toggleBookmark = () => {
    if (!book) return;
    requireAuthOr(async () => {
      if (bookmarked) {
        await api.removeCollection(book.id);
        setBookmarked(false);
      } else {
        await api.saveCollection(book.id);
        setBookmarked(true);
      }
    });
  };

  const handleDownload = () => {
    if (!book) return;
    requireAuthOr(async () => {
      try {
        const token = getStoredToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`/api/v1/books/${encodeURIComponent(book.slug)}/pdf?download=true`, {
          credentials: "include",
          headers,
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || "Gagal mengunduh berkas kitab.");
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${book.slug}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        setDlMessage("Berkas PDF kitab berhasil diunduh.");
      } catch (e) {
        setDlMessage(e instanceof Error ? e.message : "Gagal mengunduh kitab.");
      }
    });
  };

  return (
    <AppShell showBack backTo="/katalog">
      {error && <ErrorBanner message={error} />}
      {loading && <SkeletonGrid count={2} />}

      {!loading && book && author && fan && (
        <div className="max-w-3xl mx-auto flex flex-col gap-6">
          <section className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col items-center text-center gap-4">
            <ProceduralBookCover book={book} size="lg" />

            <div className="flex flex-col gap-1">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-text m-0">{book.title_latin}</h1>
              <p lang="ar" dir="rtl" className="font-arabic-amiri text-2xl text-muted m-0">
                {book.title_arabic}
              </p>
              <Link to={`/pengarang/${author.slug}`} className="text-sm font-semibold text-accent no-underline hover:underline">
                {author.name_latin}
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold tabular-nums">
              <span className="px-3 py-1 rounded-pill bg-surface-subtle text-text">{fan.name}</span>
              <span className="px-3 py-1 rounded-pill bg-surface-subtle text-text capitalize">{book.mazhab}</span>
              <span className="px-3 py-1 rounded-pill bg-surface-subtle text-text">{book.total_pages} hlm</span>
              {book.has_makna && (
                <span className="px-3 py-1 rounded-pill bg-gold-surface text-gold">Ada makna</span>
              )}
              <span className="px-3 py-1 rounded-pill bg-surface-subtle text-muted">{book.read_count} bacaan</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {lastRead && lastRead.last_sheet > 1 && (
                <button
                  type="button"
                  onClick={() => requireAuthOr(() => navigate(`/teks/${book.slug}?sheet=${lastRead.last_sheet}`))}
                  className="h-11 px-5 rounded-pill bg-accent text-on-accent text-sm font-semibold inline-flex items-center gap-2 hover:bg-accent-hover shadow-card"
                >
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                  <span>Lanjutkan baca (Lembar {lastRead.last_sheet})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => requireAuthOr(() => navigate(`/teks/${book.slug}${lastRead && lastRead.last_sheet > 1 ? "?sheet=1" : ""}`))}
                className={`h-11 px-5 rounded-pill text-sm font-semibold inline-flex items-center gap-2 ${
                  lastRead && lastRead.last_sheet > 1
                    ? "border border-border-input text-text hover:bg-surface-subtle"
                    : "bg-accent text-on-accent hover:bg-accent-hover"
                }`}
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                <span>{lastRead && lastRead.last_sheet > 1 ? "Baca dari awal" : "Baca teks Arab"}</span>
              </button>

              {book.has_makna && (
                <button
                  type="button"
                  onClick={() => requireAuthOr(() => navigate(`/baca/${book.slug}?t=makna`))}
                  className="h-11 px-5 rounded-pill border border-border-input text-text text-sm font-semibold inline-flex items-center gap-2 hover:bg-surface-subtle"
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  <span>Baca makna</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDownload}
                className="h-11 px-4 rounded-pill border border-border text-text text-sm font-semibold inline-flex items-center gap-2 hover:bg-surface-subtle"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Unduh</span>
              </button>

              <button
                type="button"
                onClick={toggleBookmark}
                aria-pressed={bookmarked}
                className={`h-11 px-4 rounded-pill border text-sm font-semibold inline-flex items-center gap-2 ${
                  bookmarked ? "bg-success-surface border-success text-success" : "border-border text-text hover:bg-surface-subtle"
                }`}
              >
                <Bookmark className="w-4 h-4" aria-hidden="true" />
                <span>{bookmarked ? "Tersimpan" : "Simpan"}</span>
              </button>
            </div>

            {dlMessage && <p className="text-xs font-semibold text-accent m-0">{dlMessage}</p>}
          </section>

          <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-2">
            <h2 className="text-base font-bold text-text m-0">Tentang kitab</h2>
            <p className="text-sm text-muted m-0 leading-relaxed">{book.edition_info}</p>
          </section>

          <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex flex-col gap-3">
            <h2 className="text-base font-bold text-text m-0">Informasi pustaka</h2>
            <dl className="m-0 divide-y divide-border text-sm">
              {[
                ["Pengarang", author.name_latin],
                ["Fan ilmu", fan.name],
                ["Mazhab", book.mazhab],
                ["Bahasa", "Arab"],
                ["Halaman cetak", `${book.total_pages} halaman`],
                ["Ukuran berkas", `${(book.file_size_bytes / 1_000_000).toFixed(1)} MB`],
                ["Hubungan karya", book.relation_note],
                ["Sumber", book.source_info],
                ["Hak distribusi", book.license_note],
              ].map(([k, v]) => (
                <div key={k} className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-muted">{k}</dt>
                  <dd className="m-0 font-semibold text-text text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {recs.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-bold text-text m-0">Rekomendasi dalam {fan.name}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {recs.map((rec) => (
                  <Link
                    key={rec.id}
                    to={`/kitab/${rec.slug}`}
                    className="bg-surface border border-border rounded-lg p-3 shadow-card no-underline text-text flex flex-col gap-2"
                  >
                    <ProceduralBookCover book={rec} size="sm" />
                    <span className="text-xs font-bold line-clamp-2">{rec.title_latin}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
