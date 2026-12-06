import { useEffect, useRef, useState } from "react";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { BookHighlight, getStoredToken } from "../lib/api";

interface PdfCanvasViewerProps {
  pdfUrl: string;
  zoom: number;
  nightMode: boolean;
  highlights: BookHighlight[];
  dockOpen: boolean;
  onSelectPage: (pageNumber: number) => void;
  onLoadedPageCount?: (count: number) => void;
  onErrorFallback?: (reason: string) => void;
}

interface PageCanvasProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfDoc: any;
  pageNumber: number;
  zoom: number;
  nightMode: boolean;
  highlight?: BookHighlight;
  dockOpen: boolean;
  onSelectPage: (pageNumber: number) => void;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  zoom,
  nightMode,
  highlight,
  dockOpen,
  onSelectPage,
}: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let renderTask: any = null;

    async function draw() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setRendering(true);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const scale = (zoom / 100) * 1.25;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        const context = canvas.getContext("2d");
        if (!context) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({ canvasContext: context, viewport });
        await renderTask.promise;
      } catch {
        // Render dibatalkan saat pindah zoom atau unmount
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    draw();
    return () => {
      cancelled = true;
      if (renderTask?.cancel) {
        try {
          renderTask.cancel();
        } catch {}
      }
    };
  }, [pdfDoc, pageNumber, zoom]);

  const highlightOverlayClass = highlight
    ? `stabilo-${highlight.color} opacity-25 pointer-events-none`
    : "";

  return (
    <div
      id={`pdf-page-${pageNumber}`}
      onClick={() => onSelectPage(pageNumber)}
      role="button"
      tabIndex={0}
      aria-label={`Halaman PDF ${pageNumber}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectPage(pageNumber);
        }
      }}
      className={`relative mx-auto rounded-xl border border-border shadow-card overflow-hidden cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-accent ${
        dockOpen ? "ring-1 ring-accent/40" : ""
      }`}
    >
      <canvas
        ref={canvasRef}
        style={nightMode ? { filter: "invert(0.92) hue-rotate(180deg)" } : undefined}
        className="block max-w-full h-auto bg-paper-reader"
      />
      {highlight && <div className={`absolute inset-0 ${highlightOverlayClass}`} aria-hidden="true" />}
      {highlight && (
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-pill text-xs font-bold bg-surface/90 text-text border border-border">
          Ditandai Stabilo
        </span>
      )}
      {rendering && (
        <div className="absolute inset-0 bg-surface-subtle/60 flex items-center justify-center text-xs font-semibold text-muted">
          Merender halaman {pageNumber}…
        </div>
      )}
    </div>
  );
}

export default function PdfCanvasViewer({
  pdfUrl,
  zoom,
  nightMode,
  highlights,
  dockOpen,
  onSelectPage,
  onLoadedPageCount,
  onErrorFallback,
}: PdfCanvasViewerProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let loadedTask: any = null;

    async function init() {
      setLoading(true);
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

        const token = getStoredToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;

        if (pdfUrl.startsWith("/")) {
          const res = await fetch(pdfUrl, { credentials: "include", headers });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const data = new Uint8Array(await res.arrayBuffer());
          loadedTask = pdfjs.getDocument({ data });
        } else {
          loadedTask = pdfjs.getDocument({
            url: pdfUrl,
            withCredentials: true,
            httpHeaders: token ? headers : undefined,
          });
        }

        const doc = await loadedTask.promise;
        if (cancelled) {
          doc.destroy?.();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        onLoadedPageCount?.(doc.numPages);
      } catch (e) {
        if (!cancelled) {
          onErrorFallback?.(e instanceof Error ? e.message : "Gagal memuat dokumen PDF.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    init();
    return () => {
      cancelled = true;
      if (loadedTask?.destroy) {
        try {
          loadedTask.destroy();
        } catch {}
      }
    };
  }, [pdfUrl]);

  if (loading) {
    return (
      <div className="bg-surface border border-border rounded-xl p-8 text-center flex flex-col items-center gap-3 text-text">
        <p className="text-sm font-semibold m-0">Memuat berkas PDF kitab…</p>
        <div className="w-48 h-2 rounded-pill bg-surface-subtle overflow-hidden">
          <div className="w-2/3 h-full bg-accent animate-pulse" />
        </div>
      </div>
    );
  }

  if (!pdfDoc || numPages === 0) return null;

  return (
    <div className="flex flex-col items-center gap-6">
      {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNum) => {
        const hl = highlights.find((h) => h.page_or_sheet_number === pageNum);
        return (
          <PdfPageCanvas
            key={pageNum}
            pdfDoc={pdfDoc}
            pageNumber={pageNum}
            zoom={zoom}
            nightMode={nightMode}
            highlight={hl}
            dockOpen={dockOpen}
            onSelectPage={onSelectPage}
          />
        );
      })}
    </div>
  );
}
