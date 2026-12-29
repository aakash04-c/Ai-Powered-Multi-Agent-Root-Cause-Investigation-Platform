
import { RefreshCw, Database, Activity } from "lucide-react";
import JsonViewer from "./JsonViewer";
import { EmptyState, ErrorBanner, LoadingState } from "./StateFeedback";
import "./StateTab.css";

export default function StateTab({
  incidentId,
  stateData,
  loading,
  error,
  onRefresh,
}) {
  return (
    <div className="state-tab space-y-3">
      <div className="state-tab-header">
        <div className="state-tab-info">
          <div className="state-tab-icon">
            <Database size={19} />
          </div>

          <div>
            <div className="state-tab-heading">
              Investigation State
            </div>

            <div className="state-tab-description">
              {stateData && stateData.state_snapshot === null
                ? "No investigation state is available yet. Run the investigation to generate one."
                : "Latest saved checkpoint and investigation state."}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="state-refresh-button"
        >
          <RefreshCw
            size={16}
            className={loading ? "animate-spin" : ""}
          />
          <span>Refresh State</span>
        </button>
      </div>

      {error && <ErrorBanner error={error} onRetry={onRefresh} />}

      {loading && !stateData ? (
        <div className="state-content-panel">
          <LoadingState message="Loading investigation state..." />
        </div>
      ) : !stateData && !error ? (
        <div className="state-content-panel">
          <EmptyState
            title="No State Available"
            description="Investigation state could not be loaded for this incident."
          />
        </div>
      ) : stateData ? (
        <div className="state-json-panel">
          <div className="state-json-heading">
            <div className="state-json-title">
              <Activity size={17} />
              <span>Checkpoint Data</span>
            </div>

            <span className="state-json-status">
              Latest Snapshot
            </span>
          </div>

          <div className="state-json-viewer">
            <JsonViewer
              data={stateData}
              label={`GET /api/incidents/${incidentId.slice(0, 8)}.../state`}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
