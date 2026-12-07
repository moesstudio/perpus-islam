import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, List, Search, Sparkles, X } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { PageJumpModal } from "../components/PageJumpModal";
import { StabiloDock, StabiloTool } from "../components/StabiloDock";
import { ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api, ApiError, Book, BookHighlight, BookPage, StabiloColor } from "../lib/api";

interface ChapterEntry {
  title: string;
  volume?: number;
  sheet: number;
  end_sheet?: number;
  page: number;
}

interface VolumeEntry {
  volume: number;
  label: string;
  start_sheet: number;
  end_sheet: number;
  chapter_count: number;
}

export function TextReaderPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, preferences, setGateBanner } = useApp();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [sheets, setSheets] = useState<BookPage[]>([]);
  const [totalSheets, setTotalSheets] = useState(1);
  const [currentSheet, setCurrentSheet] = useState(Number(searchParams.get("sheet")) || 1);
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [vocalized, setVocalized] = useState<Record<number, string>>({});
  const [translatingSheet, setTranslatingSheet] = useState<number | null>(null);
  const [vocalizingSheet, setVocalizingSheet] = useState<number | null>(null);
  const [sheetNotice, setSheetNotice] = useState<Record<number, { kind: "info" | "warn"; text: string }>>({});
  const [aiGateNotice, setAiGateNotice] = useState<string | null>(null);
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [copiedSheet, setCopiedSheet] = useState<number | null>(null);

  const [jumpOpen, setJumpOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [tocQuery, setTocQuery] = useState("");
  const [serverVolumes, setServerVolumes] = useState<VolumeEntry[]>([]);
  const [selectedVolume, setSelectedVolume] = useState<number | "all">("all");
  const [serverChapters, setServerChapters] = useState<ChapterEntry[] | null>(null);
  const [aiChapters, setAiChapters] = useState<ChapterEntry[] | null>(null);
  const [mappingAi, setMappingAi] = useState(false);
  const [mapNotice, setMapNotice] = useState<{ kind: "ok" | "pro"; text: string } | null>(null);
  const [dockOpen, setDockOpen] = useState(false);
  const [activeColor, setActiveColor] = useState<StabiloColor>("yellow");
  const [activeTool, setActiveTool] = useState<StabiloTool>("highlight");

  useEffect(() => {
    if (!user) {
      setGateBanner("Masuk atau buat akun terlebih dahulu untuk membuka pembaca kitab.");
      navigate("/profil");
      return;
    }
    if (!slug) return;
    setLoading(true);
    setError(null);
    setSelectedVolume("all");
    Promise.all([
      api.bookSheets(slug, Number(searchParams.get("sheet")) || undefined),
      api.highlights(slug, "text"),
    ])
      .then(([bookRes, hlRes]) => {
        setBook(bookRes.book);
        setSheets(bookRes.sheets);
        setTotalSheets(Math.max(1, bookRes.total_sheets || bookRes.sheets.length));
        setServerVolumes(bookRes.volumes || []);
        if (bookRes.chapters && bookRes.chapters.length > 0) {
          setServerChapters(bookRes.chapters);
        }
        setCurrentSheet(Number(searchParams.get("sheet")) || bookRes.current_sheet);
        setHighlights(hlRes.highlights);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat lembaran kitab."))
      .finally(() => setLoading(false));
  }, [slug, user?.id]);

  // Catat progres & aktivitas baca berkala setiap pindah lembar
  useEffect(() => {
    if (!book || !user) return;
    api
      .heartbeat({
        book_id: book.id,
        delta_seconds: 60,
        volume: 1,
        page: currentSheet,
        sheet: currentSheet,
      })
      .catch(() => {});
  }, [book?.id, currentSheet]);

  const scrollToSheet = async (target: number) => {
    const clamped = Math.max(1, Math.min(totalSheets, target));
    setCurrentSheet(clamped);
    if (sheets.some((s) => s.sheet_number === clamped)) {
      const el = document.getElementById(`sheet-${clamped}`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (!slug) return;
    setLoading(true);
    try {
      const res = await api.bookSheets(slug, clamped);
      setBook(res.book);
      setSheets(res.sheets);
      setTotalSheets(Math.max(1, res.total_sheets || res.sheets.length));
      if (res.volumes && res.volumes.length > 0) {
        setServerVolumes(res.volumes);
      }
      if (res.chapters && res.chapters.length > 0) {
        setServerChapters(res.chapters);
      }
      requestAnimationFrame(() => {
        document.getElementById(`sheet-${clamped}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat rentang lembar kitab.");
    } finally {
      setLoading(false);
    }
  };

  const handleTranslate = async (sheetNum: number) => {
    if (!slug) return;
    if (user && user.tier !== "pro" && user.role !== "super_admin") {
      setAiGateNotice("Terjemah & Harakat AI tersedia pada Paket Pro AI. Membaca kitab, daftar isi, Stabilo, dan salin rujukan tetap 100% gratis.");
      return;
    }
    setAiGateNotice(null);
    if (translations[sheetNum]) {
      setTranslations((prev) => {
        const copy = { ...prev };
        delete copy[sheetNum];
        return copy;
      });
      return;
    }
    setTranslatingSheet(sheetNum);
    setSheetNotice((prev) => {
      const copy = { ...prev };
      delete copy[sheetNum];
      return copy;
    });
    try {
      const res = await api.translateSheet(slug, sheetNum);
      setTranslations((prev) => ({ ...prev, [sheetNum]: res.translation_id }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal menerjemahkan lembar.";
      setSheetNotice((prev) => ({ ...prev, [sheetNum]: { kind: "warn", text: msg } }));
    } finally {
      setTranslatingSheet(null);
    }
  };

  const handleHarakat = async (sheetNum: number) => {
    if (!slug) return;
    if (user && user.tier !== "pro" && user.role !== "super_admin") {
      setAiGateNotice("Terjemah & Harakat AI tersedia pada Paket Pro AI. Membaca kitab, daftar isi, Stabilo, dan salin rujukan tetap 100% gratis.");
      return;
    }
    setAiGateNotice(null);
    if (vocalized[sheetNum]) {
      setVocalized((prev) => {
        const copy = { ...prev };
        delete copy[sheetNum];
        return copy;
      });
      return;
    }
    setVocalizingSheet(sheetNum);
    setSheetNotice((prev) => {
      const copy = { ...prev };
      delete copy[sheetNum];
      return copy;
    });
    try {
      const res = await api.harakatSheet(slug, sheetNum);
      setVocalized((prev) => ({ ...prev, [sheetNum]: res.content_with_harakat }));
      if (res.note) {
        setSheetNotice((prev) => ({ ...prev, [sheetNum]: { kind: "info", text: res.note! } }));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memberi harakat.";
      setSheetNotice((prev) => ({ ...prev, [sheetNum]: { kind: "warn", text: msg } }));
    } finally {
      setVocalizingSheet(null);
    }
  };

  const handleWordOrSentenceClick = async (sheetNum: number, sentenceIdx: number) => {
    if (!dockOpen || !slug) return;
    const existing = highlights.find(
      (h) =>
        h.page_or_sheet_number === sheetNum &&
        (h.selection_payload as { sentenceIdx?: number }).sentenceIdx === sentenceIdx
    );

    if (activeTool === "erase" && existing) {
      await api.deleteHighlight(existing.id);
      setHighlights((prev) => prev.filter((h) => h.id !== existing.id));
    } else if (activeTool === "highlight") {
      if (existing) {
        await api.deleteHighlight(existing.id);
      }
      const res = await api.createHighlight(slug, {
        reader_mode: "text",
        page_or_sheet_number: sheetNum,
        color: activeColor,
        selection_payload: { sentenceIdx },
      });
      setHighlights((prev) => [
        ...prev.filter((h) => h.id !== existing?.id),
        res.highlight,
      ]);
    }
  };

  const handleUndoHighlight = async () => {
    const last = highlights[highlights.length - 1];
    if (!last) return;
    await api.deleteHighlight(last.id);
    setHighlights((prev) => prev.slice(0, -1));
  };

  const copyIbaratWithCitation = async (page: BookPage) => {
    if (!book) return;
    const text = vocalized[page.sheet_number] || page.content_arabic_raw;
    const formatted = `${text}\n\n[${book.title_latin}, Juz ${page.volume_number}, Hlm ${page.page_number}]`;
    await navigator.clipboard.writeText(formatted);
    setCopiedSheet(page.sheet_number);
    setTimeout(() => setCopiedSheet(null), 1800);
  };

  useEffect(() => {
    if (!tocOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTocOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tocOpen]);

  const handleMapChapters = async () => {
    if (!slug) return;
    if (user && user.tier !== "pro" && user.role !== "super_admin") {
      setMapNotice({
        kind: "pro",
        text: "Pemetaan pasal AI tersedia untuk akun Pro.",
      });
      return;
    }
    setMappingAi(true);
    setMapNotice(null);
    try {
      const res = await api.mapChapters(slug);
      if (res.volumes && res.volumes.length > 0) {
        setServerVolumes(res.volumes);
      }
      setAiChapters(res.chapters);
      setMapNotice({ kind: "ok", text: "Pasal kitab berhasil dipetakan." });
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        setMapNotice({
          kind: "pro",
          text: "Pemetaan pasal AI tersedia untuk akun Pro.",
        });
      } else {
        setMapNotice({
          kind: "pro",
          text: e instanceof Error ? e.message : "Gagal memetakan pasal kitab.",
        });
      }
    } finally {
      setMappingAi(false);
    }
  };

  const chapterItems: ChapterEntry[] =
    aiChapters ||
    serverChapters ||
    sheets.map((s) => ({
      title: s.chapter_title || `Pasal Lembar ${s.sheet_number}`,
      volume: s.volume_number,
      sheet: s.sheet_number,
      page: s.page_number,
    }));

  const hasMultipleVolumes = serverVolumes.length > 1;
  const activeVolumeObj =
    selectedVolume !== "all"
      ? serverVolumes.find((v) => v.volume === selectedVolume) || null
      : null;

  const filteredChapters = chapterItems.filter((ch) => {
    if (selectedVolume !== "all" && (ch.volume || 1) !== selectedVolume) {
      return false;
    }
    const q = tocQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      ch.title.toLowerCase().includes(q) ||
      String(ch.sheet).includes(q) ||
      String(ch.page).includes(q)
    );
  });

  const fontClass =
    preferences.arabic_font_family === "amiri"
      ? "font-arabic-amiri"
      : preferences.arabic_font_family === "scheherazade"
      ? "font-arabic-scheherazade"
      : preferences.arabic_font_family === "naskh"
      ? "font-arabic-naskh"
      : "font-arabic-uthmanic";

  const fontSizeRem = (1.375 * (preferences.arabic_font_scale_pct / 100)).toFixed(3);
  const progressPct = totalSheets > 0 ? Math.min(100, Math.round((currentSheet / totalSheets) * 100)) : 0;

  return (
    <div className="min-h-dvh bg-bg text-text pb-28">
      <div className="sticky top-0 z-20 pt-3 px-4">
        <header className="liquid-glass max-w-3xl mx-auto h-14 px-4 rounded-xl flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(`/kitab/${slug}`)}
            aria-label="Kembali ke detail kitab"
            className="h-9 px-3 rounded-pill hover:bg-surface-subtle text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Kembali</span>
          </button>
          <span className="text-sm font-bold truncate">{book?.title_latin || "Pembaca Kitab"}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTocOpen(true)}
              aria-label="Daftar isi pasal"
              className="h-9 px-3 rounded-pill bg-surface border border-border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-surface-subtle"
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Daftar isi</span>
            </button>
            <button
              type="button"
              onClick={() => setJumpOpen(true)}
              className="h-9 px-3 rounded-pill bg-surface border border-border text-xs font-bold tabular-nums"
            >
              {currentSheet} / {totalSheets}
            </button>
          </div>
        </header>
      </div>

      <main className="max-w-3xl mx-auto px-4 pt-6 flex flex-col gap-6">
        {error && <ErrorBanner message={error} />}
        {aiGateNotice && (
          <div role="status" className="rounded-xl border border-border bg-gold-surface px-4 py-3 text-xs text-text flex flex-wrap items-center justify-between gap-2">
            <span>{aiGateNotice}</span>
            <Link to="/pro" className="font-bold text-accent whitespace-nowrap hover:underline">
              Lihat Paket Pro AI
            </Link>
          </div>
        )}
        {loading && <SkeletonGrid count={2} />}

        {dockOpen && (
          <div role="status" className="liquid-glass-strong rounded-xl px-4 py-2.5 text-xs font-semibold text-text text-center">
            Ketuk kalimat pada lembaran kitab untuk menandai dengan Stabilo atau pilih Hapus untuk membersihkan sorotan.
          </div>
        )}

        {!loading &&
          sheets.map((page) => {
            const arabicText =
              vocalized[page.sheet_number] ||
              (preferences.prefer_harakat && page.content_with_harakat_cached
                ? page.content_with_harakat_cached
                : page.content_arabic_raw);
            const sentences = arabicText.split("،").filter((s) => s.trim().length > 0);

            return (
              <article
                id={`sheet-${page.sheet_number}`}
                key={page.id}
                onMouseEnter={() => setCurrentSheet(page.sheet_number)}
                className="bg-paper-reader border border-border rounded-xl p-6 sm:p-8 shadow-card flex flex-col gap-5"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-border text-xs text-muted font-arabic-uthmanic">
                  <span lang="ar" dir="rtl">{page.chapter_title}</span>
                  <span lang="ar" dir="rtl">{book?.title_arabic}</span>
                </div>

                <p
                  lang="ar"
                  dir="rtl"
                  style={{ fontSize: `${fontSizeRem}rem`, lineHeight: 2.2 }}
                  className={`${fontClass} text-text m-0 text-right`}
                >
                  {sentences.map((seg, idx) => {
                    const hl = highlights.find(
                      (h) =>
                        h.page_or_sheet_number === page.sheet_number &&
                        (h.selection_payload as { sentenceIdx?: number }).sentenceIdx === idx
                    );
                    const colorCls = hl ? `stabilo-${hl.color}` : "";
                    return (
                      <span
                        key={idx}
                        onClick={() => handleWordOrSentenceClick(page.sheet_number, idx)}
                        className={`${colorCls} ${dockOpen ? "cursor-pointer rounded-sm px-0.5" : ""}`}
                      >
                        {seg}
                        {idx < sentences.length - 1 ? "،" : ""}
                      </span>
                    );
                  })}
                </p>

                {translations[page.sheet_number] && (
                  <div className="bg-surface border border-border rounded-lg p-4 text-sm text-text leading-relaxed">
                    {translations[page.sheet_number]}
                  </div>
                )}

                {sheetNotice[page.sheet_number] && (
                  <div
                    role="status"
                    className={`rounded-lg border px-4 py-3 text-xs leading-relaxed flex flex-wrap items-center justify-between gap-2 ${
                      sheetNotice[page.sheet_number].kind === "warn"
                        ? "border-border bg-gold-surface text-text"
                        : "border-border bg-surface text-muted"
                    }`}
                  >
                    <span>{sheetNotice[page.sheet_number].text}</span>
                    {sheetNotice[page.sheet_number].text.includes("/admin") &&
                      user?.role === "super_admin" && (
                        <Link to="/admin" className="font-bold text-accent whitespace-nowrap hover:underline">
                          Buka Pengaturan AI (/admin)
                        </Link>
                      )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={translatingSheet === page.sheet_number}
                      onClick={() => handleTranslate(page.sheet_number)}
                      className="h-9 px-3.5 rounded-pill border border-border bg-surface text-xs font-semibold text-text hover:bg-surface-subtle disabled:opacity-60"
                    >
                      {translatingSheet === page.sheet_number
                        ? "Menerjemahkan..."
                        : translations[page.sheet_number]
                        ? "Sembunyikan terjemah"
                        : "Terjemahkan"}
                    </button>
                    <button
                      type="button"
                      disabled={vocalizingSheet === page.sheet_number}
                      onClick={() => handleHarakat(page.sheet_number)}
                      className="h-9 px-3.5 rounded-pill border border-border bg-surface text-xs font-semibold text-text hover:bg-surface-subtle disabled:opacity-60"
                    >
                      {vocalizingSheet === page.sheet_number
                        ? "Memberi harakat..."
                        : vocalized[page.sheet_number]
                        ? "Teks asli"
                        : "Beri harakat"}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyIbaratWithCitation(page)}
                      className="h-9 px-3.5 rounded-pill border border-border bg-surface text-xs font-semibold text-text inline-flex items-center gap-1.5 hover:bg-surface-subtle"
                    >
                      {copiedSheet === page.sheet_number ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSheet === page.sheet_number ? "Tersalin" : "Salin rujukan"}</span>
                    </button>
                  </div>

                  <span className="text-xs text-muted tabular-nums">
                    Jilid {page.volume_number} · Hlm {page.page_number} · Lembar {page.sheet_number}
                  </span>
                </div>
              </article>
            );
          })}

        {!loading && totalSheets > sheets.length && sheets.length > 0 && (
          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={sheets[0].sheet_number <= 1}
              onClick={() => scrollToSheet(Math.max(1, sheets[0].sheet_number - sheets.length))}
              className="h-10 px-4 rounded-pill bg-surface border border-border-input text-xs font-semibold text-text disabled:opacity-40 hover:bg-surface-subtle"
            >
              ← Lembar sebelumnya
            </button>
            <span className="text-xs text-muted tabular-nums">
              Menampilkan lembar {sheets[0].sheet_number}–{sheets[sheets.length - 1].sheet_number} dari {totalSheets}
            </span>
            <button
              type="button"
              disabled={sheets[sheets.length - 1].sheet_number >= totalSheets}
              onClick={() => scrollToSheet(Math.min(totalSheets, sheets[sheets.length - 1].sheet_number + 1))}
              className="h-10 px-4 rounded-pill bg-accent text-on-accent text-xs font-semibold disabled:opacity-40"
            >
              Lembar berikutnya →
            </button>
          </div>
        )}
      </main>

      <div className="fixed bottom-0 inset-x-0 h-1 bg-surface-subtle z-30" aria-hidden="true">
        <div style={{ width: `${progressPct}%` }} className="h-full bg-accent transition-transform" />
      </div>

      <StabiloDock
        open={dockOpen}
        onToggleOpen={setDockOpen}
        activeColor={activeColor}
        onSelectColor={setActiveColor}
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        canUndo={highlights.length > 0}
        onUndo={handleUndoHighlight}
      />

      <PageJumpModal
        open={jumpOpen}
        title="Pergi ke lembar"
        max={totalSheets}
        current={currentSheet}
        onJump={scrollToSheet}
        onClose={() => setJumpOpen(false)}
      />

      {tocOpen && (
        <div
          className="fixed inset-0 z-[60] bg-text/30 flex justify-end"
          onClick={() => setTocOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Daftar isi pasal"
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-strong w-full max-w-md h-full bg-surface text-text border-l border-border shadow-floating flex flex-col"
          >
            <div className="p-4 border-b border-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-text m-0 truncate">Daftar isi pasal</h2>
                <p className="text-xs text-muted m-0 truncate">{book?.title_latin}</p>
              </div>
              <button
                type="button"
                aria-label="Tutup daftar isi"
                onClick={() => setTocOpen(false)}
                className="w-9 h-9 rounded-pill hover:bg-surface-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {hasMultipleVolumes && (
              <div className="px-4 py-3 border-b border-border bg-surface-subtle flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-text">Pilih Jilid ({serverVolumes.length} jilid)</span>
                  {activeVolumeObj && (
                    <button
                      type="button"
                      onClick={() => {
                        scrollToSheet(activeVolumeObj.start_sheet);
                        setTocOpen(false);
                      }}
                      className="font-bold text-accent hover:underline"
                    >
                      Buka awal {activeVolumeObj.label} (Lembar {activeVolumeObj.start_sheet}) →
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedVolume("all")}
                    className={`h-8 px-3 rounded-pill text-xs font-semibold shrink-0 border ${
                      selectedVolume === "all"
                        ? "bg-accent text-on-accent border-accent"
                        : "bg-surface text-text border-border hover:bg-surface-subtle"
                    }`}
                  >
                    Semua
                  </button>
                  {serverVolumes.map((vol) => (
                    <button
                      key={vol.volume}
                      type="button"
                      onClick={() => setSelectedVolume(vol.volume)}
                      className={`h-8 px-3 rounded-pill text-xs font-semibold shrink-0 border ${
                        selectedVolume === vol.volume
                          ? "bg-accent text-on-accent border-accent"
                          : "bg-surface text-text border-border hover:bg-surface-subtle"
                      }`}
                    >
                      {vol.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="p-4 border-b border-border">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={tocQuery}
                  onChange={(e) => setTocQuery(e.target.value)}
                  placeholder="Cari pasal atau nomor lembar..."
                  aria-label="Cari pasal"
                  className="w-full h-10 pl-10 pr-3 rounded-pill border border-border-input bg-surface text-sm text-text placeholder:text-muted"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
              {filteredChapters.length === 0 ? (
                <p className="text-sm text-muted text-center py-8 m-0">
                  Tidak ada pasal yang cocok dengan pencarian Anda.
                </p>
              ) : (
                filteredChapters.map((ch) => {
                  const endSheet = ch.end_sheet && ch.end_sheet > ch.sheet ? ch.end_sheet : ch.sheet;
                  const active = currentSheet >= ch.sheet && currentSheet <= endSheet;
                  const hasArabic = /[\u0600-\u06FF]/.test(ch.title);
                  const sheetRange = endSheet > ch.sheet ? `${ch.sheet}–${endSheet}` : `${ch.sheet}`;
                  return (
                    <button
                      key={`${ch.sheet}-${ch.title}`}
                      type="button"
                      onClick={() => {
                        scrollToSheet(ch.sheet);
                        setTocOpen(false);
                      }}
                      className={`w-full text-left rounded-lg border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                        active
                          ? "bg-accent/10 border-accent text-text"
                          : "bg-surface border-border hover:bg-surface-subtle text-text"
                      }`}
                    >
                      <span
                        lang={hasArabic ? "ar" : "id"}
                        dir={hasArabic ? "rtl" : "ltr"}
                        className={`${
                          hasArabic ? "font-arabic-uthmanic text-base text-right" : "text-sm text-left"
                        } font-semibold flex-1 leading-snug`}
                      >
                        {ch.title}
                      </span>
                      <span className="text-xs font-semibold text-muted tabular-nums shrink-0">
                        {hasMultipleVolumes ? `Jilid ${ch.volume || 1} · ` : ""}
                        Lembar {sheetRange}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-4 border-t border-border flex flex-col gap-2.5 bg-surface">
              {mapNotice && (
                <div
                  role="status"
                  className="rounded-lg border border-border bg-surface-subtle px-3 py-2 text-xs text-text flex items-center justify-between gap-2"
                >
                  <span>{mapNotice.text}</span>
                  {mapNotice.kind === "pro" && (
                    <Link
                      to="/pro"
                      onClick={() => setTocOpen(false)}
                      className="font-bold text-accent whitespace-nowrap hover:underline"
                    >
                      Lihat paket Pro
                    </Link>
                  )}
                </div>
              )}
              <button
                type="button"
                disabled={mappingAi}
                onClick={handleMapChapters}
                className="h-10 w-full rounded-pill bg-accent text-on-accent text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{mappingAi ? "Memetakan pasal..." : "Petakan pasal dengan AI"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
