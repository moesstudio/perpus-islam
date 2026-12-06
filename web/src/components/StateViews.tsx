import { AlertCircle, BookX } from "lucide-react";

export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true" aria-label="Memuat data">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="bg-surface border border-border rounded-lg p-4 shadow-card flex flex-col gap-3">
          <div className="aspect-[3/4] rounded-md bg-surface-subtle animate-pulse" />
          <div className="h-4 w-3/4 rounded-pill bg-surface-subtle animate-pulse" />
          <div className="h-3 w-1/2 rounded-pill bg-surface-subtle animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export function EmptyStateCard({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-surface border border-border rounded-xl p-8 shadow-card max-w-md mx-auto text-center flex flex-col items-center gap-3">
      <div className="w-12 h-12 rounded-pill bg-surface-subtle text-accent flex items-center justify-center">
        <BookX className="w-6 h-6" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-bold text-text m-0">{title}</h3>
      <p className="text-sm text-muted m-0">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 h-10 px-5 rounded-pill bg-accent text-on-accent font-semibold text-sm hover:bg-accent-hover transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="bg-danger-surface border border-danger rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-danger"
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="h-9 px-4 rounded-pill border border-danger text-danger text-sm font-semibold hover:bg-surface transition-colors"
        >
          Muat ulang
        </button>
      )}
    </div>
  );
}
