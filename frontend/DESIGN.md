# RootWave — Frontend Design Rules

This document defines the visual and engineering standards for RootWave.

## 1. Visual Direction ("Ink and Paper")
- **Theme**: Light ink-and-paper palette defined once in `src/theme.css` (`--rw-*`) and mapped to Tailwind color tokens in `src/index.css`. No hard-coded hex colors inside components.
- **No decorative styling**: No gradients, box shadows (`box-shadow: none`), glow, blur, emojis, or decorative animations.
- **Typography**:
  - System serif (`--rw-font-serif` / `.rw-serif`) on landing headings, the `RootWave` top-bar logo, and dashboard page `<h1>` titles. No web font imports.
  - System sans-serif (`--rw-font-sans`) on tables, forms, tabs, buttons, and body text.
  - System monospace (`--rw-font-mono`) on IDs, hashes, JSON, and timestamps.
- **Geometry**:
  - `1px` borders (`--rw-border`), `4px–6px` radius on controls, `8px` radius on panels.
  - Icons: `lucide-react` at `16px`.
- **Status chips**:
  - Danger (`--rw-danger`, `--rw-danger-bg`): `SEV1`, `BLOCKED`, `failed`, errors
  - Warning (`--rw-warning`, `--rw-warning-bg`): `SEV2`, `PARTIALLY_READY`, `INVESTIGATING`, `Running`
  - Success (`--rw-success`, `--rw-success-bg`): `READY`, `Completed`, `Done`, `RESOLVED`
  - Neutral (`--rw-neutral`, `--rw-neutral-bg`): `SEV3`, `SEV4`, `UNKNOWN`, `OPEN`, `CLOSED`, `Planned`, `Not yet implemented`

## 2. Data Integrity & API Contract
- Show only data actually returned by the backend API (`http://localhost:8000` by default via `src/config.js`, overridable with `VITE_API_BASE_URL`). Never invent counts, durations, timestamps, or investigation results.
- Single HTTP client (`src/api/client.js`) with `credentials: "omit"`.
- `POST /api/incidents/{id}/investigate` has no short client timeout so long-running LLM workflows can complete; errors log to `console.error` and display HTTP status plus response body text.
- `POST /api/incidents` never sends `status`.
- `reliability_score` from evidence endpoints is parsed from string to number.
