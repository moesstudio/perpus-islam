import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowLeft, Download, FileText, Highlighter, Menu, Moon, Sun, ZoomIn, ZoomOut } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { PageJumpModal } from "../components/PageJumpModal";
import { StabiloDock, StabiloTool } from "../components/StabiloDock";
import { ErrorBanner } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api, Book, BookHighlight, BookPage, getStoredToken, StabiloColor } from "../lib/api";

const PdfCanvasViewer = lazy(() => import("../components/PdfCanvasViewer"));

export function PdfMaknaReaderPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { user, preferences, setGateBanner } = useApp();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [pages, setPages] = useState<BookPage[]>([]);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const [viewMode, setViewMode] = useState<"pdf" | "sheet">("pdf");
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [nightMode, setNightMode] = useState(preferences.pdf_night_mode);
  const [toolbarVisible, setToolbarVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [dlStatus, setDlStatus] = useState<string | null>(null);

  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [dockOpen, setDockOpen] = useState(false);
  const [activeColor, setActiveColor] = useState<StabiloColor>("yellow");
  const [activeTool, setActiveTool] = useState<StabiloTool>("highlight");

  useEffect(() => {
    if (!user) {
      setGateBanner("Masuk atau buat akun terlebih dahulu untuk membuka pembaca makna.");
      navigate("/profil");
      return;
    }
    if (!slug) return;
    setLoading(true);
    Promise.all([api.pdfInfo(slug, false), api.highlights(slug, "pdf_makna")])
      .then(([res, hl]) => {
        setBook(res.book);
        setPages(res.pages);
        setPdfUrl(res.pdf_url);
        setPdfTotalPages(res.total_pages);
        setHighlights(hl.highlights);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat halaman makna."))
      .finally(() => setLoading(false));
  }, [slug, user?.id]);

  const handleTapPage = async (pageNum: number) => {
    setCurrentPage(pageNum);
    if (!dockOpen) {
      setToolbarVisible((v) => !v);
      return;
    }
    if (!slug) return;
    const existing = highlights.find((h) => h.page_or_sheet_number === pageNum);
    if (activeTool === "erase" && existing) {
      await api.deleteHighlight(existing.id);
      setHighlights((prev) => prev.filter((h) => h.id !== existing.id));
    } else if (activeTool === "highlight") {
      const res = await api.createHighlight(slug, {
        reader_mode: "pdf_makna",
        page_or_sheet_number: pageNum,
        color: activeColor,
        selection_payload: { note: "sorotan halaman makna" },
      });
      setHighlights((prev) => [...prev, res.highlight]);
    }
  };

  const handleDownloadPdf = async () => {
    if (!slug) return;
    setDownloading(true);
    setDlStatus(null);
    try {
      const token = getStoredToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/v1/books/${encodeURIComponent(slug)}/pdf?download=true`, {
        credentials: "include",
        headers,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Gagal mengunduh berkas PDF.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setDlStatus("Berkas PDF berhasil diunduh.");
    } catch (e) {
      setDlStatus(e instanceof Error ? e.message : "Gagal mengunduh berkas PDF.");
    } finally {
      setDownloading(false);
    }
  };

  const effectiveTotalPages = pdfTotalPages || pages.length || 1;

  return (
    <div className={`min-h-dvh pb-28 ${nightMode ? "bg-text text-surface" : "bg-bg text-text"}`}>
      {toolbarVisible && (
        <div className="sticky top-0 z-30 pt-3 px-4">
          <header className="liquid-glass-strong max-w-4xl mx-auto h-14 px-4 rounded-xl flex items-center justify-between gap-2 text-text">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigate(`/kitab/${slug}`)}
                aria-label="Tutup pembaca"
                className="w-9 h-9 rounded-md flex items-center justify-center hover:bg-surface-subtle"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{book?.title_latin || "Pembaca Makna"}</div>
                <div className="text-xs text-muted">
                  Edisi Makna · {viewMode === "pdf" ? "Canvas PDF" : "Lembar Makna"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={viewMode === "pdf" ? "Tampilan lembar makna" : "Tampilan PDF"}
                onClick={() => setViewMode((m) => (m === "pdf" ? "sheet" : "pdf"))}
                className="w-9 h-9 rounded-md flex items-center justify-center hover:bg-surface-subtle"
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Buka Stabilo"
                onClick={() => setDockOpen((v) => !v)}
                className="w-9 h-9 rounded-md flex items-center justify-center hover:bg-surface-subtle"
              >
                <Highlighter className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Mode malam"
                onClick={() => setNightMode((v) => !v)}
                className="w-9 h-9 rounded-md flex items-center justify-center hover:bg-surface-subtle"
              >
                {nightMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                aria-label="Perkecil"
                onClick={() => setZoom((z) => Math.max(75, z - 10))}
                className="w-9 h-9 rounded-md flex items-center justify-center hover:bg-surface-subtle"
              >
                <ZoomOut className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Perbesar"
                onClick={() => setZoom((z) => Math.min(180, z + 10))}
                className="w-9 h-9 rounded-md flex items-center justify-center hover:bg-surface-subtle"
              >
                <ZoomIn className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Menu"
                onClick={() => setMenuOpen(true)}
                className="w-9 h-9 rounded-md flex items-center justify-center hover:bg-surface-subtle"
              >
                <Menu className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </header>
        </div>
      )}

      {!toolbarVisible && (
        <button
          type="button"
          onClick={() => setToolbarVisible(true)}
          aria-label="Tampilkan toolbar"
          className="fixed top-4 right-4 z-30 h-9 px-3.5 rounded-pill liquid-glass-strong text-xs font-semibold text-text shadow-glass"
        >
          Tampilkan menu
        </button>
      )}

      <main className="max-w-3xl mx-auto px-4 pt-6 flex flex-col gap-6">
        {error && <ErrorBanner message={error} />}
        {fallbackNote && (
          <div role="status" className="rounded-lg border border-border bg-surface px-4 py-2.5 text-xs text-text">
            {fallbackNote}
          </div>
        )}
        {loading && (
          <div className="bg-surface border border-border rounded-xl p-8 text-center flex flex-col items-center gap-3 text-text">
            <p className="text-sm font-semibold m-0">Membuka halaman makna kitab…</p>
            <div className="w-48 h-2 rounded-pill bg-surface-subtle overflow-hidden">
              <div className="w-2/3 h-full bg-accent animate-pulse" />
            </div>
          </div>
        )}

        {!loading && viewMode === "pdf" && pdfUrl && (
          <Suspense
            fallback={
              <div className="bg-surface border border-border rounded-xl p-8 text-center text-sm text-muted">
                Menyiapkan mesin PDF…
              </div>
            }
          >
            <PdfCanvasViewer
              pdfUrl={pdfUrl}
              zoom={zoom}
              nightMode={nightMode}
              highlights={highlights}
              dockOpen={dockOpen}
              onSelectPage={handleTapPage}
              onLoadedPageCount={(count) => setPdfTotalPages(count)}
              onErrorFallback={(reason) => {
                setFallbackNote(`Mode lembar makna aktif (${reason}).`);
                setViewMode("sheet");
              }}
            />
          </Suspense>
        )}

        {!loading &&
          (viewMode === "sheet" || !pdfUrl) &&
          pages.map((p) => {
            const hl = highlights.find((h) => h.page_or_sheet_number === p.page_number);
            return (
              <div
                key={p.id}
                id={`pdf-page-${p.page_number}`}
                onClick={() => handleTapPage(p.page_number)}
                style={{ transform: `scale(${zoom / 100})`, transformOrigin: "top center" }}
                className={`rounded-xl border border-border p-6 sm:p-8 shadow-card cursor-pointer flex flex-col gap-4 ${
                  nightMode ? "bg-text text-surface" : "bg-paper-reader text-text"
                }`}
              >
                <div className="flex items-center justify-between text-xs opacity-75">
                  <span>{book?.title_latin}</span>
                  <span className="tabular-nums">Hlm {p.page_number}</span>
                </div>
                <p
                  lang="ar"
                  dir="rtl"
                  className={`font-arabic-amiri text-2xl leading-[2.4] m-0 text-right ${
                    hl ? `stabilo-${hl.color} rounded-md p-2` : ""
                  }`}
                >
                  {p.content_with_harakat_cached}
                </p>
                <p className="text-xs opacity-80 m-0 pt-2 border-t border-border">
                  Makna ringkas: {p.translation_id_cached}
                </p>
              </div>
            );
          })}
      </main>

      <StabiloDock
        open={dockOpen}
        onToggleOpen={setDockOpen}
        activeColor={activeColor}
        onSelectColor={setActiveColor}
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        canUndo={highlights.length > 0}
        onUndo={async () => {
          const last = highlights[highlights.length - 1];
          if (!last) return;
          await api.deleteHighlight(last.id);
          setHighlights((prev) => prev.slice(0, -1));
        }}
      />

      {menuOpen && (
        <div className="fixed inset-0 z-[60] bg-text/30 flex items-center justify-center p-4" onClick={() => setMenuOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            className="liquid-glass-strong w-full max-w-xs rounded-xl p-5 flex flex-col gap-3 text-text"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold m-0">{book?.title_latin}</h2>
            <p className="text-xs text-muted m-0 tabular-nums">{effectiveTotalPages} halaman tersedia</p>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setJumpOpen(true);
              }}
              className="h-10 rounded-pill bg-surface border border-border text-sm font-semibold"
            >
              Pergi ke halaman…
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode((m) => (m === "pdf" ? "sheet" : "pdf"));
                setMenuOpen(false);
              }}
              className="h-10 rounded-pill bg-surface border border-border text-sm font-semibold"
            >
              {viewMode === "pdf" ? "Ganti ke Lembar Makna" : "Ganti ke Canvas PDF"}
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadPdf}
              className="h-10 rounded-pill bg-surface border border-border text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{downloading ? "Mengunduh…" : "Unduh PDF"}</span>
            </button>
            {dlStatus && <p className="text-xs text-muted m-0 text-center">{dlStatus}</p>}
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="h-10 rounded-pill bg-accent text-on-accent text-sm font-semibold"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      <PageJumpModal
        open={jumpOpen}
        title="Pergi ke halaman"
        max={effectiveTotalPages}
        current={currentPage}
        onJump={(target) => {
          setCurrentPage(target);
          document.getElementById(`pdf-page-${target}`)?.scrollIntoView({ behavior: "smooth" });
        }}
        onClose={() => setJumpOpen(false)}
      />
    </div>
  );
}
