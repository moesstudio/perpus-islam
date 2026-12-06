import { useEffect, useState } from "react";

export function PageJumpModal({
  open,
  title,
  max,
  current,
  onJump,
  onClose,
}: {
  open: boolean;
  title: string;
  max: number;
  current: number;
  onJump: (target: number) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(String(current));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue(String(current));
    setError(null);
  }, [current, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(value);
    if (!Number.isInteger(num) || num < 1 || num > max) {
      setError(`Masukkan nomor antara 1 sampai ${max}.`);
      return;
    }
    onJump(num);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] bg-text/30 flex items-center justify-center p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="jump-modal-title"
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-strong w-full max-w-sm rounded-xl p-5 flex flex-col gap-4"
      >
        <h2 id="jump-modal-title" className="text-lg font-bold text-text m-0">
          {title}
        </h2>
        <p className="text-sm text-muted m-0">Masukkan nomor 1 sampai {max}.</p>
        <input
          type="number"
          min={1}
          max={max}
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-10 px-3 rounded-md border border-border-input bg-surface text-text text-sm tabular-nums"
        />
        {error && <p className="text-xs text-danger m-0">{error}</p>}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-pill border border-border bg-surface text-text text-sm font-semibold"
          >
            Batal
          </button>
          <button
            type="submit"
            className="h-10 px-5 rounded-pill bg-accent text-on-accent text-sm font-semibold"
          >
            Buka
          </button>
        </div>
      </form>
    </div>
  );
}
