import { useEffect } from "react";
import { X } from "lucide-react";

export function FilterSheetModal({
  open,
  title,
  options,
  selected,
  onSelect,
  onClose,
}: {
  open: boolean;
  title: string;
  options: { value: string; label: string; count?: number }[];
  selected: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-text/30 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="filter-sheet-title"
        className="liquid-glass-strong w-full sm:max-w-md max-h-[75dvh] rounded-t-xl sm:rounded-xl p-5 flex flex-col gap-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="filter-sheet-title" className="text-lg font-bold text-text m-0">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-md flex items-center justify-center text-text hover:bg-surface-subtle"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto flex flex-col gap-1.5 pr-1">
          {options.map((opt) => {
            const active = selected === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onSelect(opt.value);
                  onClose();
                }}
                className={`min-h-[42px] px-3.5 rounded-md flex items-center justify-between text-sm font-semibold transition-colors ${
                  active
                    ? "bg-accent text-on-accent"
                    : "bg-surface text-text hover:bg-surface-subtle"
                }`}
              >
                <span>{opt.label}</span>
                {typeof opt.count === "number" && (
                  <span className={`tabular-nums text-xs ${active ? "text-on-accent" : "text-muted"}`}>
                    {opt.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
