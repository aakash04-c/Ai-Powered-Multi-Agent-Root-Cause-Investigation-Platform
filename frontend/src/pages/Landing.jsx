
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

const WORKFLOW_SPEC = [
  {
    stage: "01",
    name: "Incident registration",
    detail:
      "Register incidents with severity levels (SEV1–SEV4), affected services, and timestamps.",
  },
  {
    stage: "02",
    name: "Evidence ingestion",
    detail:
      "Upload .json, .jsonl, .csv, .log, and .txt files while preserving data and detecting duplicates.",
  },
  {
    stage: "03",
    name: "Investigation preparation",
    detail:
      "Prepare the investigation workflow and save progress using PostgreSQL checkpoints.",
  },
];

const SUPPORTED_SOURCES = [
  "Application & Kubernetes Logs",
  "Metrics Snapshots (Datadog / Prometheus)",
  "Jira / Incident Tickets",
  "Slack On-call Threads",
  "GitHub Pull Requests & Advisories",
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-bg text-text flex flex-col">
      <header className="border-b border-border bg-surface">
        <div className="max-w-5xl mx-auto px-6 h-12 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="rw-serif text-[17px] font-semibold text-ink tracking-tight"
          >
            RootWave
          </Link>

          <nav className="flex items-center gap-5" aria-label="Landing">
            <Link
              to="/incidents"
              className="text-[13px] font-medium text-muted hover:text-ink"
            >
              Incidents
            </Link>
            <Link
              to="/incidents"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] bg-accent hover:bg-accent-hover text-accent-contrast text-[13px] font-medium"
            >
              <span>Open Dashboard</span>
              <ArrowRight size={16} />
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-12 space-y-12">
        <section className="max-w-2xl space-y-4">
          <div className="text-[12px] font-mono text-muted">
            SRE Investigation Workbench
          </div>

          <h1 className="rw-serif text-[32px] leading-[1.2] font-normal text-ink tracking-tight">
            Production incident investigation, organized in one place.
          </h1>

          <p className="text-[14px] leading-relaxed text-muted">
            RootWave brings together logs, metrics, tickets, and deployment
            history to support structured incident investigation through a
            LangGraph workflow backed by PostgreSQL checkpoints.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Link
              to="/incidents"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[5px] bg-accent hover:bg-accent-hover text-accent-contrast text-[13px] font-medium"
            >
              <span>Open Dashboard</span>
              <ArrowRight size={16} />
            </Link>

            <Link
              to="/incidents/new"
              className="inline-flex items-center px-4 py-2 rounded-[5px] bg-surface border border-border hover:border-border-strong text-ink text-[13px] font-medium"
            >
              New Incident
            </Link>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8 border-t border-border">
          <div className="md:col-span-2 bg-surface border border-border rounded-[8px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border bg-surface-muted text-[12px] font-medium text-muted">
              Investigation workflow
            </div>

            <div className="divide-y divide-border">
              {WORKFLOW_SPEC.map((item) => (
                <div key={item.stage} className="px-4 py-3 flex gap-4">
                  <span className="font-mono text-[12px] text-muted pt-0.5">
                    {item.stage}
                  </span>

                  <div className="space-y-0.5">
                    <div className="text-[13px] font-medium text-ink">
                      {item.name}
                    </div>
                    <p className="text-[13px] text-muted leading-snug">
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-surface border border-border rounded-[8px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border bg-surface-muted text-[12px] font-medium text-muted">
              Supported evidence sources
            </div>

            <ul className="divide-y divide-border text-[13px] text-text">
              {SUPPORTED_SOURCES.map((src) => (
                <li key={src} className="px-4 py-2.5">
                  {src}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between text-[12px] text-muted">
          <span>RootWave – Incident Investigation</span>
          <Link to="/incidents" className="hover:text-ink">
            /incidents
          </Link>
        </div>
      </footer>
    </div>
  );
}
