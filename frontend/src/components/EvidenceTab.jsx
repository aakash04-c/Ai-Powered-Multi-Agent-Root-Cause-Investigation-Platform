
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
  FolderOpen,
  Database,
  ShieldCheck,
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
import "./EvidenceTab.css";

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

  if (
    name.includes("metric") ||
    name.includes("datadog") ||
    name.includes("prometheus") ||
    name.endsWith(".csv")
  ) {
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

  if (
    name.includes("log") ||
    name.includes("error") ||
    name.includes("oom") ||
    name.endsWith(".log") ||
    name.endsWith(".jsonl")
  ) {
    return "application_log";
  }

  return "generic";
}

function getEvidenceTypeLabel(type) {
  return (
    EVIDENCE_TYPE_OPTIONS.find((option) => option.value === type)?.label ||
    type ||
    "Generic"
  );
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
      const seen = new Set(
        prev.map((entry) => `${entry.file.name}:${entry.file.size}`)
      );

      const next = [...prev];

      for (const file of incoming) {
        const key = `${file.name}:${file.size}`;

        if (!seen.has(key)) {
          seen.add(key);
          next.push({
            file,
            fileType: guessEvidenceType(file.name),
          });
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
        entry.file.name === targetFile.name &&
        entry.file.size === targetFile.size
          ? { ...entry, fileType: nextType }
          : entry
      )
    );
  };

  const handleRemovePendingFile = (targetFile) => {
    setPendingFiles((prev) =>
      prev.filter(
        (entry) =>
          !(
            entry.file.name === targetFile.name &&
            entry.file.size === targetFile.size
          )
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

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);

    if (uploading) return;

    handleStageFiles(event.dataTransfer.files);
  };

  const handleReclassifyFile = async (sourceName, nextType) => {
    if (!nextType || busyKey) return;

    setBusyKey(`file:${sourceName}`);
    setActionError(null);
    setActionNotice(null);

    try {
      const res = await reclassifyEvidenceBySource(
        incidentId,
        sourceName,
        nextType
      );

      const label = getEvidenceTypeLabel(nextType);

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

      if (selectedFile === sourceName) {
        setSelectedFile(null);
      }

      if (selectedItem?.source_name === sourceName) {
        setSelectedItem(null);
      }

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

      setActionNotice(`Record re-classified as ${getEvidenceTypeLabel(nextType)}.`);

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
      const fileName =
        item.source_name || item.source_type || "Unknown Source";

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

      const timestamp = item.ingested_at || item.event_time;

      if (
        timestamp &&
        (!group.latestIngestedAt || timestamp > group.latestIngestedAt)
      ) {
        group.latestIngestedAt = timestamp;
      }
    }

    return Array.from(map.values()).map((group) => ({
      ...group,
      evidenceTypes: Array.from(group.evidenceTypes),
    }));
  }, [items]);

  const activeFileGroup = useMemo(() => {
    if (!selectedFile) return null;

    return groupedFiles.find((group) => group.fileName === selectedFile) || null;
  }, [groupedFiles, selectedFile]);

  return (
    <div className="evidence-tab">
      {/* Upload section */}
      <section
        className={`evidence-upload-panel ${
          dragging ? "evidence-upload-panel--dragging" : ""
        }`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <div className="evidence-upload-top">
          <div className="evidence-upload-intro">
            <div className="evidence-upload-icon">
              {uploading ? (
                <Loader2 className="evidence-spin" size={23} />
              ) : (
                <Upload size={23} />
              )}
            </div>

            <div>
              <div className="evidence-section-eyebrow">
                EVIDENCE INGESTION
              </div>

              <h3 className="evidence-upload-title">
                {uploading
                  ? "Uploading evidence..."
                  : pendingFiles.length > 0
                    ? `${pendingFiles.length} ${
                        pendingFiles.length === 1 ? "file" : "files"
                      } ready to upload`
                    : "Add incident evidence"}
              </h3>

              <p className="evidence-upload-description">
                Drag and drop your incident files here, or select files from
                your device.
              </p>
            </div>
          </div>

          <div className="evidence-upload-actions">
            <label className="evidence-deduplicate-option">
              <input
                type="checkbox"
                checked={deduplicate}
                onChange={(event) => setDeduplicate(event.target.checked)}
              />
              <span>Skip duplicate files</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".json,.jsonl,.csv,.txt,.log"
              onChange={(event) => handleStageFiles(event.target.files)}
              className="evidence-hidden-input"
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="evidence-secondary-button"
            >
              <FolderOpen size={16} />
              Select Files
            </button>

            <button
              type="button"
              disabled={uploading || pendingFiles.length === 0}
              onClick={handleUploadPending}
              className="evidence-primary-button"
            >
              {uploading ? (
                <Loader2 size={16} className="evidence-spin" />
              ) : (
                <Upload size={16} />
              )}
              {uploading ? "Uploading..." : "Upload"}
            </button>
          </div>
        </div>

        <div className="evidence-supported-formats">
          <ShieldCheck size={15} />
          <span>
            Supported formats: JSON, JSONL, CSV, LOG and TXT
          </span>
        </div>

        {pendingFiles.length > 0 && (
          <div className="evidence-pending-section">
            <div className="evidence-pending-heading">
              <div>
                <h4>Files ready for ingestion</h4>
                <p>Review each file and select its evidence category.</p>
              </div>

              <span className="evidence-count-pill">
                {pendingFiles.length} selected
              </span>
            </div>

            <div className="evidence-pending-list">
              {pendingFiles.map(({ file, fileType }) => (
                <div
                  key={`${file.name}:${file.size}`}
                  className="evidence-pending-file"
                >
                  <div className="evidence-pending-file-info">
                    <div className="evidence-file-icon">
                      <FileText size={17} />
                    </div>

                    <div className="evidence-pending-file-name">
                      <span title={file.name}>{file.name}</span>
                      <small>
                        {(file.size / 1024).toFixed(1)} KB
                      </small>
                    </div>
                  </div>

                  <div className="evidence-pending-file-actions">
                    <select
                      aria-label={`File type for ${file.name}`}
                      disabled={uploading}
                      value={fileType}
                      onChange={(event) =>
                        handlePendingFileTypeChange(file, event.target.value)
                      }
                      className="evidence-select"
                    >
                      {EVIDENCE_TYPE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => handleRemovePendingFile(file)}
                      aria-label={`Remove ${file.name}`}
                      className="evidence-icon-button evidence-remove-button"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="evidence-pending-footer">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setPendingFiles([])}
                className="evidence-text-button"
              >
                Clear all
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={handleUploadPending}
                className="evidence-primary-button"
              >
                {uploading ? (
                  <Loader2 size={15} className="evidence-spin" />
                ) : (
                  <Upload size={15} />
                )}
                Upload Files ({pendingFiles.length})
              </button>
            </div>
          </div>
        )}

        {uploadResult &&
          (() => {
            const { added, updated, skipped } = uploadResult;
            const isOnlySkipped =
              skipped > 0 && added === 0 && updated === 0;

            const parts = [
              `${added} added`,
              ...(updated > 0 ? [`${updated} updated`] : []),
              `${skipped} ${
                skipped === 1 ? "duplicate" : "duplicates"
              } skipped`,
            ];

            return (
              <div
                role="status"
                className={`evidence-upload-result ${
                  isOnlySkipped
                    ? "evidence-upload-result--warning"
                    : "evidence-upload-result--success"
                }`}
              >
                <div className="evidence-result-icon">
                  {isOnlySkipped ? (
                    <AlertTriangle size={18} />
                  ) : (
                    <CheckCircle2 size={18} />
                  )}
                </div>

                <div className="evidence-result-content">
                  <strong>{parts.join(" · ")}</strong>

                  {isOnlySkipped && (
                    <p>
                      Matching records already exist with the same category.
                      Change a file&apos;s category below, delete it, or
                      uncheck &ldquo;Skip duplicate files&rdquo; to re-import.
                    </p>
                  )}

                  {!isOnlySkipped && updated > 0 && (
                    <p>
                      Existing duplicate records were re-normalized to match
                      the newly selected category.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setUploadResult(null)}
                  aria-label="Dismiss upload summary"
                  className="evidence-icon-button"
                >
                  <X size={16} />
                </button>
              </div>
            );
          })()}
      </section>

      {/* Notifications */}
      {uploadError && <ErrorBanner error={uploadError} />}
      {actionError && <ErrorBanner error={actionError} />}

      {actionNotice && (
        <div role="status" className="evidence-action-notice">
          <CheckCircle2 size={17} />
          <span>{actionNotice}</span>

          <button
            type="button"
            onClick={() => setActionNotice(null)}
            aria-label="Dismiss notification"
            className="evidence-icon-button"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {error && (
        <ErrorBanner
          error={error}
          onRetry={() => fetchEvidence(offset)}
        />
      )}

      {/* Evidence content */}
      {loading ? (
        <div className="evidence-loading-panel">
          <LoadingState message="Loading evidence records..." />
        </div>
      ) : items.length === 0 && !error ? (
        <div className="evidence-empty-panel">
          <div className="evidence-empty-icon">
            <Database size={28} />
          </div>

          <EmptyState
            title="No Evidence Added"
            description="Upload log or telemetry files above to attach supporting evidence to this incident."
          />
        </div>
      ) : !activeFileGroup ? (
        <section className="evidence-files-panel">
          <div className="evidence-panel-heading">
            <div className="evidence-panel-heading-left">
              <div className="evidence-panel-icon">
                <FolderOpen size={19} />
              </div>

              <div>
                <h3>Uploaded Evidence Files</h3>
                <p>Manage your incident evidence sources.</p>
              </div>
            </div>

            <span className="evidence-count-pill">
              {groupedFiles.length}{" "}
              {groupedFiles.length === 1 ? "file" : "files"}
            </span>
          </div>

          <div className="evidence-files-list">
            {groupedFiles.map((fileGroup) => {
              const singleType =
                fileGroup.evidenceTypes.length === 1
                  ? fileGroup.evidenceTypes[0]
                  : "";

              const isConfirming =
                confirmDeleteFile === fileGroup.fileName;

              const isFileBusy =
                busyKey === `file:${fileGroup.fileName}` ||
                busyKey === `delete-file:${fileGroup.fileName}`;

              return (
                <div
                  key={fileGroup.fileName}
                  className="evidence-file-row"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFile(fileGroup.fileName)}
                    className="evidence-file-main"
                  >
                    <div className="evidence-file-icon evidence-file-icon--large">
                      <FileText size={20} />
                    </div>

                    <div className="evidence-file-details">
                      <strong title={fileGroup.fileName}>
                        {fileGroup.fileName}
                      </strong>

                      <span>
                        {fileGroup.evidenceTypes
                          .map(getEvidenceTypeLabel)
                          .join(", ") || "Generic"}
                        <span className="evidence-dot-separator">·</span>
                        {fileGroup.records.length}{" "}
                        {fileGroup.records.length === 1
                          ? "record"
                          : "records"}
                      </span>
                    </div>
                  </button>

                  <div className="evidence-file-controls">
                    <select
                      aria-label={`Change category for ${fileGroup.fileName}`}
                      disabled={isFileBusy || Boolean(busyKey)}
                      value={singleType}
                      onChange={(event) =>
                        handleReclassifyFile(
                          fileGroup.fileName,
                          event.target.value
                        )
                      }
                      className="evidence-select"
                    >
                      {!singleType && (
                        <option value="" disabled>
                          Mixed types
                        </option>
                      )}

                      {EVIDENCE_TYPE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>

                    {isConfirming ? (
                      <div className="evidence-confirm-actions">
                        <button
                          type="button"
                          disabled={isFileBusy}
                          onClick={() =>
                            handleDeleteFile(fileGroup.fileName)
                          }
                          className="evidence-confirm-delete"
                        >
                          {isFileBusy ? "Deleting..." : "Confirm"}
                        </button>

                        <button
                          type="button"
                          disabled={isFileBusy}
                          onClick={() => setConfirmDeleteFile(null)}
                          className="evidence-cancel-delete"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          setConfirmDeleteFile(fileGroup.fileName)
                        }
                        title={`Delete all records from ${fileGroup.fileName}`}
                        aria-label={`Delete ${fileGroup.fileName}`}
                        className="evidence-icon-button evidence-delete-button"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}

                    <span className="evidence-file-date">
                      {formatDateTime(fileGroup.latestIngestedAt)}
                    </span>

                    <button
                      type="button"
                      onClick={() => setSelectedFile(fileGroup.fileName)}
                      aria-label={`Open ${fileGroup.fileName}`}
                      className="evidence-open-button"
                    >
                      <ChevronRight size={19} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {(hasPrev || hasNext) && (
            <div className="evidence-pagination">
              <span>
                Showing {items.length} records
                {offset > 0 ? ` · Offset ${offset}` : ""}
              </span>

              <div className="evidence-pagination-actions">
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={() =>
                    setOffset((prev) => Math.max(0, prev - PAGE_LIMIT))
                  }
                  className="evidence-page-button"
                >
                  <ChevronLeft size={16} />
                  Previous
                </button>

                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={() =>
                    setOffset((prev) => prev + PAGE_LIMIT)
                  }
                  className="evidence-page-button"
                >
                  Next
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="evidence-records-panel">
          <div className="evidence-records-heading">
            <div className="evidence-records-heading-left">
              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                className="evidence-back-button"
              >
                <ArrowLeft size={15} />
                Back to Files
              </button>

              <div className="evidence-current-file">
                <FileText size={17} />
                <strong title={activeFileGroup.fileName}>
                  {activeFileGroup.fileName}
                </strong>
              </div>
            </div>

            <span className="evidence-count-pill">
              {activeFileGroup.records.length}{" "}
              {activeFileGroup.records.length === 1
                ? "record"
                : "records"}
            </span>
          </div>

          <div className="evidence-table-wrap">
            <table className="evidence-table">
              <thead>
                <tr>
                  <th>Evidence Type</th>
                  <th>Source</th>
                  <th>Source Record ID</th>
                  <th>Event Time</th>
                  <th>Evidence Excerpt</th>
                  <th className="evidence-align-right">
                    Reliability Score
                  </th>
                  <th className="evidence-align-right">Actions</th>
                </tr>
              </thead>

              <tbody>
                {activeFileGroup.records.map((item) => {
                  const isRowBusy =
                    busyKey === `item:${item.evidence_id}` ||
                    busyKey === `delete-item:${item.evidence_id}`;

                  return (
                    <tr
                      key={item.evidence_id}
                      onClick={() => setSelectedItem(item)}
                    >
                      <td
                        onClick={(event) => event.stopPropagation()}
                      >
                        <select
                          aria-label={`Evidence type for ${item.evidence_id}`}
                          disabled={isRowBusy || Boolean(busyKey)}
                          value={item.evidence_type}
                          onChange={(event) =>
                            handleReclassifyItem(item, event.target.value)
                          }
                          className="evidence-select evidence-type-select"
                        >
                          {!EVIDENCE_TYPE_OPTIONS.some(
                            (option) =>
                              option.value === item.evidence_type
                          ) && (
                            <option value={item.evidence_type}>
                              {item.evidence_type}
                            </option>
                          )}

                          {EVIDENCE_TYPE_OPTIONS.map((option) => (
                            <option
                              key={option.value}
                              value={option.value}
                            >
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="evidence-source-cell">
                        {item.source_name || item.source_type || "—"}
                      </td>

                      <td>
                        {item.source_record_id ? (
                          <IdPill
                            id={item.source_record_id}
                            short={false}
                          />
                        ) : (
                          <span className="evidence-muted">—</span>
                        )}
                      </td>

                      <td className="evidence-time-cell">
                        {formatDateTime(item.event_time)}
                      </td>

                      <td className="evidence-excerpt-cell">
                        {item.excerpt || "—"}
                      </td>

                      <td className="evidence-score-cell">
                        {formatScore(item.reliability_score)}
                      </td>

                      <td
                        className="evidence-align-right"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={isRowBusy || Boolean(busyKey)}
                          onClick={() => handleDeleteItem(item)}
                          title="Delete evidence record"
                          aria-label={`Delete evidence ${item.evidence_id}`}
                          className="evidence-icon-button evidence-delete-button"
                        >
                          {isRowBusy ? (
                            <Loader2
                              size={15}
                              className="evidence-spin"
                            />
                          ) : (
                            <Trash2 size={15} />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <EvidenceDrawer
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
      />
    </div>
  );
}
