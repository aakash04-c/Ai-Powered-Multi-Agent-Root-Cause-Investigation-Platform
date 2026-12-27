
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  deleteEvidenceBySource,
  deleteEvidenceItem,
  listEvidence,
  reclassifyEvidenceBySource,
  reclassifyEvidenceItem,
  uploadEvidence,
} from "../api/client";
import IdPill from "./IdPill";
import EvidenceDrawer from "./EvidenceDrawer";
import { EmptyState, ErrorBanner, LoadingState } from "./StateFeedback";
import { formatDateTime, formatScore } from "../utils/format";

const PAGE_LIMIT = 200;

const EVIDENCE_TYPE_OPTIONS = [
  { value: "ticket", label: "Jira Tickets" },
  { value: "slack_message", label: "Slack Messages" },
  { value: "application_log", label: "Application Logs" },
  { value: "metric", label: "Metrics" },
  { value: "deployment_log", label: "Deployment Log" },
  { value: "generic", label: "Generic" },
];

function guessEvidenceType(filename = "") {
  const name = filename.toLowerCase();
  if (name.includes("jira") || name.includes("ticket")) return "ticket";
  if (name.includes("slack")) return "slack_message";
  if (name.includes("metric") || name.includes("datadog") || name.includes("prometheus") || name.endsWith(".csv")) {
    return "metric";
  }
  if (
    name.includes("deploy") ||
    name.includes("git") ||
    name.includes("pr") ||
    name.includes("release") ||
    name.includes("commit")
  ) {
    return "deployment_log";
  }
  if (name.includes("log") || name.includes("error") || name.includes("oom") || name.endsWith(".log") || name.endsWith(".jsonl")) {
    return "application_log";
  }
  return "generic";
}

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

  const [pendingFiles, setPendingFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [actionNotice, setActionNotice] = useState(null);

  useEffect(() => {
    setPendingFiles([]);
    setSelectedFile(null);
    setSelectedItem(null);
    setConfirmDeleteFile(null);
    setActionError(null);
    setActionNotice(null);
    setUploadResult(null);
    setOffset(0);
  }, [incidentId]);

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

  const handleStageFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;
    setUploadError(null);
    setUploadResult(null);

    setPendingFiles((prev) => {
      const seen = new Set(prev.map((entry) => `${entry.file.name}:${entry.file.size}`));
      const next = [...prev];
      for (const f of incoming) {
        const key = `${f.name}:${f.size}`;
        if (!seen.has(key)) {
          seen.add(key);
          next.push({ file: f, fileType: guessEvidenceType(f.name) });
        }
      }
      return next;
    });

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handlePendingFileTypeChange = (targetFile, nextType) => {
    setPendingFiles((prev) =>
      prev.map((entry) =>
        entry.file.name === targetFile.name && entry.file.size === targetFile.size
          ? { ...entry, fileType: nextType }
          : entry
      )
    );
  };

  const handleRemovePendingFile = (targetFile) => {
    setPendingFiles((prev) =>
      prev.filter(
        (entry) =>
          !(entry.file.name === targetFile.name && entry.file.size === targetFile.size)
      )
    );
  };

  const handleUploadPending = async () => {
    if (pendingFiles.length === 0 || uploading) return;

    setUploading(true);
    setUploadError(null);
    setUploadResult(null);

    try {
      const res = await uploadEvidence(
        incidentId,
        pendingFiles.map((entry) => entry.file),
        {
          deduplicate,
          updateOnTypeChange: true,
          evidenceTypes: pendingFiles.map((entry) => entry.fileType),
        }
      );
      const added = res.inserted_count ?? 0;
      const updated = res.updated_count ?? 0;
      const skipped = res.skipped_count ?? 0;
      setUploadResult({ added, updated, skipped });
      setActionNotice(null);
      setActionError(null);
      setPendingFiles([]);
      setOffset(0);
      await fetchEvidence(0);
      if (onEvidenceUploaded) {
        onEvidenceUploaded();
      }
    } catch (err) {
      setUploadError(err.message || "Unable to upload evidence files");
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (uploading) return;
    handleStageFiles(e.dataTransfer.files);
  };

  const handleReclassifyFile = async (sourceName, nextType) => {
    if (!nextType || busyKey) return;
    setBusyKey(`file:${sourceName}`);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await reclassifyEvidenceBySource(incidentId, sourceName, nextType);
      const label =
        EVIDENCE_TYPE_OPTIONS.find((opt) => opt.value === nextType)?.label || nextType;
      setActionNotice(
        `Re-classified ${res.updated_count} ${
          res.updated_count === 1 ? "record" : "records"
        } in ${sourceName} as ${label}.`
      );
      await fetchEvidence(offset);
      if (onEvidenceUploaded) onEvidenceUploaded();
    } catch (err) {
      setActionError(err.message || `Unable to re-classify ${sourceName}`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteFile = async (sourceName) => {
    if (busyKey) return;
    setBusyKey(`delete-file:${sourceName}`);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await deleteEvidenceBySource(incidentId, sourceName);
      setConfirmDeleteFile(null);
      if (selectedFile === sourceName) setSelectedFile(null);
      if (selectedItem?.source_name === sourceName) setSelectedItem(null);
      setActionNotice(
        `Deleted ${res.deleted_count} ${
          res.deleted_count === 1 ? "record" : "records"
        } from ${sourceName}.`
      );
      await fetchEvidence(0);
      setOffset(0);
      if (onEvidenceUploaded) onEvidenceUploaded();
    } catch (err) {
      setActionError(err.message || `Unable to delete ${sourceName}`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleReclassifyItem = async (item, nextType) => {
    if (!nextType || nextType === item.evidence_type || busyKey) return;
    setBusyKey(`item:${item.evidence_id}`);
    setActionError(null);
    setActionNotice(null);
    try {
      const updated = await reclassifyEvidenceItem(
        incidentId,
        item.evidence_id,
        nextType
      );
      setItems((prev) =>
        prev.map((row) =>
          row.evidence_id === updated.evidence_id ? updated : row
        )
      );
      if (selectedItem?.evidence_id === updated.evidence_id) {
        setSelectedItem(updated);
      }
      const label =
        EVIDENCE_TYPE_OPTIONS.find((opt) => opt.value === nextType)?.label || nextType;
      setActionNotice(`Record re-classified as ${label}.`);
      if (onEvidenceUploaded) onEvidenceUploaded();
    } catch (err) {
      setActionError(err.message || "Unable to re-classify evidence record");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteItem = async (item) => {
    if (busyKey) return;
    setBusyKey(`delete-item:${item.evidence_id}`);
    setActionError(null);
    setActionNotice(null);
    try {
      await deleteEvidenceItem(incidentId, item.evidence_id);
      setItems((prev) =>
        prev.filter((row) => row.evidence_id !== item.evidence_id)
      );
      if (selectedItem?.evidence_id === item.evidence_id) {
        setSelectedItem(null);
      }
      setActionNotice("Deleted 1 evidence record.");
      if (onEvidenceUploaded) onEvidenceUploaded();
    } catch (err) {
      setActionError(err.message || "Unable to delete evidence record");
    } finally {
      setBusyKey(null);
    }
  };

  const hasPrev = offset > 0;
  const hasNext = items.length === PAGE_LIMIT;

  const groupedFiles = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const fileName = item.source_name || item.source_type || "Unknown Source";
      if (!map.has(fileName)) {
        map.set(fileName, {
          fileName,
          evidenceTypes: new Set(),
          records: [],
          latestIngestedAt: item.ingested_at || item.event_time || null,
        });
      }
      const group = map.get(fileName);
      if (item.evidence_type) {
        group.evidenceTypes.add(item.evidence_type);
      }
      group.records.push(item);
      const ts = item.ingested_at || item.event_time;
      if (ts && (!group.latestIngestedAt || ts > group.latestIngestedAt)) {
        group.latestIngestedAt = ts;
      }
    }
    return Array.from(map.values()).map((g) => ({
      ...g,
      evidenceTypes: Array.from(g.evidenceTypes),
    }));
  }, [items]);

  const activeFileGroup = useMemo(() => {
    if (!selectedFile) return null;
    return groupedFiles.find((g) => g.fileName === selectedFile) || null;
  }, [groupedFiles, selectedFile]);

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
            <button
              type="button"
              disabled={uploading || pendingFiles.length === 0}
              onClick={handleUploadPending}
              title={
                pendingFiles.length > 0
                  ? `Upload ${pendingFiles.length} selected file(s)`
                  : "Select files first to upload"
              }
              className={`p-2 rounded-[4px] border transition-colors ${
                pendingFiles.length > 0 && !uploading
                  ? "bg-accent border-accent text-accent-contrast hover:bg-accent-hover cursor-pointer"
                  : "bg-bg border-border text-accent opacity-70 cursor-default"
              }`}
            >
              {uploading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Upload size={16} />
              )}
            </button>
            <div>
              <div className="text-[13px] font-medium text-ink">
                {uploading
                  ? "Uploading evidence files..."
                  : pendingFiles.length > 0
                    ? `${pendingFiles.length} ${
                        pendingFiles.length === 1 ? "file" : "files"
                      } ready to upload`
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
              onChange={(e) => handleStageFiles(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-[13px] font-medium text-ink bg-surface border border-border-strong hover:bg-neutral-bg rounded-[5px] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              Select Files
            </button>
          </div>
        </div>

        {pendingFiles.length > 0 && (
          <div className="mt-3 pt-3 border-t border-border space-y-3">
            <div className="space-y-2">
              {pendingFiles.map(({ file, fileType }) => (
                <div
                  key={`${file.name}:${file.size}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-[5px] bg-bg border border-border"
                >
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-mono text-ink min-w-0 truncate">
                    <FileText size={13} className="text-accent shrink-0" />
                    <span className="truncate">{file.name}</span>
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`File type for ${file.name}`}
                      disabled={uploading}
                      value={fileType}
                      onChange={(e) =>
                        handlePendingFileTypeChange(file, e.target.value)
                      }
                      className="px-2 py-1 text-[12px] text-ink bg-surface border border-border-strong rounded-[4px] focus:outline-none focus:border-accent disabled:opacity-60 cursor-pointer"
                    >
                      {EVIDENCE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => handleRemovePendingFile(file)}
                      aria-label={`Remove ${file.name}`}
                      className="p-0.5 text-muted hover:text-danger cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setPendingFiles([])}
                className="px-2.5 py-1.5 text-[12px] font-medium text-muted hover:text-ink cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={handleUploadPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-accent-contrast bg-accent hover:bg-accent-hover rounded-[5px] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {uploading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Upload size={14} />
                )}
                <span>Upload Files ({pendingFiles.length})</span>
              </button>
            </div>
          </div>
        )}

        {uploadResult && (() => {
          const { added, updated, skipped } = uploadResult;
          const isOnlySkipped = skipped > 0 && added === 0 && updated === 0;
          const parts = [
            `${added} added`,
            ...(updated > 0 ? [`${updated} updated`] : []),
            `${skipped} ${skipped === 1 ? "duplicate" : "duplicates"} skipped`,
          ];
          return (
            <div
              role="status"
              className={`mt-3 flex items-start justify-between gap-3 rounded-[6px] border px-3.5 py-2.5 text-[13px] ${
                isOnlySkipped
                  ? "bg-warning-bg border-warning-border text-warning"
                  : "bg-success-bg border-success-border text-success"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {isOnlySkipped ? (
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                ) : (
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                )}
                <div>
                  <div className="font-semibold">
                    {parts.join(" · ")}
                  </div>
                  {isOnlySkipped && (
                    <div className="mt-0.5 text-[12px] opacity-90">
                      Matching records already exist with the same category. Change a file&apos;s category below, delete it, or uncheck &ldquo;Skip duplicate files&rdquo; to re-import.
                    </div>
                  )}
                  {!isOnlySkipped && updated > 0 && (
                    <div className="mt-0.5 text-[12px] opacity-90">
                      Existing duplicate records were re-normalized to match the newly selected category.
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUploadResult(null)}
                aria-label="Dismiss upload summary"
                className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          );
        })()}
      </div>

      {uploadError && <ErrorBanner error={uploadError} />}
      {actionError && <ErrorBanner error={actionError} />}
      {actionNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-[6px] border border-success-border bg-success-bg px-3.5 py-2 text-[12px] font-medium text-success"
        >
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            aria-label="Dismiss notification"
            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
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
      ) : !activeFileGroup ? (
        <div className="bg-surface border border-border rounded-[8px] overflow-hidden">
          <div className="px-3 py-2 border-b border-border bg-surface-muted flex items-center justify-between text-[12px] font-medium text-muted">
            <span>Uploaded Evidence Files ({groupedFiles.length})</span>
            <span>Click a file to view normalized records</span>
          </div>
          <div className="divide-y divide-border">
            {groupedFiles.map((fileGroup) => {
              const singleType =
                fileGroup.evidenceTypes.length === 1
                  ? fileGroup.evidenceTypes[0]
                  : "";
              const isConfirming = confirmDeleteFile === fileGroup.fileName;
              const isFileBusy =
                busyKey === `file:${fileGroup.fileName}` ||
                busyKey === `delete-file:${fileGroup.fileName}`;

              return (
                <div
                  key={fileGroup.fileName}
                  className="px-4 py-3 hover:bg-bg flex flex-wrap items-center justify-between gap-3 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFile(fileGroup.fileName)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="p-2 rounded-[4px] bg-bg border border-border text-accent shrink-0">
                      <FileText size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-ink truncate">
                        {fileGroup.fileName}
                      </div>
                      <div className="text-[12px] text-muted font-mono truncate">
                        {fileGroup.evidenceTypes.join(", ") || "generic"}
                        {" · "}
                        {fileGroup.records.length}{" "}
                        {fileGroup.records.length === 1 ? "record" : "records"}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0 text-[12px]">
                    <select
                      aria-label={`Change category for ${fileGroup.fileName}`}
                      disabled={isFileBusy || Boolean(busyKey)}
                      value={singleType}
                      onChange={(e) =>
                        handleReclassifyFile(fileGroup.fileName, e.target.value)
                      }
                      className="px-2 py-1 text-[12px] text-ink bg-surface border border-border-strong rounded-[4px] focus:outline-none focus:border-accent disabled:opacity-60 cursor-pointer"
                    >
                      {!singleType && (
                        <option value="" disabled>
                          Mixed types
                        </option>
                      )}
                      {EVIDENCE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isFileBusy}
                          onClick={() => handleDeleteFile(fileGroup.fileName)}
                          className="px-2 py-1 rounded-[4px] bg-danger text-white text-[12px] font-medium hover:opacity-90 disabled:opacity-60 cursor-pointer"
                        >
                          {isFileBusy ? "Deleting..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          disabled={isFileBusy}
                          onClick={() => setConfirmDeleteFile(null)}
                          className="px-2 py-1 rounded-[4px] border border-border bg-surface text-muted text-[12px] hover:text-ink cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => setConfirmDeleteFile(fileGroup.fileName)}
                        title={`Delete all records from ${fileGroup.fileName}`}
                        aria-label={`Delete ${fileGroup.fileName}`}
                        className="p-1.5 rounded-[4px] border border-border bg-surface text-muted hover:text-danger hover:border-danger-border hover:bg-danger-bg disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}

                    <span className="text-muted font-mono hidden md:inline ml-1">
                      {formatDateTime(fileGroup.latestIngestedAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedFile(fileGroup.fileName)}
                      aria-label={`Open ${fileGroup.fileName}`}
                      className="p-1 text-muted hover:text-ink cursor-pointer"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {(hasPrev || hasNext) && (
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
          )}
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-[8px] overflow-hidden">
          <div className="px-3 py-2.5 border-b border-border bg-surface-muted flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[12px] font-medium rounded-[4px] bg-surface border border-border text-ink hover:bg-neutral-bg cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Back to Files</span>
              </button>
              <span className="text-[13px] font-medium text-ink truncate">
                {activeFileGroup.fileName}
              </span>
            </div>
            <span className="text-[12px] font-mono text-muted">
              {activeFileGroup.records.length}{" "}
              {activeFileGroup.records.length === 1 ? "record" : "records"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-surface-muted text-[12px] font-medium text-muted">
                  <th className="py-2 px-3 w-40">Evidence Type</th>
                  <th className="py-2 px-3 w-40">Source</th>
                  <th className="py-2 px-3 w-36">Source Record ID</th>
                  <th className="py-2 px-3 w-40">Event Time</th>
                  <th className="py-2 px-3">Evidence Excerpt</th>
                  <th className="py-2 px-3 w-24 text-right">Reliability Score</th>
                  <th className="py-2 px-3 w-12 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-[13px]">
                {activeFileGroup.records.map((item) => {
                  const isRowBusy =
                    busyKey === `item:${item.evidence_id}` ||
                    busyKey === `delete-item:${item.evidence_id}`;
                  return (
                    <tr
                      key={item.evidence_id}
                      onClick={() => setSelectedItem(item)}
                      className="hover:bg-bg cursor-pointer"
                    >
                      <td
                        className="py-2 px-3 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          aria-label={`Evidence type for ${item.evidence_id}`}
                          disabled={isRowBusy || Boolean(busyKey)}
                          value={item.evidence_type}
                          onChange={(e) =>
                            handleReclassifyItem(item, e.target.value)
                          }
                          className="px-2 py-1 text-[12px] font-mono text-ink bg-surface border border-border rounded-[4px] focus:outline-none focus:border-accent disabled:opacity-60 cursor-pointer"
                        >
                          {!EVIDENCE_TYPE_OPTIONS.some(
                            (opt) => opt.value === item.evidence_type
                          ) && (
                            <option value={item.evidence_type}>
                              {item.evidence_type}
                            </option>
                          )}
                          {EVIDENCE_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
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
                      <td
                        className="py-2 px-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={isRowBusy || Boolean(busyKey)}
                          onClick={() => handleDeleteItem(item)}
                          title="Delete evidence record"
                          aria-label={`Delete evidence ${item.evidence_id}`}
                          className="p-1 rounded-[4px] text-muted hover:text-danger hover:bg-danger-bg disabled:opacity-50 cursor-pointer"
                        >
                          {isRowBusy ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Trash2 size={14} />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
