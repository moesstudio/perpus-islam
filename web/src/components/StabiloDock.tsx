import { Check, Eraser, Hand, Highlighter, Undo2 } from "lucide-react";
import { StabiloColor } from "../lib/api";

const COLORS: { id: StabiloColor; label: string; cls: string }[] = [
  { id: "yellow", label: "Stabilo kuning", cls: "swatch-yellow" },
  { id: "green", label: "Stabilo hijau", cls: "swatch-green" },
  { id: "pink", label: "Stabilo merah muda", cls: "swatch-pink" },
  { id: "blue", label: "Stabilo biru", cls: "swatch-blue" },
  { id: "orange", label: "Stabilo oranye", cls: "swatch-orange" },
];

export type StabiloTool = "scroll" | "highlight" | "erase";

export function StabiloDock({
  open,
  onToggleOpen,
  activeColor,
  onSelectColor,
  activeTool,
  onSelectTool,
  canUndo,
  onUndo,
}: {
  open: boolean;
  onToggleOpen: (next: boolean) => void;
  activeColor: StabiloColor;
  onSelectColor: (c: StabiloColor) => void;
  activeTool: StabiloTool;
  onSelectTool: (t: StabiloTool) => void;
  canUndo: boolean;
  onUndo: () => void;
}) {
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => onToggleOpen(true)}
        aria-label="Buka alat Stabilo"
        className="fixed left-5 bottom-6 z-40 w-12 h-12 rounded-pill bg-gold-surface border border-gold text-gold shadow-glass-float flex items-center justify-center hover:scale-105 transition-transform"
      >
        <Highlighter className="w-5 h-5" aria-hidden="true" />
      </button>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-5 z-40 px-4 pointer-events-none">
      <div
        role="toolbar"
        aria-label="Alat Stabilo lima warna"
        className="pointer-events-auto liquid-glass-strong max-w-xl mx-auto rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-center sm:justify-between gap-2.5 sm:gap-3"
      >
        <div className="flex items-center gap-2">
          {COLORS.map((c) => {
            const pressed = activeColor === c.id && activeTool === "highlight";
            return (
              <button
                key={c.id}
                type="button"
                aria-label={c.label}
                aria-pressed={pressed}
                onClick={() => {
                  onSelectColor(c.id);
                  onSelectTool("highlight");
                }}
                className={`w-8 h-8 sm:w-7 sm:h-7 rounded-pill border-2 border-surface ${c.cls} transition-transform ${
                  pressed ? "scale-110 ring-2 ring-focus" : ""
                }`}
              />
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={activeTool === "scroll"}
            onClick={() => onSelectTool("scroll")}
            className={`h-8 px-3 rounded-pill text-xs font-semibold inline-flex items-center gap-1 border ${
              activeTool === "scroll"
                ? "bg-accent text-on-accent border-accent"
                : "bg-surface text-text border-border"
            }`}
          >
            <Hand className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Geser</span>
          </button>

          <button
            type="button"
            aria-pressed={activeTool === "highlight"}
            onClick={() => onSelectTool("highlight")}
            className={`h-8 px-3 rounded-pill text-xs font-semibold inline-flex items-center gap-1 border ${
              activeTool === "highlight"
                ? "bg-accent text-on-accent border-accent"
                : "bg-surface text-text border-border"
            }`}
          >
            <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Stabilo</span>
          </button>

          <button
            type="button"
            aria-pressed={activeTool === "erase"}
            onClick={() => onSelectTool("erase")}
            className={`h-8 px-3 rounded-pill text-xs font-semibold inline-flex items-center gap-1 border ${
              activeTool === "erase"
                ? "bg-danger-surface text-danger border-danger"
                : "bg-surface text-text border-border"
            }`}
          >
            <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Hapus</span>
          </button>

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="h-8 px-3 rounded-pill text-xs font-semibold inline-flex items-center gap-1 border border-border bg-surface text-text disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Urung</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            className="h-8 px-3 rounded-pill text-xs font-semibold inline-flex items-center gap-1 bg-success text-on-accent"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Selesai</span>
          </button>
        </div>
      </div>
    </div>
  );
}
