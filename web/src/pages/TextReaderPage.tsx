import { Fragment, PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  List,
  Moon,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Type,
  X,
} from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { PageJumpModal } from "../components/PageJumpModal";
import { ReaderBookCover } from "../components/ProceduralBookCover";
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

function toArabicNumerals(num: number): string {
  const digits = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  return String(num)
    .split("")
    .map((ch) => (ch >= "0" && ch <= "9" ? digits[Number(ch)] : ch))
    .join("");
}

function normalizeArabicForSearch(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .trim();
}

function sanitizeArabicText(raw: string): string {
  const cleanLines = raw
    .replace(/<span[^>]*class=["']?matn-hr["']?[^>]*>[\s\S]*?<\/span>/gi, "\n\n")
    .replace(/<hr\s*\/?>/gi, "\n\n")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<div[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|\u00a0/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line === "" || !/^[.\s·•\-_=]+$/.test(line));

  const paragraphs: string[] = [];
  let buf = "";

  for (const line of cleanLines) {
    if (!line) {
      if (buf) {
        paragraphs.push(buf);
        buf = "";
      }
      continue;
    }

    const isHeadingOrMeta =
      line.startsWith("[") ||
      line.startsWith("المؤلف:") ||
      line.startsWith("الناشر:") ||
      line.startsWith("الطبعة:") ||
      line.startsWith("باب ") ||
      line.startsWith("فصل ") ||
      line.startsWith("كتاب ") ||
      line.startsWith("مسألة ") ||
      line.startsWith("تنبيه") ||
      line.startsWith("فرع ") ||
      line.startsWith("تتمة") ||
      line.startsWith("خاتمة");

    if (isHeadingOrMeta && buf) {
      paragraphs.push(buf);
      buf = "";
    }

    buf = buf ? `${buf} ${line}` : line;

    const endsParagraph =
      line.endsWith(".") ||
      line.endsWith(":") ||
      line.endsWith("؟") ||
      line.endsWith("!") ||
      line.endsWith("]") ||
      line.endsWith("اه") ||
      line.endsWith("اهـ") ||
      line.startsWith("المؤلف:") ||
      line.startsWith("الناشر:") ||
      line.startsWith("الطبعة:");

    if (endsParagraph) {
      paragraphs.push(buf);
      buf = "";
    }
  }
  if (buf) paragraphs.push(buf);

  return paragraphs.join("\n").trim();
}

interface DisplaySegment {
  sheetNumber: number;
  text: string;
  sentenceIdx: number;
  trailingComma: boolean;
  wordStartIdx: number;
}

function tokenizeSegmentWords(
  text: string
): { token: string; isWord: boolean; localIdx: number }[] {
  const parts = text.split(/(\s+)/);
  let wordCounter = 0;
  const out: { token: string; isWord: boolean; localIdx: number }[] = [];
  for (const token of parts) {
    if (!token) continue;
    if (/^\s+$/.test(token)) {
      out.push({ token, isWord: false, localIdx: -1 });
    } else {
      out.push({ token, isWord: true, localIdx: wordCounter++ });
    }
  }
  return out;
}

interface DisplayPage {
  page: BookPage;
  endSheetNumber: number;
  partIndex: number;
  partTotal: number;
  isPrimaryAnchor: boolean;
  segments: DisplaySegment[];
}

function visibleArabicLength(text: string): number {
  return text.replace(/[\u064B-\u065F\u0670\u0640]/g, "").length;
}

function splitLongSegment(
  sheetNumber: number,
  text: string,
  sentenceIdx: number,
  hasCommaAfter: boolean,
  maxVisibleChars: number
): DisplaySegment[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return [{ sheetNumber, text, sentenceIdx, trailingComma: hasCommaAfter, wordStartIdx: 0 }];
  }
  const out: DisplaySegment[] = [];
  let buf = "";
  let bufVis = 0;
  for (const w of words) {
    const wVis = visibleArabicLength(w);
    if (buf && bufVis + 1 + wVis > maxVisibleChars) {
      out.push({ sheetNumber, text: buf, sentenceIdx, trailingComma: false, wordStartIdx: 0 });
      buf = w;
      bufVis = wVis;
    } else {
      buf = buf ? `${buf} ${w}` : w;
      bufVis = bufVis ? bufVis + 1 + wVis : wVis;
    }
  }
  if (buf) {
    out.push({ sheetNumber, text: buf, sentenceIdx, trailingComma: hasCommaAfter, wordStartIdx: 0 });
  }
  return out;
}

function paginateSheetsIntoDisplayPages(
  sheets: BookPage[],
  getArabicText: (p: BookPage) => string,
  volumeStartSheets: Map<number, number>,
  chapterHeadingBySheet: Map<number, string>,
  targetChars: number,
  charsPerLine: number,
  bannerLines = 2.2
): DisplayPage[] {
  if (sheets.length === 0) return [];

  // Kelompokkan lembar berurutan dalam Jilid & Bab yang sama agar mengalir penuh seukuran 1 layar
  const runs: BookPage[][] = [];
  let currRun: BookPage[] = [];
  for (let i = 0; i < sheets.length; i++) {
    const s = sheets[i];
    const startsNew =
      i === 0 || volumeStartSheets.has(s.sheet_number) || chapterHeadingBySheet.has(s.sheet_number);
    if (startsNew && currRun.length > 0) {
      runs.push(currRun);
      currRun = [s];
    } else {
      currRun.push(s);
    }
  }
  if (currRun.length > 0) runs.push(currRun);

  const segmentCost = (seg: DisplaySegment): number => {
    const nlCount = (seg.text.match(/\n/g) || []).length;
    return (
      visibleArabicLength(seg.text) +
      (seg.trailingComma ? 1 : 0) +
      nlCount * Math.round(charsPerLine * 0.55)
    );
  };

  const segmentChunkLimit = Math.max(160, Math.round(targetChars * 0.35));
  const out: DisplayPage[] = [];
  const seenAnchors = new Set<number>();

  for (const run of runs) {
    const runSegments: DisplaySegment[] = [];
    for (const p of run) {
      const arabicText = getArabicText(p);
      const rawSentences = arabicText.split("،").filter((s) => s.trim().length > 0);
      let sheetWordIdx = 0;
      rawSentences.forEach((seg, idx) => {
        const hasCommaAfter = idx < rawSentences.length - 1;
        const chunks =
          visibleArabicLength(seg) <= segmentChunkLimit
            ? [
                {
                  sheetNumber: p.sheet_number,
                  text: seg,
                  sentenceIdx: idx,
                  trailingComma: hasCommaAfter,
                  wordStartIdx: 0,
                },
              ]
            : splitLongSegment(p.sheet_number, seg, idx, hasCommaAfter, segmentChunkLimit);
        for (const ch of chunks) {
          const wordCount = ch.text.split(/\s+/).filter(Boolean).length;
          runSegments.push({ ...ch, wordStartIdx: sheetWordIdx });
          sheetWordIdx += wordCount;
        }
      });
    }

    if (runSegments.length === 0) {
      const firstPage = run[0];
      const anchor = !seenAnchors.has(firstPage.sheet_number);
      seenAnchors.add(firstPage.sheet_number);
      out.push({
        page: firstPage,
        endSheetNumber: run[run.length - 1].sheet_number,
        partIndex: 0,
        partTotal: 1,
        isPrimaryAnchor: anchor,
        segments: [],
      });
      continue;
    }

    const hasFirstChapterBanner = chapterHeadingBySheet.has(run[0].sheet_number);
    const firstPageCap = hasFirstChapterBanner
      ? Math.max(260, targetChars - Math.round(charsPerLine * bannerLines))
      : targetChars;

    const totalCost = runSegments.reduce((sum, seg) => sum + segmentCost(seg), 0);

    const buckets: DisplaySegment[][] = [];
    if (totalCost <= Math.round(firstPageCap * 1.12)) {
      buckets.push(runSegments);
    } else {
      let currBucket: DisplaySegment[] = [];
      let currCost = 0;
      for (const seg of runSegments) {
        const cost = segmentCost(seg);
        const cap = buckets.length === 0 ? firstPageCap : targetChars;
        if (currBucket.length > 0 && currCost + cost > cap) {
          buckets.push(currBucket);
          currBucket = [seg];
          currCost = cost;
        } else {
          currBucket.push(seg);
          currCost += cost;
        }
      }
      if (currBucket.length > 0) buckets.push(currBucket);

      // Jika halaman terakhir run terlalu pendek (< 32% target), ratakan dua halaman terakhir
      if (buckets.length >= 2) {
        const last = buckets[buckets.length - 1];
        const lastCost = last.reduce((s, x) => s + segmentCost(x), 0);
        if (lastCost < targetChars * 0.32) {
          const combined = [...buckets[buckets.length - 2], ...last];
          const combinedCost = combined.reduce((s, x) => s + segmentCost(x), 0);
          const prevCap = buckets.length === 2 ? firstPageCap : targetChars;
          if (combinedCost <= prevCap * 1.1) {
            buckets.pop();
            buckets[buckets.length - 1] = combined;
          } else {
            const half = Math.ceil(combinedCost / 2);
            const b1: DisplaySegment[] = [];
            const b2: DisplaySegment[] = [];
            let b1Cost = 0;
            for (const seg of combined) {
              if (b1.length > 0 && b1Cost >= half) {
                b2.push(seg);
              } else {
                b1.push(seg);
                b1Cost += segmentCost(seg);
              }
            }
            if (b2.length > 0) {
              buckets[buckets.length - 2] = b1;
              buckets[buckets.length - 1] = b2;
            }
          }
        }
      }
    }

    buckets.forEach((segments, idx) => {
      const startSn = segments[0]?.sheetNumber ?? run[0].sheet_number;
      const endSn = segments[segments.length - 1]?.sheetNumber ?? startSn;
      const startPage = run.find((p) => p.sheet_number === startSn) || run[0];
      const anchor = !seenAnchors.has(startPage.sheet_number);
      seenAnchors.add(startPage.sheet_number);
      out.push({
        page: startPage,
        endSheetNumber: endSn,
        partIndex: idx,
        partTotal: buckets.length,
        isPrimaryAnchor: anchor,
        segments,
      });
    });
  }

  return out;
}

export function TextReaderPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, preferences, theme, toggleTheme, updatePreferences, setGateBanner } = useApp();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [sheets, setSheets] = useState<BookPage[]>([]);
  const [totalSheets, setTotalSheets] = useState(1);
  const [currentSheet, setCurrentSheet] = useState(Number(searchParams.get("sheet")) || 1);
  const [savedSheet, setSavedSheet] = useState<number | null>(null);
  const [savedVolume, setSavedVolume] = useState<number>(1);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [savingProgress, setSavingProgress] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [resumedBanner, setResumedBanner] = useState<number | null>(null);

  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [translationSources, setTranslationSources] = useState<Record<number, string>>({});
  const [vocalized, setVocalized] = useState<Record<number, string>>({});
  const [translatingSheet, setTranslatingSheet] = useState<number | null>(null);
  const [vocalizingSheet, setVocalizingSheet] = useState<number | null>(null);
  const [sheetNotice, setSheetNotice] = useState<Record<number, { kind: "info" | "warn"; text: string }>>({});
  const [aiGateNotice, setAiGateNotice] = useState<string | null>(null);
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [draftStroke, setDraftStroke] = useState<{
    sheetNumber: number;
    mode: "highlight" | "erase";
    color: StabiloColor;
    words: Set<number>;
  } | null>(null);
  const strokeRef = useRef<{
    active: boolean;
    mode: "highlight" | "erase";
    sheetNumber: number;
    color: StabiloColor;
    words: Set<number>;
    touchedSentences: Set<number>;
    lastWordIdx: number;
    firstSentenceIdx: number;
  }>({
    active: false,
    mode: "highlight",
    sheetNumber: 1,
    color: "yellow",
    words: new Set(),
    touchedSentences: new Set(),
    lastWordIdx: -1,
    firstSentenceIdx: 0,
  });
  const finalizeStrokeRef = useRef<(s: typeof strokeRef.current) => void>(() => {});
  const [copiedSheet, setCopiedSheet] = useState<number | null>(null);

  const [jumpOpen, setJumpOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [splitTranslation, setSplitTranslation] = useState(false);
  const [spreadMode, setSpreadMode] = useState<"single" | "spread">(() => {
    try {
      return localStorage.getItem("perpus_reader_spread") === "spread" ? "spread" : "single";
    } catch {
      return "single";
    }
  });
  const [activeSpreadIdx, setActiveSpreadIdx] = useState(0);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() =>
    typeof window !== "undefined"
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1024, h: 780 }
  );

  useEffect(() => {
    const onResize = () =>
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);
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

  const [searchOpen, setSearchOpen] = useState(false);
  const [ibaratQuery, setIbaratQuery] = useState("");
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [showTopBar, setShowTopBar] = useState(true);
  const lastScrollY = useRef(0);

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
    const paramSheet = Number(searchParams.get("sheet")) || undefined;

    Promise.all([
      api.bookSheets(slug, paramSheet),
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
        const resolvedSheet = paramSheet || bookRes.current_sheet || 1;
        setCurrentSheet(resolvedSheet);
        if (bookRes.saved_sheet && bookRes.saved_sheet > 1) {
          setSavedSheet(bookRes.saved_sheet);
          const matched = bookRes.sheets.find((s) => s.sheet_number === bookRes.saved_sheet);
          if (matched) setSavedVolume(matched.volume_number || 1);
        } else {
          setSavedSheet(null);
        }
        setIsBookmarked(Boolean(bookRes.is_bookmarked));
        if (resolvedSheet > 1) {
          setResumedBanner(resolvedSheet);
        }
        setHighlights(hlRes.highlights);

        const activeMeta = bookRes.sheets.find((s) => s.sheet_number === resolvedSheet);
        if (resolvedSheet > 1) {
          try {
            localStorage.setItem(
              `perpus_last_read_${slug}`,
              JSON.stringify({
                last_sheet: resolvedSheet,
                last_page: activeMeta?.page_number || resolvedSheet,
                last_volume: activeMeta?.volume_number || 1,
                updated_at: Date.now(),
              })
            );
          } catch {
            // Abaikan error penyimpanan lokal
          }
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat lembaran kitab."))
      .finally(() => setLoading(false));
  }, [slug, user?.id]);

  // Auto-hide top bar saat scroll turun, tampilkan kembali saat scroll naik
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (tocOpen || settingsOpen || jumpOpen || searchOpen || dockOpen) {
        setShowTopBar(true);
        lastScrollY.current = y;
        return;
      }
      if (y < 72) {
        setShowTopBar(true);
      } else if (y > lastScrollY.current + 12) {
        setShowTopBar(false);
      } else if (y < lastScrollY.current - 12) {
        setShowTopBar(true);
      }
      lastScrollY.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [tocOpen, settingsOpen, jumpOpen, searchOpen, dockOpen]);

  // Sinkronkan currentSheet saat scroll menyentuh kartu lembar
  useEffect(() => {
    if (loading || sheets.length === 0 || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestSheet: number | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const attr = entry.target.getAttribute("data-sheet-number");
          const num = attr ? Number(attr) : NaN;
          if (!Number.isNaN(num) && entry.intersectionRatio >= bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestSheet = num;
          }
        }
        if (bestSheet !== null) {
          setCurrentSheet(bestSheet);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.1, 0.35, 0.65] }
    );
    const cards = document.querySelectorAll("[data-sheet-number]");
    cards.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [loading, sheets]);

  const activePageMeta = useMemo(
    () => sheets.find((s) => s.sheet_number === currentSheet) || sheets[0] || null,
    [sheets, currentSheet]
  );

  // Catat progres & aktivitas baca berkala setiap pindah lembar (terdebounce)
  useEffect(() => {
    if (!book || !user || !slug) return;
    const vol = activePageMeta?.volume_number || 1;
    const pageNum = activePageMeta?.page_number || currentSheet;

    try {
      localStorage.setItem(
        `perpus_last_read_${slug}`,
        JSON.stringify({
          last_sheet: currentSheet,
          last_page: pageNum,
          last_volume: vol,
          updated_at: Date.now(),
        })
      );
    } catch {
      // Abaikan error penyimpanan lokal
    }

    const timer = window.setTimeout(() => {
      api
        .heartbeat({
          book_id: book.id,
          delta_seconds: 60,
          volume: vol,
          page: pageNum,
          sheet: currentSheet,
        })
        .catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [book?.id, currentSheet, activePageMeta?.volume_number, activePageMeta?.page_number, user?.id, slug]);

  const handleSaveLastRead = async (targetPage?: BookPage) => {
    if (!book || !slug) return;
    const sheetNum = targetPage?.sheet_number || currentSheet;
    const volNum = targetPage?.volume_number || activePageMeta?.volume_number || 1;
    const pageNum = targetPage?.page_number || activePageMeta?.page_number || sheetNum;

    setSavingProgress(true);
    try {
      await Promise.all([
        api.saveCollection(book.id, {
          last_volume: volNum,
          last_page: sheetNum,
          last_sheet: sheetNum,
        }),
        api.heartbeat({
          book_id: book.id,
          delta_seconds: 15,
          volume: volNum,
          page: pageNum,
          sheet: sheetNum,
        }),
      ]);
      try {
        localStorage.setItem(
          `perpus_last_read_${slug}`,
          JSON.stringify({
            last_sheet: sheetNum,
            last_page: pageNum,
            last_volume: volNum,
            updated_at: Date.now(),
          })
        );
      } catch {
        // Abaikan error penyimpanan lokal
      }
      setSavedSheet(sheetNum);
      setSavedVolume(volNum);
      setIsBookmarked(true);
      setSaveToast(`Terakhir baca disimpan: Jilid ${volNum} · Lembar ${sheetNum}`);
      window.setTimeout(() => setSaveToast(null), 3200);
    } catch (e) {
      setSaveToast(e instanceof Error ? e.message : "Gagal menyimpan posisi baca.");
    } finally {
      setSavingProgress(false);
    }
  };

  const scrollToSheet = async (target: number) => {
    const clamped = Math.max(1, Math.min(totalSheets, target));
    setCurrentSheet(clamped);
    if (sheets.some((s) => s.sheet_number === clamped)) {
      if (spreadMode === "spread") {
        const foundIdx = spreadGroups.findIndex((grp) =>
          grp.some((dp) => dp.page.sheet_number <= clamped && dp.endSheetNumber >= clamped)
        );
        if (foundIdx >= 0) setActiveSpreadIdx(foundIdx);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        const directEl = document.getElementById(`sheet-${clamped}`);
        if (directEl) {
          directEl.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          const containing = displayPages.find(
            (dp) => dp.page.sheet_number <= clamped && dp.endSheetNumber >= clamped
          );
          if (containing) {
            document
              .getElementById(
                containing.isPrimaryAnchor
                  ? `sheet-${containing.page.sheet_number}`
                  : `sheet-${containing.page.sheet_number}-p${containing.partIndex + 1}`
              )
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
      }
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
        if (spreadMode !== "spread") {
          document.getElementById(`sheet-${clamped}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat rentang lembar kitab.");
    } finally {
      setLoading(false);
    }
  };

  const toggleSpreadMode = (next?: "single" | "spread") => {
    setSpreadMode((prev) => {
      const val = next ?? (prev === "spread" ? "single" : "spread");
      try {
        localStorage.setItem("perpus_reader_spread", val);
      } catch {
        // Abaikan error penyimpanan lokal
      }
      return val;
    });
  };

  const handleTranslate = async (sheetNum: number) => {
    if (!slug) return;
    if (translations[sheetNum]) {
      setTranslations((prev) => {
        const copy = { ...prev };
        delete copy[sheetNum];
        return copy;
      });
      return;
    }

    const pageObj = sheets.find((s) => s.sheet_number === sheetNum);
    if (pageObj?.db_has_translation && pageObj.translation_id_cached) {
      setAiGateNotice(null);
      setTranslations((prev) => ({ ...prev, [sheetNum]: pageObj.translation_id_cached }));
      setTranslationSources((prev) => ({ ...prev, [sheetNum]: "database" }));
      return;
    }

    if (user && user.tier !== "pro" && user.role !== "super_admin") {
      setAiGateNotice("Terjemah & Harakat AI tersedia pada Paket Pro AI. Membaca kitab, daftar isi, Stabilo, simpan terakhir baca, dan salin rujukan tetap 100% gratis.");
      return;
    }
    setAiGateNotice(null);
    setTranslatingSheet(sheetNum);
    setSheetNotice((prev) => {
      const copy = { ...prev };
      delete copy[sheetNum];
      return copy;
    });
    try {
      const res = await api.translateSheet(slug, sheetNum);
      setTranslations((prev) => ({ ...prev, [sheetNum]: res.translation_id }));
      setTranslationSources((prev) => ({ ...prev, [sheetNum]: "llm" }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal menerjemahkan lembar.";
      setSheetNotice((prev) => ({ ...prev, [sheetNum]: { kind: "warn", text: msg } }));
    } finally {
      setTranslatingSheet(null);
    }
  };

  const handleHarakat = async (sheetNum: number) => {
    if (!slug) return;
    if (vocalized[sheetNum]) {
      setVocalized((prev) => {
        const copy = { ...prev };
        delete copy[sheetNum];
        return copy;
      });
      return;
    }

    const pageObj = sheets.find((s) => s.sheet_number === sheetNum);
    if (pageObj?.db_has_harakat && pageObj.content_with_harakat_cached) {
      setAiGateNotice(null);
      setVocalized((prev) => ({ ...prev, [sheetNum]: pageObj.content_with_harakat_cached }));
      setSheetNotice((prev) => ({
        ...prev,
        [sheetNum]: { kind: "info", text: "Harakat dimuat instan dari database Perpus Islam." },
      }));
      return;
    }

    if (user && user.tier !== "pro" && user.role !== "super_admin") {
      setAiGateNotice("Terjemah & Harakat AI tersedia pada Paket Pro AI. Membaca kitab, daftar isi, Stabilo, simpan terakhir baca, dan salin rujukan tetap 100% gratis.");
      return;
    }
    setAiGateNotice(null);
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

  const { highlightByWord, highlightBySentence } = useMemo(() => {
    const byWord = new Map<string, BookHighlight>();
    const bySentence = new Map<string, BookHighlight>();
    for (const h of highlights) {
      const payload = h.selection_payload as { words?: unknown; sentenceIdx?: unknown } | undefined;
      if (Array.isArray(payload?.words) && payload.words.length > 0) {
        for (const w of payload.words) {
          if (typeof w === "number") {
            byWord.set(`${h.page_or_sheet_number}:${w}`, h);
          }
        }
      } else if (typeof payload?.sentenceIdx === "number") {
        bySentence.set(`${h.page_or_sheet_number}:${payload.sentenceIdx}`, h);
      }
    }
    return { highlightByWord: byWord, highlightBySentence: bySentence };
  }, [highlights]);

  const getWordColor = (sheetNum: number, wordIdx: number, sentenceIdx: number): StabiloColor | null => {
    if (draftStroke && draftStroke.sheetNumber === sheetNum && draftStroke.words.has(wordIdx)) {
      return draftStroke.mode === "erase" ? null : draftStroke.color;
    }
    const wordHl = highlightByWord.get(`${sheetNum}:${wordIdx}`);
    if (wordHl) return wordHl.color;
    const sentHl = highlightBySentence.get(`${sheetNum}:${sentenceIdx}`);
    return sentHl ? sentHl.color : null;
  };

  finalizeStrokeRef.current = async (stroke) => {
    if (!slug || stroke.words.size === 0) return;
    const sortedWords = Array.from(stroke.words).sort((a, b) => a - b);
    const { sheetNumber, mode, color, firstSentenceIdx, touchedSentences } = stroke;

    if (mode === "erase") {
      const toDelete = highlights.filter((h) => {
        if (h.page_or_sheet_number !== sheetNumber) return false;
        const payload = h.selection_payload as { words?: unknown; sentenceIdx?: unknown } | undefined;
        if (Array.isArray(payload?.words) && payload.words.length > 0) {
          return payload.words.some((w) => typeof w === "number" && stroke.words.has(w));
        }
        return typeof payload?.sentenceIdx === "number" && touchedSentences.has(payload.sentenceIdx);
      });
      if (toDelete.length === 0) return;
      const deleteIds = new Set(toDelete.map((h) => h.id));
      const snapshot = highlights;
      setHighlights((prev) => prev.filter((h) => !deleteIds.has(h.id)));
      try {
        await Promise.all(
          toDelete.filter((h) => !h.id.startsWith("temp-")).map((h) => api.deleteHighlight(h.id))
        );
      } catch (e) {
        setHighlights(snapshot);
        setSaveToast(e instanceof Error ? e.message : "Gagal menghapus sorotan Stabilo.");
        window.setTimeout(() => setSaveToast(null), 3200);
      }
      return;
    }

    // Jika hanya mengetuk 1 kata yang sudah berstabilo warna persis sama (tunggal), hapus (toggle)
    if (sortedWords.length === 1) {
      const wIdx = sortedWords[0];
      const existing = highlightByWord.get(`${sheetNumber}:${wIdx}`);
      const existingWords = (existing?.selection_payload as { words?: unknown } | undefined)?.words;
      if (
        existing &&
        existing.color === color &&
        Array.isArray(existingWords) &&
        existingWords.length === 1 &&
        existingWords[0] === wIdx
      ) {
        const snapshot = highlights;
        setHighlights((prev) => prev.filter((h) => h.id !== existing.id));
        try {
          if (!existing.id.startsWith("temp-")) {
            await api.deleteHighlight(existing.id);
          }
        } catch (e) {
          setHighlights(snapshot);
          setSaveToast(e instanceof Error ? e.message : "Gagal menghapus Stabilo.");
          window.setTimeout(() => setSaveToast(null), 3200);
        }
        return;
      }
    }

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempItem: BookHighlight = {
      id: tempId,
      user_id: user?.id || "",
      book_id: book?.id || "",
      reader_mode: "text",
      page_or_sheet_number: sheetNumber,
      color,
      selection_payload: { words: sortedWords, sentenceIdx: firstSentenceIdx },
      created_at: new Date().toISOString(),
    };
    setHighlights((prev) => [...prev, tempItem]);
    try {
      const res = await api.createHighlight(slug, {
        reader_mode: "text",
        page_or_sheet_number: sheetNumber,
        color,
        selection_payload: { words: sortedWords, sentenceIdx: firstSentenceIdx },
      });
      setHighlights((prev) => prev.map((h) => (h.id === tempId ? res.highlight : h)));
    } catch (e) {
      setHighlights((prev) => prev.filter((h) => h.id !== tempId));
      setSaveToast(e instanceof Error ? e.message : "Gagal menyimpan sorotan Stabilo.");
      window.setTimeout(() => setSaveToast(null), 3200);
    }
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!strokeRef.current.active) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-stabilo-word]") as HTMLElement | null;
      if (!el) return;
      const sheetAttr = Number(el.dataset.stabiloSheet);
      const wordAttr = Number(el.dataset.stabiloWord);
      const sentAttr = Number(el.dataset.stabiloSentence);
      if (Number.isNaN(sheetAttr) || Number.isNaN(wordAttr) || sheetAttr !== strokeRef.current.sheetNumber) {
        return;
      }
      const prevLast = strokeRef.current.lastWordIdx;
      let changed = !strokeRef.current.words.has(wordAttr);
      strokeRef.current.words.add(wordAttr);
      if (!Number.isNaN(sentAttr)) {
        strokeRef.current.touchedSentences.add(sentAttr);
      }
      if (prevLast >= 0 && Math.abs(wordAttr - prevLast) <= 40) {
        const start = Math.min(prevLast, wordAttr);
        const end = Math.max(prevLast, wordAttr);
        for (let k = start; k <= end; k++) {
          if (!strokeRef.current.words.has(k)) {
            strokeRef.current.words.add(k);
            changed = true;
          }
        }
      }
      strokeRef.current.lastWordIdx = wordAttr;
      if (changed) {
        setDraftStroke({
          sheetNumber: strokeRef.current.sheetNumber,
          mode: strokeRef.current.mode,
          color: strokeRef.current.color,
          words: new Set(strokeRef.current.words),
        });
      }
    };

    const finishStroke = () => {
      if (!strokeRef.current.active) return;
      const completed = {
        ...strokeRef.current,
        words: new Set(strokeRef.current.words),
        touchedSentences: new Set(strokeRef.current.touchedSentences),
      };
      strokeRef.current.active = false;
      setDraftStroke(null);
      finalizeStrokeRef.current(completed);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finishStroke);
    window.addEventListener("pointercancel", finishStroke);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finishStroke);
      window.removeEventListener("pointercancel", finishStroke);
    };
  }, []);

  const startWordStroke = (
    e: ReactPointerEvent<HTMLSpanElement>,
    sheetNum: number,
    wordIdx: number,
    sentenceIdx: number
  ) => {
    if (!dockOpen || activeTool === "scroll" || !slug) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const mode = activeTool === "erase" ? "erase" : "highlight";
    const words = new Set([wordIdx]);
    strokeRef.current = {
      active: true,
      mode,
      sheetNumber: sheetNum,
      color: activeColor,
      words,
      touchedSentences: new Set([sentenceIdx]),
      lastWordIdx: wordIdx,
      firstSentenceIdx: sentenceIdx,
    };
    setDraftStroke({ sheetNumber: sheetNum, mode, color: activeColor, words });
  };

  const handleUndoHighlight = async () => {
    const last = highlights[highlights.length - 1];
    if (!last) return;
    setHighlights((prev) => prev.slice(0, -1));
    if (!last.id.startsWith("temp-")) {
      try {
        await api.deleteHighlight(last.id);
      } catch (e) {
        setHighlights((prev) => [...prev, last]);
        setSaveToast(e instanceof Error ? e.message : "Gagal mengurungkan Stabilo.");
        window.setTimeout(() => setSaveToast(null), 3200);
      }
    }
  };

  const copyIbaratWithCitation = async (page: BookPage) => {
    if (!book) return;
    const text = vocalized[page.sheet_number] || page.content_arabic_raw;
    const formatted = `${text}\n\n[${book.title_latin}, Jilid ${page.volume_number}, Hlm ${page.page_number}]`;
    await navigator.clipboard.writeText(formatted);
    setCopiedSheet(page.sheet_number);
    setTimeout(() => setCopiedSheet(null), 1800);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTocOpen(false);
        setSettingsOpen(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  // Pencarian ibarat lokal pada lembaran yang sedang terbuka
  const normalizedQuery = useMemo(() => normalizeArabicForSearch(ibaratQuery), [ibaratQuery]);
  const matchedSheetNumbers = useMemo(() => {
    if (!normalizedQuery) return [];
    return sheets
      .filter((p) => {
        const raw = vocalized[p.sheet_number] || p.content_arabic_raw;
        return normalizeArabicForSearch(raw).includes(normalizedQuery);
      })
      .map((p) => p.sheet_number);
  }, [sheets, vocalized, normalizedQuery]);

  useEffect(() => {
    setActiveMatchIdx(0);
    if (matchedSheetNumbers.length > 0) {
      scrollToSheet(matchedSheetNumbers[0]);
    }
  }, [normalizedQuery]);

  const stepSearchMatch = (dir: -1 | 1) => {
    if (matchedSheetNumbers.length === 0) return;
    const next = (activeMatchIdx + dir + matchedSheetNumbers.length) % matchedSheetNumbers.length;
    setActiveMatchIdx(next);
    scrollToSheet(matchedSheetNumbers[next]);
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

  const isMobile = viewportSize.w < 640;
  const isSpread = spreadMode === "spread";
  const fontSizeRem = (
    (isSpread && isMobile ? 0.94 : isSpread ? 1.24 : isMobile ? 1.28 : 1.38) *
    (preferences.arabic_font_scale_pct / 100)
  ).toFixed(3);
  const progressPct = totalSheets > 0 ? Math.min(100, Math.round((currentSheet / totalSheets) * 100)) : 0;
  const activeVol = activePageMeta?.volume_number || 1;
  const hasAnyTranslation = splitTranslation && Object.keys(translations).length > 0;

  const volumeStartSheets = useMemo(() => {
    const map = new Map<number, number>();
    if (sheets.length > 0 && sheets[0].sheet_number === 1) {
      map.set(1, Math.max(1, sheets[0].volume_number || 1));
    }
    for (const v of serverVolumes) {
      if (v.start_sheet >= 1 && !map.has(v.start_sheet)) {
        map.set(v.start_sheet, Math.max(1, v.volume || 1));
      }
    }
    for (let i = 1; i < sheets.length; i++) {
      const prev = sheets[i - 1];
      const curr = sheets[i];
      if (curr.volume_number !== prev.volume_number && !map.has(curr.sheet_number)) {
        map.set(curr.sheet_number, Math.max(1, curr.volume_number || 1));
      }
    }
    return map;
  }, [sheets, serverVolumes]);

  const firstCoverSheet = useMemo(() => {
    for (const s of sheets) {
      if (volumeStartSheets.has(s.sheet_number)) return s.sheet_number;
    }
    return null;
  }, [sheets, volumeStartSheets]);

  const chapterHeadingBySheet = useMemo(() => {
    const map = new Map<number, string>();
    for (const ch of chapterItems) {
      const clean = ch.title.trim();
      if (clean && !/^Pasal \d+$/i.test(clean) && !map.has(ch.sheet)) {
        map.set(ch.sheet, clean);
      }
    }
    for (let i = 0; i < sheets.length; i++) {
      const curr = sheets[i];
      const clean = (curr.chapter_title || "").trim();
      if (!clean || /^Pasal \d+$/i.test(clean)) continue;
      const isNew =
        i === 0
          ? curr.sheet_number === 1 || volumeStartSheets.has(curr.sheet_number)
          : clean !== (sheets[i - 1].chapter_title || "").trim();
      if (isNew && !map.has(curr.sheet_number)) {
        map.set(curr.sheet_number, clean);
      }
    }
    return map;
  }, [chapterItems, sheets, volumeStartSheets]);

  const fontSizePx = Number(fontSizeRem) * 16;
  const lineHeightNum = isSpread || isMobile ? 2.05 : 2.18;
  const lineHeightPx = fontSizePx * lineHeightNum;
  const cardInnerHeightPx = Math.max(
    340,
    viewportSize.h - (isSpread ? 330 : isMobile ? 330 : 290)
  );
  const cardInnerWidthPx = isSpread
    ? Math.min(540, Math.max(150, viewportSize.w / 2 - (isMobile ? 28 : 76)))
    : Math.min(680, Math.max(280, viewportSize.w - 76));
  const linesPerCard = Math.max(8, Math.floor(cardInnerHeightPx / lineHeightPx));
  const charsPerLine = Math.max(
    24,
    Math.floor(cardInnerWidthPx / (fontSizePx * (isMobile ? 0.37 : 0.47)))
  );
  const targetVisibleChars = Math.max(
    320,
    Math.round(linesPerCard * charsPerLine * (isMobile ? 0.98 : 0.94))
  );

  const displayPages = useMemo(() => {
    return paginateSheetsIntoDisplayPages(
      sheets,
      (page) => {
        const useCachedHarakat =
          preferences.prefer_harakat && Boolean(page.content_with_harakat_cached);
        const rawText =
          vocalized[page.sheet_number] ||
          (useCachedHarakat ? page.content_with_harakat_cached : page.content_arabic_raw);
        return sanitizeArabicText(rawText);
      },
      volumeStartSheets,
      chapterHeadingBySheet,
      targetVisibleChars,
      charsPerLine,
      isMobile ? 3.8 : 2.2
    );
  }, [
    sheets,
    vocalized,
    preferences.prefer_harakat,
    volumeStartSheets,
    chapterHeadingBySheet,
    targetVisibleChars,
    charsPerLine,
    isMobile,
  ]);

  const spreadGroups = useMemo(() => {
    const groups: DisplayPage[][] = [];
    if (!isSpread) {
      for (const dp of displayPages) groups.push([dp]);
    } else {
      let i = 0;
      while (i < displayPages.length) {
        const first = displayPages[i];
        const second = displayPages[i + 1];
        const secondStartsNewVol =
          second &&
          second.isPrimaryAnchor &&
          volumeStartSheets.has(second.page.sheet_number);
        if (second && !secondStartsNewVol) {
          groups.push([first, second]);
          i += 2;
        } else {
          groups.push([first]);
          i += 1;
        }
      }
    }
    return groups;
  }, [displayPages, isSpread, volumeStartSheets]);

  // Sinkronkan activeSpreadIdx saat currentSheet berubah oleh pencarian, modal lompat, atau pergantian window
  useEffect(() => {
    if (!isSpread || spreadGroups.length === 0) return;
    const targetIdx = spreadGroups.findIndex((grp) =>
      grp.some((dp) => dp.page.sheet_number <= currentSheet && dp.endSheetNumber >= currentSheet)
    );
    if (targetIdx >= 0) {
      setActiveSpreadIdx(targetIdx);
    } else if (activeSpreadIdx >= spreadGroups.length) {
      setActiveSpreadIdx(0);
    }
  }, [isSpread, sheets, spreadGroups.length]);

  const goPrevSpread = () => {
    if (activeSpreadIdx > 0) {
      const prevIdx = activeSpreadIdx - 1;
      setActiveSpreadIdx(prevIdx);
      const firstInPrev = spreadGroups[prevIdx]?.[0];
      if (firstInPrev) setCurrentSheet(firstInPrev.page.sheet_number);
    } else if (sheets.length > 0 && sheets[0].sheet_number > 1) {
      scrollToSheet(Math.max(1, sheets[0].sheet_number - 1));
    }
  };

  const goNextSpread = () => {
    if (activeSpreadIdx < spreadGroups.length - 1) {
      const nextIdx = activeSpreadIdx + 1;
      setActiveSpreadIdx(nextIdx);
      const firstInNext = spreadGroups[nextIdx]?.[0];
      if (firstInNext) setCurrentSheet(firstInNext.page.sheet_number);
    } else if (sheets.length > 0 && sheets[sheets.length - 1].sheet_number < totalSheets) {
      scrollToSheet(Math.min(totalSheets, sheets[sheets.length - 1].sheet_number + 1));
    }
  };

  useEffect(() => {
    if (!isSpread) return;
    const onArrow = (e: KeyboardEvent) => {
      if (tocOpen || settingsOpen || jumpOpen || searchOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goNextSpread();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goPrevSpread();
      }
    };
    window.addEventListener("keydown", onArrow);
    return () => window.removeEventListener("keydown", onArrow);
  }, [isSpread, activeSpreadIdx, spreadGroups, sheets, totalSheets, tocOpen, settingsOpen, jumpOpen, searchOpen]);

  const visibleSpreadGroups = useMemo(() => {
    if (!isSpread) return spreadGroups;
    const idx = Math.max(0, Math.min(spreadGroups.length - 1, activeSpreadIdx));
    return spreadGroups[idx] ? [spreadGroups[idx]] : [];
  }, [isSpread, spreadGroups, activeSpreadIdx]);

  return (
    <div className="min-h-dvh bg-bg text-text pb-28">
      <div
        className={`sticky top-0 z-30 pt-3 px-4 transition-all duration-200 ${
          showTopBar ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0 pointer-events-none"
        }`}
      >
        <header className="liquid-glass-strong max-w-4xl mx-auto px-3 sm:px-4 py-2 rounded-xl border border-border flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 min-h-[2.75rem]">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigate(`/kitab/${slug}`)}
                aria-label="Kembali ke detail kitab"
                className="h-9 px-2.5 sm:px-3 rounded-pill hover:bg-surface-subtle text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Kembali</span>
              </button>
              <div className="min-w-0">
                <div className="text-sm font-bold text-text truncate">
                  {book?.title_latin || "Pembaca Kitab"}
                </div>
                <div className="text-[11px] text-muted tabular-nums truncate">
                  {totalSheets} lembar
                  {book && book.total_volumes > 1 ? ` · Jilid ${activeVol}` : ""}
                  {savedSheet ? ` · Tersimpan Lbr ${savedSheet}` : ""}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleSaveLastRead()}
                disabled={savingProgress || loading || !book}
                aria-label="Simpan terakhir baca"
                title="Simpan posisi terakhir baca"
                className={`h-9 px-2.5 sm:px-3 rounded-pill border text-xs font-semibold inline-flex items-center gap-1.5 ${
                  savedSheet === currentSheet
                    ? "bg-success-surface border-success text-success"
                    : "bg-surface border-border text-text hover:bg-surface-subtle"
                }`}
              >
                {savedSheet === currentSheet ? (
                  <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span className="hidden md:inline">
                  {savedSheet === currentSheet ? "Tersimpan" : "Simpan baca"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleSpreadMode()}
                aria-label="Mode dua halaman kitab"
                aria-pressed={isSpread}
                title="Mode baca 2 halaman kitab (HP & PC)"
                className={`inline-flex h-9 px-2.5 sm:px-3 rounded-pill border text-xs font-semibold items-center gap-1.5 ${
                  isSpread
                    ? "bg-accent text-on-accent border-accent"
                    : "bg-surface border-border text-text hover:bg-surface-subtle"
                }`}
              >
                <BookOpenCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">2 Halaman</span>
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                aria-label="Cari ibarat dalam kitab"
                aria-expanded={searchOpen}
                className={`w-9 h-9 rounded-pill border inline-flex items-center justify-center ${
                  searchOpen
                    ? "bg-accent text-on-accent border-accent"
                    : "bg-surface border-border text-text hover:bg-surface-subtle"
                }`}
              >
                <Search className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Pengaturan baca"
                className={`w-9 h-9 rounded-pill border inline-flex items-center justify-center ${
                  settingsOpen
                    ? "bg-accent text-on-accent border-accent"
                    : "bg-surface border-border text-text hover:bg-surface-subtle"
                }`}
              >
                <Type className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setTocOpen(true)}
                aria-label="Daftar isi pasal"
                className="h-9 px-3 rounded-pill bg-accent text-on-accent text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-accent-hover"
              >
                <List className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Daftar isi</span>
              </button>
            </div>
          </div>

          {searchOpen && (
            <div className="pt-2 border-t border-border flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="search"
                  dir="rtl"
                  value={ibaratQuery}
                  onChange={(e) => setIbaratQuery(e.target.value)}
                  placeholder="Ketik ibarat (huruf Arab) pada lembaran ini..."
                  aria-label="Ketik ibarat huruf Arab"
                  className="w-full h-9 pl-9 pr-3 rounded-pill border border-border-input bg-surface text-sm text-text placeholder:text-muted"
                />
              </div>
              <div className="flex items-center gap-1 text-xs text-muted tabular-nums">
                <span>
                  {matchedSheetNumbers.length > 0
                    ? `${activeMatchIdx + 1}/${matchedSheetNumbers.length} lembar`
                    : ibaratQuery.trim()
                    ? "0 hasil"
                    : "Cari teks Arab"}
                </span>
                <button
                  type="button"
                  onClick={() => stepSearchMatch(-1)}
                  disabled={matchedSheetNumbers.length === 0}
                  aria-label="Hasil sebelumnya"
                  className="w-8 h-8 rounded-pill border border-border bg-surface text-text inline-flex items-center justify-center disabled:opacity-40 hover:bg-surface-subtle"
                >
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => stepSearchMatch(1)}
                  disabled={matchedSheetNumbers.length === 0}
                  aria-label="Hasil berikutnya"
                  className="w-8 h-8 rounded-pill border border-border bg-surface text-text inline-flex items-center justify-center disabled:opacity-40 hover:bg-surface-subtle"
                >
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Tutup pencarian ibarat"
                  className="w-8 h-8 rounded-pill hover:bg-surface-subtle inline-flex items-center justify-center"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </header>
      </div>

      <main
        className={`${
          isSpread || hasAnyTranslation ? "max-w-6xl" : "max-w-3xl"
        } mx-auto ${isSpread && isMobile ? "px-1.5" : "px-4"} pt-5 flex flex-col gap-6 transition-all`}
      >
        {error && <ErrorBanner message={error} />}

        {saveToast && (
          <div
            role="status"
            className="rounded-xl border border-success bg-success-surface px-4 py-2.5 text-xs font-semibold text-success flex items-center justify-between gap-2 shadow-card"
          >
            <span className="inline-flex items-center gap-2">
              <BookmarkCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{saveToast}</span>
            </span>
            <Link to="/koleksi" className="underline font-bold whitespace-nowrap text-success">
              Lihat Koleksi
            </Link>
          </div>
        )}

        {resumedBanner && !saveToast && (
          <div
            role="status"
            className="rounded-xl border border-border bg-surface px-4 py-2.5 text-xs text-text flex items-center justify-between gap-2 shadow-card"
          >
            <span className="inline-flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
              <span>
                Melanjutkan terakhir baca dari <strong>Lembar {resumedBanner}</strong>.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setResumedBanner(null)}
              aria-label="Tutup info lanjutkan baca"
              className="w-6 h-6 rounded-pill hover:bg-surface-subtle inline-flex items-center justify-center text-muted"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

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
          <div role="status" className="liquid-glass-strong rounded-xl px-4 py-2.5 text-xs font-semibold text-text text-center border border-border">
            {activeTool === "scroll"
              ? "Mode Geser aktif: usap layar untuk menggulir kitab seperti biasa. Pilih Stabilo untuk mulai menandai kata."
              : activeTool === "erase"
              ? "Mode Hapus aktif: ketuk atau usap kata berstabilo untuk menghapus sorotan."
              : "Ketuk kata atau seret jari/kursor menyusuri kalimat Arab untuk menandai dengan Stabilo."}
          </div>
        )}

        {!loading &&
          visibleSpreadGroups.map((pair) => {
            const firstDp = pair[0];
            const pairVolStart =
              firstDp.isPrimaryAnchor ? volumeStartSheets.get(firstDp.page.sheet_number) : undefined;
            const totalVolCount = Math.max(book?.total_volumes || 1, serverVolumes.length || 1);

            const renderCard = (dp: DisplayPage, spreadSide?: "right" | "left") => {
              const { page, endSheetNumber, partIndex, partTotal, isPrimaryAnchor, segments } = dp;
              const isFirstPart = isPrimaryAnchor && partIndex === 0;
              const isLastPart = partIndex === partTotal - 1;
              const isSheetSaved = savedSheet === page.sheet_number;
              const joinedSegText = segments.map((s) => s.text).join(" ");
              const hasSearchMatch =
                Boolean(normalizedQuery) &&
                normalizeArabicForSearch(joinedSegText).includes(normalizedQuery);
              const hasTrans = isLastPart && Boolean(translations[page.sheet_number]);
              const showSplitCard = !isSpread && splitTranslation && hasTrans;
              const bigChapterTitle = isFirstPart ? chapterHeadingBySheet.get(page.sheet_number) : undefined;
              const bigChapterArabic = bigChapterTitle ? /[\u0600-\u06FF]/.test(bigChapterTitle) : false;
              const compactSpread = isSpread && isMobile;
              const spreadEdgeCls =
                spreadSide === "right"
                  ? "rounded-l-none min-h-[calc(100dvh-13.5rem)] shadow-[inset_16px_0_24px_-18px_rgba(0,0,0,0.35)]"
                  : spreadSide === "left"
                  ? "rounded-r-none min-h-[calc(100dvh-13.5rem)] border-r-0 shadow-[inset_-16px_0_24px_-18px_rgba(0,0,0,0.35)]"
                  : "min-h-[calc(100dvh-9.5rem)] sm:min-h-[calc(100dvh-11rem)]";

              return (
                <article
                  id={isPrimaryAnchor ? `sheet-${page.sheet_number}` : `sheet-${page.sheet_number}-p${partIndex + 1}`}
                  data-sheet-number={page.sheet_number}
                  key={`${page.id}-p${partIndex}`}
                  dir="ltr"
                  onMouseEnter={() => setCurrentSheet(page.sheet_number)}
                  className={`bg-paper-reader border rounded-xl ${
                    isSpread ? "p-2.5 sm:p-5 lg:p-6" : "p-5 sm:p-7"
                  } min-w-0 overflow-hidden shadow-card flex flex-col justify-between gap-4 transition-colors ${spreadEdgeCls} ${
                    hasSearchMatch
                      ? "border-gold ring-2 ring-gold/30"
                      : isSheetSaved
                      ? "border-accent/60"
                      : "border-border"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:gap-4">
                    {/* Header berjalan tiap lembar */}
                    <div className={`flex items-center justify-between gap-2 pb-2 border-b border-gold/25 ${compactSpread ? "text-[10px]" : "text-xs"} text-muted`}>
                      <span
                        lang={/[\u0600-\u06FF]/.test(page.chapter_title) ? "ar" : "id"}
                        dir={/[\u0600-\u06FF]/.test(page.chapter_title) ? "rtl" : "ltr"}
                        className="font-arabic-uthmanic truncate"
                      >
                        {page.chapter_title}
                        {partTotal > 1 ? ` · (${partIndex + 1}/${partTotal})` : ""}
                      </span>
                      <span
                        lang="ar"
                        dir="rtl"
                        className={`font-arabic-uthmanic text-gold truncate ${isSpread ? "max-w-[45%]" : "shrink-0"}`}
                      >
                        {book?.title_arabic}
                      </span>
                    </div>

                    {/* Judul Besar Per Bab (hanya muncul di bagian pertama lembar awal bab) */}
                    {bigChapterTitle && (
                      <div className={`rounded-lg border border-gold/35 bg-gold-surface/70 ${compactSpread ? "px-2 py-2" : "px-4 py-3"} text-center flex flex-col items-center gap-1.5`}>
                        <div className="flex items-center gap-2 opacity-80" aria-hidden="true">
                          <span className="h-px w-8 bg-gold/60" />
                          <span className="w-1.5 h-1.5 rotate-45 bg-gold" />
                          <span className="h-px w-8 bg-gold/60" />
                        </div>
                        <h2
                          lang={bigChapterArabic ? "ar" : "id"}
                          dir={bigChapterArabic ? "rtl" : "ltr"}
                          className={`${
                            bigChapterArabic
                              ? isSpread
                                ? "font-arabic-uthmanic text-sm sm:text-xl"
                                : "font-arabic-uthmanic text-xl sm:text-2xl"
                              : "font-display text-sm sm:text-lg"
                          } font-bold text-gold m-0 leading-snug`}
                        >
                          {bigChapterTitle}
                        </h2>
                        <div className="flex items-center gap-2 opacity-80" aria-hidden="true">
                          <span className="h-px w-12 bg-gold/45" />
                          <span className="w-1 h-1 rounded-pill bg-gold" />
                          <span className="h-px w-12 bg-gold/45" />
                        </div>
                      </div>
                    )}

                    {/* Isi Arab rata kanan-kiri (Justify) + Terjemah (Inline atau Split di Desktop) */}
                    <div className={showSplitCard ? "grid grid-cols-1 lg:grid-cols-2 gap-6 items-start" : "flex flex-col gap-4"}>
                      <div className="flex flex-col gap-2">
                        <p
                          lang="ar"
                          dir="rtl"
                          style={{
                            fontSize: `${fontSizeRem}rem`,
                            lineHeight: isSpread || isMobile ? 2.05 : 2.18,
                            touchAction: dockOpen && activeTool !== "scroll" ? "none" : "auto",
                          }}
                          className={`${fontClass} text-text m-0 text-justify [text-align-last:right] whitespace-pre-line ${
                            dockOpen && activeTool !== "scroll" ? "select-none" : ""
                          }`}
                        >
                          {segments.map((seg, idx) => {
                            const tokens = tokenizeSegmentWords(seg.text);
                            const segMatch =
                              Boolean(normalizedQuery) &&
                              normalizeArabicForSearch(seg.text).includes(normalizedQuery);
                            const isPhraseQuery = normalizedQuery.includes(" ");
                            return (
                              <Fragment key={`${seg.sheetNumber}-${seg.sentenceIdx}-${idx}`}>
                                {tokens.map((tok, tIdx) => {
                                  if (!tok.isWord) {
                                    const prevTok = tokens[tIdx - 1];
                                    const nextTok = tokens[tIdx + 1];
                                    const prevColor = prevTok?.isWord
                                      ? getWordColor(seg.sheetNumber, seg.wordStartIdx + prevTok.localIdx, seg.sentenceIdx)
                                      : null;
                                    const nextColor = nextTok?.isWord
                                      ? getWordColor(seg.sheetNumber, seg.wordStartIdx + nextTok.localIdx, seg.sentenceIdx)
                                      : null;
                                    const bridgeCls =
                                      prevColor && nextColor && prevColor === nextColor
                                        ? `stabilo-${prevColor}`
                                        : "";
                                    return bridgeCls ? (
                                      <span key={`sp-${tIdx}`} className={bridgeCls}>
                                        {tok.token}
                                      </span>
                                    ) : (
                                      tok.token
                                    );
                                  }
                                  const wIdx = seg.wordStartIdx + tok.localIdx;
                                  const wColor = getWordColor(seg.sheetNumber, wIdx, seg.sentenceIdx);
                                  const colorCls = wColor ? `stabilo-${wColor}` : "";
                                  const wordMatch =
                                    segMatch &&
                                    (isPhraseQuery || normalizeArabicForSearch(tok.token).includes(normalizedQuery));
                                  return (
                                    <span
                                      key={`w-${wIdx}`}
                                      data-stabilo-sheet={seg.sheetNumber}
                                      data-stabilo-word={wIdx}
                                      data-stabilo-sentence={seg.sentenceIdx}
                                      onPointerDown={(e) =>
                                        startWordStroke(e, seg.sheetNumber, wIdx, seg.sentenceIdx)
                                      }
                                      className={`${colorCls} ${
                                        wordMatch && !colorCls
                                          ? "bg-gold-surface ring-1 ring-gold/50 rounded-sm px-0.5"
                                          : ""
                                      } ${dockOpen && activeTool !== "scroll" ? "cursor-crosshair" : ""}`}
                                    >
                                      {tok.token}
                                    </span>
                                  );
                                })}
                                {seg.trailingComma ? "،" : " "}
                              </Fragment>
                            );
                          })}
                        </p>
                        {isLastPart && vocalized[page.sheet_number] && (
                          <p className="text-[11px] text-muted text-right m-0">
                            {page.db_has_harakat
                              ? "Harakat dari database Perpus Islam"
                              : "Harakat AI · samakan dengan cetakan asli atau bimbingan guru"}
                          </p>
                        )}
                      </div>

                      {hasTrans && (
                        <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-accent uppercase tracking-wide">
                            <span>Terjemahan Indonesia</span>
                            <button
                              type="button"
                              onClick={() => handleTranslate(page.sheet_number)}
                              className="text-muted hover:text-text font-semibold normal-case"
                            >
                              Sembunyikan
                            </button>
                          </div>
                          <p className="text-sm text-text leading-relaxed m-0 whitespace-pre-line">
                            {translations[page.sheet_number]}
                          </p>
                          <p className="text-[11px] text-muted m-0">
                            {translationSources[page.sheet_number] === "database"
                              ? "Tersimpan permanen di database Perpus Islam · rujuk teks Arab aslinya."
                              : "Terjemahan otomatis AI · rujuk teks Arab aslinya untuk ketepatan makna."}
                          </p>
                        </div>
                      )}
                    </div>

                    {isLastPart && sheetNotice[page.sheet_number] && (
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
                  </div>

                  {/* Kaki kartu ringkas dengan nomor cetak di tengah + tombol aksi rapi */}
                  <div className="pt-2.5 border-t border-gold/20 flex flex-col gap-2">
                    <div className={`flex items-center justify-center gap-2 ${compactSpread ? "text-[10px]" : "gap-3 text-xs"} text-muted tabular-nums`}>
                      <span className={`font-arabic-uthmanic ${compactSpread ? "text-xs" : "text-sm"} text-gold`} dir="rtl">
                        ـ {toArabicNumerals(page.page_number)} ـ
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Jilid {page.volume_number} · Hlm {page.page_number} · {compactSpread ? "Lbr" : "Lembar"}{" "}
                        {endSheetNumber > page.sheet_number
                          ? `${page.sheet_number}–${endSheetNumber}`
                          : page.sheet_number}
                        {partTotal > 1 ? ` (${partIndex + 1}/${partTotal})` : ""}
                      </span>
                    </div>

                    <div className={`flex flex-wrap items-center justify-center sm:justify-between ${compactSpread ? "gap-1" : "gap-2"}`}>
                      <div className={`flex flex-wrap items-center justify-center ${compactSpread ? "gap-1" : "gap-1.5"}`}>
                        <button
                          type="button"
                          disabled={translatingSheet === page.sheet_number}
                          onClick={() => handleTranslate(page.sheet_number)}
                          className={`${
                            compactSpread ? "h-7 px-2 text-[10px]" : "h-8 px-3 text-xs"
                          } rounded-pill border border-border bg-surface font-semibold text-text hover:bg-surface-subtle disabled:opacity-60`}
                        >
                          {translatingSheet === page.sheet_number
                            ? "Menerjemahkan..."
                            : translations[page.sheet_number]
                            ? "Sembunyikan terjemah"
                            : page.db_has_translation
                            ? "Terjemahan (DB)"
                            : "Terjemahkan"}
                        </button>

                        <button
                          type="button"
                          disabled={vocalizingSheet === page.sheet_number}
                          onClick={() => handleHarakat(page.sheet_number)}
                          className={`${
                            compactSpread ? "h-7 px-2 text-[10px]" : "h-8 px-3 text-xs"
                          } rounded-pill border border-border bg-surface font-semibold text-text hover:bg-surface-subtle disabled:opacity-60`}
                        >
                          {vocalizingSheet === page.sheet_number
                            ? "Memberi harakat..."
                            : vocalized[page.sheet_number]
                            ? "Teks asli"
                            : page.db_has_harakat
                            ? "Harakat (DB)"
                            : "Beri harakat"}
                        </button>
                      </div>

                      <div className={`flex flex-wrap items-center justify-center ${compactSpread ? "gap-1" : "gap-1.5"}`}>
                        <button
                          type="button"
                          disabled={savingProgress}
                          onClick={() => handleSaveLastRead(page)}
                          className={`${
                            compactSpread ? "h-7 px-2 text-[10px]" : "h-8 px-3 text-xs"
                          } rounded-pill border font-semibold inline-flex items-center gap-1 ${
                            isSheetSaved
                              ? "bg-success-surface border-success text-success"
                              : "bg-surface border-border text-text hover:bg-surface-subtle"
                          }`}
                        >
                          {isSheetSaved ? (
                            <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{isSheetSaved ? "Posisi tersimpan" : "Simpan posisi"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => copyIbaratWithCitation(page)}
                          className={`${
                            compactSpread ? "h-7 px-2 text-[10px]" : "h-8 px-3 text-xs"
                          } rounded-pill border border-border bg-surface font-semibold text-text inline-flex items-center gap-1 hover:bg-surface-subtle`}
                        >
                          {copiedSheet === page.sheet_number ? (
                            <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedSheet === page.sheet_number ? "Tersalin" : "Salin rujukan"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            };

            const coverBlock =
              book && pairVolStart !== undefined ? (
                <ReaderBookCover
                  book={book}
                  totalSheets={totalSheets}
                  volumeNumber={pairVolStart}
                  totalVolumes={totalVolCount}
                  isPrimaryHeading={firstDp.page.sheet_number === firstCoverSheet}
                />
              ) : null;

            if (!isSpread) {
              return (
                <div key={`wrap-${firstDp.page.sheet_number}-p${firstDp.partIndex}`} className="flex flex-col gap-6">
                  {coverBlock}
                  {renderCard(firstDp)}
                </div>
              );
            }

            return (
              <div key={`spread-wrap-${firstDp.page.sheet_number}-p${firstDp.partIndex}`} className="flex flex-col gap-5">
                {coverBlock}
                <span className="text-center text-xs text-muted tabular-nums font-semibold">
                  Bentang {activeSpreadIdx + 1} / {spreadGroups.length} · Lembar {firstDp.page.sheet_number}
                  {pair[1] && pair[1].page.sheet_number !== firstDp.page.sheet_number
                    ? `–${pair[1].page.sheet_number}`
                    : ""}
                </span>
                <div
                  dir="rtl"
                  className="grid grid-cols-2 gap-0 items-stretch"
                >
                  {renderCard(firstDp, pair.length > 1 ? "right" : undefined)}
                  {pair[1] && renderCard(pair[1], "left")}
                </div>

                {/* Navigasi Bentang 2 Halaman RTL (berikutnya di kiri, sebelumnya di kanan) */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    disabled={
                      activeSpreadIdx >= spreadGroups.length - 1 &&
                      (sheets.length === 0 || sheets[sheets.length - 1].sheet_number >= totalSheets)
                    }
                    onClick={goNextSpread}
                    className="h-9 sm:h-10 px-3 sm:px-4 rounded-pill bg-accent text-on-accent text-[11px] sm:text-xs font-semibold disabled:opacity-40 hover:bg-accent-hover"
                  >
                    <span className="sm:hidden">← Berikutnya</span>
                    <span className="hidden sm:inline">← Halaman berikutnya</span>
                  </button>
                  <button
                    type="button"
                    disabled={activeSpreadIdx <= 0 && (sheets.length === 0 || sheets[0].sheet_number <= 1)}
                    onClick={goPrevSpread}
                    className="h-9 sm:h-10 px-3 sm:px-4 rounded-pill bg-surface border border-border-input text-[11px] sm:text-xs font-semibold text-text disabled:opacity-40 hover:bg-surface-subtle"
                  >
                    <span className="sm:hidden">Sebelumnya →</span>
                    <span className="hidden sm:inline">Halaman sebelumnya →</span>
                  </button>
                </div>
              </div>
            );
          })}

        {!loading && !isSpread && totalSheets > sheets.length && sheets.length > 0 && (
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

      {/* Pil kapsul melayang di tengah bawah untuk posisi lembar & lompat cepat */}
      {!dockOpen && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30">
          <button
            type="button"
            onClick={() => setJumpOpen(true)}
            aria-label={`Lembar ${currentSheet} / ${totalSheets}, ketuk untuk pergi ke lembar`}
            className="h-10 px-5 rounded-pill bg-accent text-on-accent text-xs font-bold tabular-nums shadow-glass-float hover:bg-accent-hover transition-colors"
          >
            {currentSheet} / {totalSheets}
          </button>
        </div>
      )}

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

      {/* Modal Pengaturan Baca di Dalam Reader */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-[60] bg-text/40 flex items-center justify-center p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pengaturan baca"
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-strong w-full max-w-lg rounded-xl bg-surface text-text border border-border shadow-pop overflow-hidden flex flex-col max-h-[90dvh]"
          >
            <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-text m-0">Pengaturan baca</h2>
                <p className="text-xs text-muted m-0">Berlaku otomatis untuk seluruh kitab teks.</p>
              </div>
              <button
                type="button"
                aria-label="Tutup pengaturan baca"
                onClick={() => setSettingsOpen(false)}
                className="w-9 h-9 rounded-pill hover:bg-surface-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-5">
              {/* Pratinjau teks Arab langsung */}
              <div className="rounded-lg border border-gold/30 bg-gold-surface px-4 py-4 text-center">
                <p
                  lang="ar"
                  dir="rtl"
                  style={{ fontSize: `${fontSizeRem}rem`, lineHeight: 2 }}
                  className={`${fontClass} text-text m-0`}
                >
                  {preferences.prefer_harakat
                    ? "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ · اَلْحَمْدُ لِلّٰهِ رَبِّ الْعَالَمِيْنَ"
                    : "بسم الله الرحمن الرحيم · الحمد لله رب العالمين"}
                </p>
              </div>

              {/* Ukuran huruf */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-bold text-text">
                  <span>Ukuran huruf Arab</span>
                  <span className="tabular-nums text-accent">{preferences.arabic_font_scale_pct}%</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Perkecil huruf"
                    onClick={() =>
                      updatePreferences({
                        arabic_font_scale_pct: Math.max(80, preferences.arabic_font_scale_pct - 10),
                      })
                    }
                    className="h-9 px-3 rounded-pill border border-border bg-surface text-xs font-bold hover:bg-surface-subtle"
                  >
                    A−
                  </button>
                  <input
                    type="range"
                    min={80}
                    max={160}
                    step={5}
                    aria-label="Skala ukuran huruf Arab"
                    value={preferences.arabic_font_scale_pct}
                    onChange={(e) =>
                      updatePreferences({ arabic_font_scale_pct: Number(e.target.value) })
                    }
                    className="flex-1 accent-[var(--color-accent)]"
                  />
                  <button
                    type="button"
                    aria-label="Perbesar huruf"
                    onClick={() =>
                      updatePreferences({
                        arabic_font_scale_pct: Math.min(160, preferences.arabic_font_scale_pct + 10),
                      })
                    }
                    className="h-9 px-3 rounded-pill border border-border bg-surface text-xs font-bold hover:bg-surface-subtle"
                  >
                    A+
                  </button>
                </div>
              </div>

              {/* Jenis huruf Arab */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-text">Jenis huruf Arab</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: "uthmanic" as const, label: "Uthmanic", sample: "قرآن" },
                    { id: "amiri" as const, label: "Amiri", sample: "فقه" },
                    { id: "scheherazade" as const, label: "Scheherazade", sample: "حديث" },
                    { id: "naskh" as const, label: "Naskh", sample: "أصول" },
                  ].map((font) => {
                    const active = preferences.arabic_font_family === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePreferences({ arabic_font_family: font.id })}
                        className={`rounded-lg border p-2.5 text-center flex flex-col items-center gap-1 transition-colors ${
                          active
                            ? "bg-accent text-on-accent border-accent"
                            : "bg-surface text-text border-border hover:bg-surface-subtle"
                        }`}
                      >
                        <span lang="ar" dir="rtl" className="text-base font-bold">
                          {font.sample}
                        </span>
                        <span className="text-[11px] font-semibold">{font.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tampilkan harakat bila tersedia */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-text">Tampilan harakat bawaan</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={preferences.prefer_harakat}
                    onClick={() => updatePreferences({ prefer_harakat: true })}
                    className={`h-10 rounded-pill border text-xs font-semibold ${
                      preferences.prefer_harakat
                        ? "bg-accent text-on-accent border-accent"
                        : "bg-surface text-text border-border hover:bg-surface-subtle"
                    }`}
                  >
                    Dengan harakat (بَ)
                  </button>
                  <button
                    type="button"
                    aria-pressed={!preferences.prefer_harakat}
                    onClick={() => updatePreferences({ prefer_harakat: false })}
                    className={`h-10 rounded-pill border text-xs font-semibold ${
                      !preferences.prefer_harakat
                        ? "bg-accent text-on-accent border-accent"
                        : "bg-surface text-text border-border hover:bg-surface-subtle"
                    }`}
                  >
                    Tanpa harakat (ب)
                  </button>
                </div>
              </div>

              {/* Tampilan halaman HP & PC (1 Halaman vs 2 Halaman Kitab RTL) */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-text">Tata letak halaman (HP & PC)</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={!isSpread}
                    onClick={() => toggleSpreadMode("single")}
                    className={`h-10 rounded-pill border text-xs font-semibold ${
                      !isSpread
                        ? "bg-accent text-on-accent border-accent"
                        : "bg-surface text-text border-border hover:bg-surface-subtle"
                    }`}
                  >
                    1 Halaman
                  </button>
                  <button
                    type="button"
                    aria-pressed={isSpread}
                    onClick={() => toggleSpreadMode("spread")}
                    className={`h-10 rounded-pill border text-xs font-semibold ${
                      isSpread
                        ? "bg-accent text-on-accent border-accent"
                        : "bg-surface text-text border-border hover:bg-surface-subtle"
                    }`}
                  >
                    2 Halaman (Kitab)
                  </button>
                </div>
              </div>

              {/* Mode malam & Tata letak terjemah */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  aria-pressed={theme === "dark"}
                  onClick={toggleTheme}
                  className="h-11 px-4 rounded-lg border border-border bg-surface text-xs font-semibold text-text flex items-center justify-between gap-2 hover:bg-surface-subtle"
                >
                  <span className="inline-flex items-center gap-2">
                    {theme === "dark" ? <Sun className="w-4 h-4 text-gold" /> : <Moon className="w-4 h-4 text-accent" />}
                    <span>Mode malam</span>
                  </span>
                  <span className="text-accent font-bold">{theme === "dark" ? "Aktif" : "Mati"}</span>
                </button>

                <button
                  type="button"
                  aria-pressed={splitTranslation}
                  onClick={() => setSplitTranslation((v) => !v)}
                  className="h-11 px-4 rounded-lg border border-border bg-surface text-xs font-semibold text-text flex items-center justify-between gap-2 hover:bg-surface-subtle"
                >
                  <span className="inline-flex items-center gap-2">
                    <Columns2 className="w-4 h-4 text-accent" aria-hidden="true" />
                    <span>Terjemah sejajar</span>
                  </span>
                  <span className="text-accent font-bold">{splitTranslation ? "Sejajar" : "Inline"}</span>
                </button>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-border bg-surface flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => updatePreferences({ reset: true })}
                className="h-9 px-3 rounded-pill text-xs font-semibold text-danger inline-flex items-center gap-1.5 hover:bg-danger-surface"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Kembalikan ke bawaan</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="h-10 px-6 rounded-pill bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Daftar Isi Jilid & Bab */}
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
