import { useId } from "react";
import { Book } from "../lib/api";

const FORMAT_LABELS: Record<Book["format_type"], string> = {
  teks: "Teks",
  makna: "Makna",
  terjemah: "Terjemah",
};

interface KitabPalette {
  bgFrom: string;
  bgVia: string;
  bgTo: string;
  spine: string;
  gold: string;
  goldSoft: string;
  ivory: string;
  mutedIvory: string;
  badgeBg: string;
  badgeText: string;
}

const PALETTES: Record<string, KitabPalette> = {
  emerald: {
    bgFrom: "#0b422f",
    bgVia: "#072d20",
    bgTo: "#041b13",
    spine: "#03150e",
    gold: "#e6c373",
    goldSoft: "rgba(230, 195, 115, 0.34)",
    ivory: "#fdf8eb",
    mutedIvory: "#e9dec4",
    badgeBg: "rgba(5, 29, 20, 0.85)",
    badgeText: "#f6dfa4",
  },
  navy: {
    bgFrom: "#122b4f",
    bgVia: "#0b1c36",
    bgTo: "#061122",
    spine: "#040c18",
    gold: "#e5c273",
    goldSoft: "rgba(229, 194, 115, 0.34)",
    ivory: "#f7f9fd",
    mutedIvory: "#d4dfef",
    badgeBg: "rgba(6, 17, 34, 0.85)",
    badgeText: "#f5df9f",
  },
  crimson: {
    bgFrom: "#561624",
    bgVia: "#390d17",
    bgTo: "#21060c",
    spine: "#170408",
    gold: "#ecc97a",
    goldSoft: "rgba(236, 201, 122, 0.35)",
    ivory: "#fdf6f0",
    mutedIvory: "#ecd5d9",
    badgeBg: "rgba(33, 6, 12, 0.86)",
    badgeText: "#f7e2a8",
  },
  umber: {
    bgFrom: "#442817",
    bgVia: "#2d190d",
    bgTo: "#1a0e07",
    spine: "#120904",
    gold: "#eac676",
    goldSoft: "rgba(234, 198, 118, 0.35)",
    ivory: "#fcf6eb",
    mutedIvory: "#e8d6be",
    badgeBg: "rgba(26, 14, 7, 0.86)",
    badgeText: "#f6dfa4",
  },
};

function resolvePalette(book: Book): KitabPalette {
  const key = (book.cover_palette || "").toLowerCase();
  if (key.includes("navy") || key.includes("blue") || key.includes("indigo")) return PALETTES.navy;
  if (key.includes("crimson") || key.includes("burgundy") || key.includes("rose") || key.includes("red")) {
    return PALETTES.crimson;
  }
  if (key.includes("umber") || key.includes("brown") || key.includes("amber") || key.includes("gold")) {
    return PALETTES.umber;
  }
  if (key.includes("emerald") || key.includes("green")) return PALETTES.emerald;

  const fan = (book.fan_slug || "").toLowerCase();
  if (fan.includes("hadits")) return PALETTES.navy;
  if (fan.includes("tafsir") || fan.includes("sirah") || fan.includes("tarikh")) return PALETTES.crimson;
  if (fan.includes("tasawuf") || fan.includes("akhlak") || fan.includes("nahwu")) return PALETTES.umber;
  return PALETTES.emerald;
}

function CornerRosette({
  x,
  y,
  color,
  size = 18,
}: {
  x: number;
  y: number;
  color: string;
  size?: number;
}) {
  return (
    <g transform={`translate(${x}, ${y})`} stroke={color} fill="none">
      <rect
        x={-size * 0.36}
        y={-size * 0.36}
        width={size * 0.72}
        height={size * 0.72}
        strokeWidth="1"
      />
      <rect
        x={-size * 0.36}
        y={-size * 0.36}
        width={size * 0.72}
        height={size * 0.72}
        transform="rotate(45)"
        strokeWidth="1"
      />
      <circle cx="0" cy="0" r={size * 0.14} fill={color} />
    </g>
  );
}

/** Kartu sampul kitab untuk Beranda, Katalog, Koleksi & Detail Kitab */
export function ProceduralBookCover({
  book,
  size = "md",
}: {
  book: Book;
  size?: "sm" | "md" | "lg";
}) {
  const uid = useId().replace(/:/g, "");
  const p = resolvePalette(book);
  const isSmall = size === "sm";
  const isLarge = size === "lg";

  return (
    <figure
      style={{
        background: `linear-gradient(155deg, ${p.bgFrom} 0%, ${p.bgVia} 52%, ${p.bgTo} 100%)`,
        borderColor: p.goldSoft,
        color: p.ivory,
      }}
      className={`m-0 aspect-[3/4] rounded-md border flex flex-col justify-between relative overflow-hidden select-none ${
        isSmall ? "p-2" : isLarge ? "p-4 w-44 sm:w-52 shadow-pop" : "p-3"
      }`}
    >
      {/* Pola geometris bintang 8-sudut halus */}
      <svg
        aria-hidden="true"
        viewBox="0 0 120 160"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-[0.14]"
      >
        <defs>
          <pattern id={`star-${uid}`} width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M12 1 L15 9 L23 12 L15 15 L12 23 L9 15 L1 12 L9 9 Z"
              fill="none"
              stroke={p.gold}
              strokeWidth="0.65"
            />
            <circle cx="12" cy="12" r="2.2" fill="none" stroke={p.gold} strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="120" height="160" fill={`url(#star-${uid})`} />
      </svg>

      {/* Efek punggung jilid kitab RTL di tepi kanan */}
      <div
        aria-hidden="true"
        style={{
          background: `linear-gradient(90deg, transparent, ${p.spine})`,
          borderLeft: `1px solid ${p.goldSoft}`,
        }}
        className="absolute inset-y-0 right-0 w-2.5 sm:w-3 pointer-events-none opacity-80"
      />

      {/* Bingkai emas ganda & garis kubah atas */}
      <div
        aria-hidden="true"
        style={{ borderColor: p.goldSoft }}
        className={`absolute pointer-events-none rounded-[4px] border ${
          isSmall ? "inset-1" : "inset-1.5"
        }`}
      >
        {!isSmall && (
          <>
            <span
              style={{ backgroundColor: p.gold }}
              className="w-1.5 h-1.5 rotate-45 absolute -top-[3.5px] -left-[3.5px]"
            />
            <span
              style={{ backgroundColor: p.gold }}
              className="w-1.5 h-1.5 rotate-45 absolute -top-[3.5px] -right-[3.5px]"
            />
            <span
              style={{ backgroundColor: p.gold }}
              className="w-1.5 h-1.5 rotate-45 absolute -bottom-[3.5px] -left-[3.5px]"
            />
            <span
              style={{ backgroundColor: p.gold }}
              className="w-1.5 h-1.5 rotate-45 absolute -bottom-[3.5px] -right-[3.5px]"
            />
          </>
        )}
      </div>

      {/* Lencana atas */}
      <div className="relative z-10 flex items-center justify-between gap-1 pr-1.5">
        <span
          style={{ backgroundColor: p.badgeBg, color: p.badgeText, borderColor: p.goldSoft }}
          className="px-2 py-0.5 rounded-pill border text-[10px] font-bold tracking-wide"
        >
          Gratis
        </span>
        {!isSmall && (
          <span
            style={{ backgroundColor: p.badgeBg, color: p.ivory, borderColor: p.goldSoft }}
            className="px-2 py-0.5 rounded-pill border text-[10px] font-semibold"
          >
            {FORMAT_LABELS[book.format_type] ?? "Teks"}
          </span>
        )}
      </div>

      {/* Plakat judul Arab berbingkai emas */}
      <div
        style={{
          borderColor: p.goldSoft,
          background: "rgba(0, 0, 0, 0.24)",
        }}
        className={`relative z-10 rounded-lg border text-center flex flex-col justify-center gap-1 mr-1 ${
          isSmall ? "p-1.5" : isLarge ? "p-3.5" : "p-2.5"
        }`}
      >
        {!isSmall && (
          <div className="flex items-center justify-center gap-1.5 opacity-85" aria-hidden="true">
            <span style={{ backgroundColor: p.gold }} className="h-px w-4" />
            <span style={{ backgroundColor: p.gold }} className="w-1.5 h-1.5 rotate-45" />
            <span style={{ backgroundColor: p.gold }} className="h-px w-4" />
          </div>
        )}
        <span
          lang="ar"
          dir="rtl"
          style={{ color: p.ivory }}
          className={`font-arabic-uthmanic leading-relaxed ${
            isSmall ? "text-sm line-clamp-2" : isLarge ? "text-2xl" : "text-lg line-clamp-2"
          }`}
        >
          {book.title_arabic}
        </span>
        {!isSmall && (
          <span style={{ color: p.gold }} className="text-[11px] font-semibold truncate">
            {book.fan_name}
          </span>
        )}
      </div>

      {/* Nama pengarang di bawah */}
      {!isSmall ? (
        <span
          style={{ color: p.mutedIvory }}
          className="relative z-10 text-[11px] font-medium truncate text-center pr-1"
        >
          {book.author_name}
        </span>
      ) : (
        <span aria-hidden="true" className="h-0.5" />
      )}
    </figure>
  );
}

function toArabicDigitsCover(num: number): string {
  const digits = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  return String(num)
    .split("")
    .map((ch) => (ch >= "0" && ch <= "9" ? digits[Number(ch)] : ch))
    .join("");
}

/** Lembar sampul penuh berornamen Islami di bagian awal kitab / tiap Jilid */
export function ReaderBookCover({
  book,
  totalSheets,
  volumeNumber,
  totalVolumes,
  isPrimaryHeading = true,
}: {
  book: Book;
  totalSheets: number;
  volumeNumber?: number;
  totalVolumes?: number;
  isPrimaryHeading?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const p = resolvePalette(book);
  const volTotal = Math.max(book.total_volumes || 1, totalVolumes || 1);
  const hasVolumes = volTotal > 1 && typeof volumeNumber === "number" && volumeNumber >= 1;
  const label = hasVolumes && volumeNumber !== 1 ? `Sampul Jilid ${volumeNumber}` : "Sampul kitab";
  const TitleTag = isPrimaryHeading ? "h1" : "h2";

  return (
    <section
      aria-label={label}
      style={{
        background: `radial-gradient(circle at 50% 28%, ${p.bgFrom} 0%, ${p.bgVia} 56%, ${p.bgTo} 100%)`,
        borderColor: p.goldSoft,
        color: p.ivory,
      }}
      className="relative overflow-hidden rounded-xl border p-5 sm:p-8 shadow-pop text-center"
    >
      {/* Pola kisi bintang Islami halus */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 420"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-[0.12]"
      >
        <defs>
          <pattern id={`lattice-${uid}`} width="48" height="48" patternUnits="userSpaceOnUse">
            <path
              d="M24 2 L30 18 L46 24 L30 30 L24 46 L18 30 L2 24 L18 18 Z"
              fill="none"
              stroke={p.gold}
              strokeWidth="0.9"
            />
            <circle cx="24" cy="24" r="6" fill="none" stroke={p.gold} strokeWidth="0.6" />
            <circle cx="0" cy="0" r="3" fill="none" stroke={p.gold} strokeWidth="0.5" />
            <circle cx="48" cy="0" r="3" fill="none" stroke={p.gold} strokeWidth="0.5" />
            <circle cx="0" cy="48" r="3" fill="none" stroke={p.gold} strokeWidth="0.5" />
            <circle cx="48" cy="48" r="3" fill="none" stroke={p.gold} strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="600" height="420" fill={`url(#lattice-${uid})`} />
      </svg>

      {/* Punggung jilid hardcover di tepi kanan (RTL) */}
      <div
        aria-hidden="true"
        style={{
          background: `linear-gradient(90deg, transparent, ${p.spine})`,
          borderLeft: `1px solid ${p.goldSoft}`,
        }}
        className="hidden sm:block absolute inset-y-0 right-0 w-5 pointer-events-none opacity-85"
      />

      {/* Bingkai ganda, kubah mihrab & 4 roset Rub-el-Hizb */}
      <div
        style={{
          borderColor: p.gold,
          background: "rgba(0, 0, 0, 0.22)",
        }}
        className="relative z-10 rounded-lg border border-opacity-60 px-4 py-7 sm:px-10 sm:py-9 mr-0 sm:mr-2 flex flex-col items-center gap-4"
      >
        {/* Bingkai ornamen SVG di sekeliling dalam kartu */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 400"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {/* Garis bingkai dalam */}
          <rect
            x="10"
            y="10"
            width="580"
            height="380"
            rx="6"
            fill="none"
            stroke={p.gold}
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          {/* Lengkungan kubah mihrab atas */}
          <path
            d="M 150 68 Q 225 18 300 10 Q 375 18 450 68"
            fill="none"
            stroke={p.gold}
            strokeOpacity="0.72"
            strokeWidth="1.4"
          />
          <path
            d="M 185 68 Q 242 32 300 24 Q 358 32 415 68"
            fill="none"
            stroke={p.gold}
            strokeOpacity="0.4"
            strokeWidth="1"
          />
          {/* Roset sudut Rub-el-Hizb */}
          <CornerRosette x={22} y={22} color={p.gold} size={18} />
          <CornerRosette x={578} y={22} color={p.gold} size={18} />
          <CornerRosette x={22} y={378} color={p.gold} size={18} />
          <CornerRosette x={578} y={378} color={p.gold} size={18} />
        </svg>

        {/* Tajuk puncak & Basmalah */}
        <div className="relative z-10 pt-2 flex flex-col items-center gap-2">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span style={{ backgroundColor: p.gold }} className="w-8 h-px opacity-75" />
            <span style={{ borderColor: p.gold }} className="w-2.5 h-2.5 rotate-45 border" />
            <span style={{ backgroundColor: p.gold }} className="w-8 h-px opacity-75" />
          </div>
          <p
            lang="ar"
            dir="rtl"
            style={{ color: p.gold }}
            className="font-arabic-uthmanic text-lg sm:text-xl m-0"
          >
            بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ
          </p>
        </div>

        {/* Kartus judul Arab utama + Medali Jilid */}
        <div
          style={{
            borderColor: p.goldSoft,
            background: "rgba(0, 0, 0, 0.28)",
          }}
          className="relative z-10 w-full max-w-lg rounded-xl border px-5 py-4 sm:px-7 sm:py-5 shadow-card flex flex-col items-center gap-3"
        >
          {hasVolumes && (
            <div
              style={{
                backgroundColor: p.badgeBg,
                borderColor: p.gold,
                color: p.gold,
              }}
              className="px-4 py-1 rounded-pill border inline-flex items-center gap-2 text-xs font-bold"
            >
              <span lang="ar" dir="rtl" className="font-arabic-uthmanic text-base leading-none">
                الجزء {toArabicDigitsCover(volumeNumber!)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Jilid {volumeNumber} dari {volTotal}
              </span>
            </div>
          )}
          <TitleTag
            lang="ar"
            dir="rtl"
            style={{ color: p.ivory }}
            className="font-arabic-uthmanic text-2xl sm:text-3xl font-bold m-0 leading-relaxed"
          >
            {book.title_arabic}
          </TitleTag>
        </div>

        {/* Pemisah berhias berlian + Pengarang */}
        <div className="relative z-10 flex items-center gap-2.5" aria-hidden="true">
          <span style={{ backgroundColor: p.gold }} className="w-12 sm:w-16 h-px opacity-70" />
          <span style={{ backgroundColor: p.gold }} className="w-2 h-2 rotate-45" />
          <span style={{ backgroundColor: p.gold }} className="w-12 sm:w-16 h-px opacity-70" />
        </div>

        <p style={{ color: p.mutedIvory }} className="relative z-10 text-sm sm:text-base font-semibold m-0">
          {book.author_name}
        </p>

        {/* Info fan & jilid */}
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-2 pt-1 text-xs font-semibold">
          <span
            style={{ backgroundColor: p.badgeBg, color: p.badgeText, borderColor: p.goldSoft }}
            className="px-3.5 py-1 rounded-pill border"
          >
            {book.fan_name}
          </span>
          <span
            style={{ backgroundColor: p.badgeBg, color: p.ivory, borderColor: p.goldSoft }}
            className="px-3.5 py-1 rounded-pill border tabular-nums"
          >
            {hasVolumes ? `Jilid ${volumeNumber} / ${volTotal}` : `${volTotal} Jilid`} · {totalSheets} Lembar
          </span>
        </div>

        <span
          style={{ color: p.gold }}
          className="relative z-10 pt-1 text-[11px] tracking-[0.18em] uppercase font-bold opacity-90"
        >
          Perpus Islam · Khazanah Turats Digital
        </span>
      </div>
    </section>
  );
}
