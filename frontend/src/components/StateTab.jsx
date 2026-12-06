
import { RefreshCw } from "lucide-react";
import JsonViewer from "./JsonViewer";
import { EmptyState, ErrorBanner, LoadingState } from "./StateFeedback";

export default function StateTab({
  incidentId,
  stateData,
  loading,
  error,
  onRefresh,
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-[12px] text-muted">
          {stateData && stateData.state_snapshot === null
            ? "No investigation state is available yet. Run the investigation to generate one."
            : "Latest saved checkpoint and investigation state."}
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium text-ink bg-surface border border-border rounded-[4px] hover:bg-neutral-bg disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {error && <ErrorBanner error={error} onRetry={onRefresh} />}

      {loading && !stateData ? (
        <LoadingState message="Loading investigation state..." />
      ) : !stateData && !error ? (
        <EmptyState
          title="No State Available"
          description="Investigation state could not be loaded for this incident."
        />
      ) : stateData ? (
        <JsonViewer
          data={stateData}
          label={`GET /api/incidents/${incidentId.slice(0, 8)}.../state`}
        />
      ) : null}
    </div>
  );
}

