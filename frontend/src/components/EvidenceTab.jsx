
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Upload } from "lucide-react";
import { listEvidence, uploadEvidence } from "../api/client";
import IdPill from "./IdPill";
import EvidenceDrawer from "./EvidenceDrawer";
import { EmptyState, ErrorBanner, LoadingState } from "./StateFeedback";
import { formatDateTime, formatScore } from "../utils/format";

const PAGE_LIMIT = 100;

export default function EvidenceTab({ incidentId, onEvidenceUploaded }) {
  const fileInputRef = useRef(null);
  const [items, setItems] = useState([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [dragging, setDragging] = useState(false);
  const [deduplicate, setDeduplicate] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadResult, setUploadResult] = useState(null);

  const [selectedItem, setSelectedItem] = useState(null);

  const fetchEvidence = useCallback(
    async (targetOffset) => {
      setLoading(true);
      setError(null);
      try {
        const data = await listEvidence(incidentId, {
          limit: PAGE_LIMIT,
          offset: targetOffset,
        });
        setItems(Array.isArray(data) ? data : []);
      } catch (err) {
        setError(err.message || "Unable to load evidence records");
      } finally {
        setLoading(false);
      }
    },
    [incidentId]
  );

  useEffect(() => {
    fetchEvidence(offset);
  }, [fetchEvidence, offset]);

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setUploading(true);
    setUploadError(null);
    setUploadResult(null);

    try {
      const res = await uploadEvidence(incidentId, files, { deduplicate });
      const added = res.inserted_count ?? 0;
      const skipped = res.skipped_count ?? 0;
      setUploadResult(
        `${added} added, ${skipped} ${
          skipped === 1 ? "duplicate" : "duplicates"
        } skipped`
      );
      setOffset(0);
      await fetchEvidence(0);
      if (onEvidenceUploaded) {
        onEvidenceUploaded();
      }
    } catch (err) {
      setUploadError(err.message || "Unable to upload evidence files");
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (uploading) return;
    handleFiles(e.dataTransfer.files);
  };

  const hasPrev = offset > 0;
  const hasNext = items.length === PAGE_LIMIT;

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`bg-surface border border-dashed rounded-[8px] p-4 ${
          dragging ? "border-accent bg-surface-muted" : "border-border-strong"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-[4px] bg-bg border border-border text-accent">
              {uploading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Upload size={16} />
              )}
            </div>
            <div>
              <div className="text-[13px] font-medium text-ink">
                {uploading
                  ? "Uploading evidence files..."
                  : "Drop files here or select files to upload"}
              </div>
              <div className="text-[12px] text-muted">
                Supported formats: .json, .jsonl, .csv, .log, and .txt
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-[12px] text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={deduplicate}
                onChange={(e) => setDeduplicate(e.target.checked)}
                className="rounded border-border-strong accent-accent"
              />
              <span>Skip duplicate files</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".json,.jsonl,.csv,.txt,.log"
              onChange={(e) => handleFiles(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-[13px] font-medium text-accent-contrast bg-accent hover:bg-accent-hover rounded-[5px] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              Select Files
            </button>
          </div>
        </div>

        {uploadResult && (
          <div className="mt-3 pt-2.5 border-t border-border text-[12px] font-medium text-success">
            {uploadResult}
          </div>
        )}
      </div>

      {uploadError && <ErrorBanner error={uploadError} />}
      {error && (
        <ErrorBanner error={error} onRetry={() => fetchEvidence(offset)} />
      )}

      {loading ? (
        <LoadingState message="Loading evidence records..." />
      ) : items.length === 0 && !error ? (
        <EmptyState
          title="No Evidence Added"
          description="Upload log or telemetry files above to attach supporting evidence to this incident."
        />
      ) : (
        <div className="bg-surface border border-border rounded-[8px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-surface-muted text-[12px] font-medium text-muted">
                  <th className="py-2 px-3 w-36">Evidence Type</th>
                  <th className="py-2 px-3 w-40">Source</th>
                  <th className="py-2 px-3 w-36">Source Record ID</th>
                  <th className="py-2 px-3 w-40">Event Time</th>
                  <th className="py-2 px-3">Evidence Excerpt</th>
                  <th className="py-2 px-3 w-24 text-right">Reliability Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-[13px]">
                {items.map((item) => (
                  <tr
                    key={item.evidence_id}
                    onClick={() => setSelectedItem(item)}
                    className="hover:bg-bg cursor-pointer"
                  >
                    <td className="py-2 px-3 font-mono text-[12px] text-ink whitespace-nowrap">
                      {item.evidence_type}
                    </td>
                    <td className="py-2 px-3 text-muted truncate max-w-[160px]">
                      {item.source_name || item.source_type || "—"}
                    </td>
                    <td className="py-2 px-3">
                      {item.source_record_id ? (
                        <IdPill id={item.source_record_id} short={false} />
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-[12px] text-muted whitespace-nowrap">
                      {formatDateTime(item.event_time)}
                    </td>
                    <td className="py-2 px-3 text-muted max-w-md truncate">
                      {item.excerpt || "—"}
                    </td>
                    <td className="py-2 px-3 font-mono text-[12px] text-ink text-right">
                      {formatScore(item.reliability_score)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between px-3 py-2 border-t border-border bg-surface-muted text-[12px] text-muted">
            <span>
              Showing {items.length} items{offset > 0 ? ` (offset ${offset})` : ""}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_LIMIT))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] bg-surface border border-border text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-neutral-bg cursor-pointer"
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setOffset((prev) => prev + PAGE_LIMIT)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] bg-surface border border-border text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-neutral-bg cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      <EvidenceDrawer
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
      />
    </div>
  );
}
