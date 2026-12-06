import { useEffect, useState } from "react";
import { UserCheck } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ProceduralBookCover } from "../components/ProceduralBookCover";
import { ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { api, Author, Book } from "../lib/api";

export function AuthorDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [author, setAuthor] = useState<Author | null>(null);
  const [books, setBooks] = useState<Book[]>([]);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    api
      .authorDetail(slug)
      .then((res) => {
        setAuthor(res.author);
        setBooks(res.books);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Pengarang tidak ditemukan."))
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <AppShell showBack backTo="/katalog?tab=pengarang">
      {error && <ErrorBanner message={error} />}
      {loading && <SkeletonGrid count={4} />}
      {!loading && author && (
        <div className="flex flex-col gap-6">
          <section className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col items-center text-center gap-3">
            <div className="w-16 h-16 rounded-xl bg-accent text-on-accent flex items-center justify-center">
              <UserCheck className="w-8 h-8" aria-hidden="true" />
            </div>
            <h1 className="font-display text-2xl font-bold text-text m-0">{author.name_latin}</h1>
            <p lang="ar" dir="rtl" className="font-arabic-naskh text-xl text-muted m-0">
              {author.name_arabic}
            </p>
            <div className="flex items-center gap-2 text-xs font-semibold tabular-nums">
              <span className="px-3 py-1 rounded-pill bg-surface-subtle text-accent">{author.book_count} kitab</span>
              <span className="px-3 py-1 rounded-pill bg-surface-subtle text-text">{author.fan_count} fan ilmu</span>
            </div>
            <p className="text-sm text-muted max-w-2xl m-0 pt-2">{author.bio}</p>
          </section>

          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-bold text-text m-0">Karya tersedia</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {books.map((book) => (
                <Link
                  key={book.id}
                  to={`/kitab/${book.slug}`}
                  className="bg-surface border border-border rounded-lg p-3 shadow-card no-underline text-text flex flex-col gap-2.5 hover:-translate-y-0.5 transition-transform"
                >
                  <ProceduralBookCover book={book} />
                  <span className="text-sm font-bold line-clamp-2">{book.title_latin}</span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
