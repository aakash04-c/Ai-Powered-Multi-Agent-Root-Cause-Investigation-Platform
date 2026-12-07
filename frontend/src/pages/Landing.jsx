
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
    name: "Root-cause investigation",
    detail:
      "Preprocess evidence into RAG chunks, build a Context Summary, and orchestrate AI agents to investigate and identify the root cause.",
  },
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

      <main className="flex-1 flex flex-col justify-center w-full max-w-5xl mx-auto px-6 py-12 space-y-14">
        <section className="max-w-3xl space-y-5">
          <div className="text-[12px] font-mono text-muted">
            AI-Powered Root Cause Investigation
          </div>

          <h1 className="rw-serif text-[38px] leading-[1.18] font-normal text-ink tracking-tight">
            Find the root cause behind every production failure.
          </h1>

          <p className="text-[15px] leading-relaxed text-muted">
            RootWave connects events across evidence sources, analyzes relationships, validates hypotheses, and challenges explanations to uncover root causes behind production failures with evidence-backed insights and actionable recommendations.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Link
              to="/incidents"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[5px] bg-accent hover:bg-accent-hover text-accent-contrast text-[14px] font-medium"
            >
              <span>Open Dashboard</span>
              <ArrowRight size={16} />
            </Link>

            <Link
              to="/incidents/new"
              className="inline-flex items-center px-4 py-2.5 rounded-[5px] bg-surface border border-border hover:border-border-strong text-ink text-[14px] font-medium"
            >
              New Incident
            </Link>
          </div>
        </section>

        <section className="pt-10 border-t border-border space-y-5">
          <div className="text-[13px] font-medium text-muted">
            Investigation workflow
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {WORKFLOW_SPEC.map((item) => (
              <div
                key={item.stage}
                className="bg-surface border border-border rounded-[8px] p-6 space-y-3"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[13px] text-accent font-medium">
                    {item.stage}
                  </span>
                  <h2 className="text-[15px] font-medium text-ink">
                    {item.name}
                  </h2>
                </div>
                <p className="text-[13.5px] text-muted leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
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
