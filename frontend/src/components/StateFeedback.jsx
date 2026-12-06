
import { AlertCircle, Loader2 } from "lucide-react";

export function LoadingState({ message = "Loading..." }) {
  return (
    <div className="flex items-center gap-2 py-8 px-4 bg-surface border border-border rounded-[8px] text-muted">
      <Loader2 size={16} className="animate-spin text-accent" />
      <span>{message}</span>
    </div>
  );
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  const text =
    typeof error === "string" ? error : error.message || "Something went wrong.";

  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 px-3 py-2.5 bg-danger-bg border border-danger-border rounded-[6px] text-danger"
    >
      <div className="flex items-start gap-2 min-w-0">
        <AlertCircle size={16} className="shrink-0 mt-0.5" />
        <span className="break-words whitespace-pre-wrap">{text}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 px-2.5 py-1 text-[12px] font-medium rounded-[4px] bg-surface border border-danger-border text-danger hover:bg-danger-bg cursor-pointer"
        >
          Try Again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="py-10 px-4 text-center bg-surface border border-border rounded-[8px]">
      <p className="text-[13px] font-medium text-ink">{title}</p>
      {description && (
        <p className="mt-1 text-[13px] text-muted">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
