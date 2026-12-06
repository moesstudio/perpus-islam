import { Book } from "../lib/api";

const FORMAT_LABELS: Record<Book["format_type"], string> = {
  teks: "Teks",
  makna: "Makna",
  terjemah: "Terjemah",
};

export function ProceduralBookCover({
  book,
  size = "md",
}: {
  book: Book;
  size?: "sm" | "md" | "lg";
}) {
  const isSmall = size === "sm";
  const isLarge = size === "lg";

  return (
    <figure
      className={`m-0 aspect-[3/4] rounded-md bg-surface-subtle border border-border flex flex-col justify-between relative overflow-hidden ${
        isSmall ? "p-2" : isLarge ? "p-4 w-44 sm:w-52 shadow-glass" : "p-3"
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="px-2 py-0.5 rounded-pill bg-success-surface text-success text-xs font-semibold">
          Gratis
        </span>
        {!isSmall && (
          <span className="px-2 py-0.5 rounded-pill bg-surface text-text text-xs font-semibold border border-border">
            {FORMAT_LABELS[book.format_type] ?? "Teks"}
          </span>
        )}
      </div>

      <div
        className={`rounded-lg border border-border bg-paper-reader text-center flex flex-col justify-center gap-1 ${
          isSmall ? "p-1.5" : isLarge ? "p-4" : "p-2.5"
        }`}
      >
        <span
          lang="ar"
          dir="rtl"
          className={`font-arabic-amiri text-text leading-relaxed ${
            isSmall ? "text-sm line-clamp-2" : isLarge ? "text-2xl" : "text-lg line-clamp-2"
          }`}
        >
          {book.title_arabic}
        </span>
        {!isSmall && (
          <span className="text-xs text-muted truncate">{book.fan_name}</span>
        )}
      </div>

      {!isSmall && (
        <span className="text-xs text-muted truncate">{book.author_name}</span>
      )}
    </figure>
  );
}
