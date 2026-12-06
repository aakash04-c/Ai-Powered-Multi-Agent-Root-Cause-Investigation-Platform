import { useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy } from "lucide-react";

function JsonNode({ name, value, depth = 0, expandSignal }) {
  const isObject = value !== null && typeof value === "object";
  const isArray = Array.isArray(value);
  const entries = isObject
    ? isArray
      ? value.map((v, i) => [String(i), v])
      : Object.entries(value)
    : [];
  const isEmpty = isObject && entries.length === 0;

  const [expanded, setExpanded] = useState(depth < 2);
  const [lastSignal, setLastSignal] = useState(expandSignal);

  if (expandSignal !== lastSignal) {
    setLastSignal(expandSignal);
    if (expandSignal.type === "expand") {
      setExpanded(true);
    } else if (expandSignal.type === "collapse") {
      setExpanded(depth === 0);
    }
  }

  const renderPrimitive = (val) => {
    if (val === null) return <span className="text-muted">null</span>;
    if (typeof val === "boolean")
      return <span className="text-warning">{String(val)}</span>;
    if (typeof val === "number")
      return <span className="text-accent">{String(val)}</span>;
    return <span className="text-success break-all">"{String(val)}"</span>;
  };

  if (!isObject || isEmpty) {
    return (
      <div className="flex items-start gap-1 leading-5 font-mono text-[12px]">
        <span className="w-4 shrink-0" />
        {name !== undefined && (
          <span className="text-ink shrink-0">{name}:</span>
        )}
        {isEmpty ? (
          <span className="text-muted">{isArray ? "[]" : "{}"}</span>
        ) : (
          renderPrimitive(value)
        )}
      </div>
    );
  }

  const openBracket = isArray ? "[" : "{";
  const closeBracket = isArray ? "]" : "}";
  const summary = isArray
    ? `${entries.length} ${entries.length === 1 ? "item" : "items"}`
    : `${entries.length} ${entries.length === 1 ? "key" : "keys"}`;

  return (
    <div className="font-mono text-[12px] leading-5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex items-center gap-1 text-left hover:bg-neutral-bg rounded-[4px] px-1 -ml-1 cursor-pointer"
      >
        {expanded ? (
          <ChevronDown size={16} className="text-muted shrink-0" />
        ) : (
          <ChevronRight size={16} className="text-muted shrink-0" />
        )}
        {name !== undefined && <span className="text-ink">{name}:</span>}
        <span className="text-muted">
          {openBracket}
          {!expanded && ` ${summary} ${closeBracket}`}
        </span>
      </button>

      {expanded && (
        <div className="pl-4 border-l border-border ml-1.5">
          {entries.map(([key, child]) => (
            <JsonNode
              key={key}
              name={key}
              value={child}
              depth={depth + 1}
              expandSignal={expandSignal}
            />
          ))}
          <div className="text-muted pl-4">{closeBracket}</div>
        </div>
      )}
    </div>
  );
}

export default function JsonViewer({ data, label }) {
  const [copied, setCopied] = useState(false);
  const [expandSignal, setExpandSignal] = useState({ type: "init", seq: 0 });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <div className="bg-surface border border-border rounded-[8px] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-surface-muted">
        <span className="text-[12px] font-medium text-muted">
          {label || "JSON"}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setExpandSignal((prev) => ({ type: "expand", seq: prev.seq + 1 }))
            }
            className="px-2 py-1 text-[12px] text-muted hover:text-ink bg-surface border border-border rounded-[4px] cursor-pointer"
          >
            Expand all
          </button>
          <button
            type="button"
            onClick={() =>
              setExpandSignal((prev) => ({ type: "collapse", seq: prev.seq + 1 }))
            }
            className="px-2 py-1 text-[12px] text-muted hover:text-ink bg-surface border border-border rounded-[4px] cursor-pointer"
          >
            Collapse all
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium text-ink bg-surface border border-border rounded-[4px] hover:bg-neutral-bg cursor-pointer"
          >
            {copied ? (
              <Check size={16} className="text-success" />
            ) : (
              <Copy size={16} />
            )}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      <div className="p-3 overflow-x-auto">
        <JsonNode value={data} depth={0} expandSignal={expandSignal} />
      </div>
    </div>
  );
}
