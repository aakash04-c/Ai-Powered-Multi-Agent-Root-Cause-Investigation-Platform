import React, { useEffect, useState } from "react";
import "./WorkingButton.css";

import {
  ArrowRight,
  ArrowUpRight,
  Activity,
  BrainCircuit,
  Database,
  FileSearch,
  GitBranch,
  ShieldCheck,
  Zap,
  MessageSquare,
  FileText,
  BarChart3,
  Server,
  Bot,
  Search,
  CheckCircle2,
  Layers3,
  Network,
  Clock,
  Target,
  Workflow,
  ChevronRight,
  Sparkles,
} from "lucide-react";

const workflow = [
  {
    number: "01",
    title: "Incident Intake",
    subtitle: "Start with the problem",
    description:
      "An engineer reports an incident by providing its title, description, severity, and relevant service information. RootWave creates a structured investigation context.",
    icon: FileText,
    color: "bg-violet-100 text-violet-700",
    output: "A structured incident ready for investigation.",
  },
  {
    number: "02",
    title: "Evidence Collection",
    subtitle: "Bring everything together",
    description:
      "RootWave collects operational evidence from different sources, including logs, metrics, Jira issues, and Slack conversations.",
    icon: Database,
    color: "bg-blue-100 text-blue-700",
    output: "A unified collection of incident-related evidence.",
  },
  {
    number: "03",
    title: "Context & Retrieval",
    subtitle: "Find what actually matters",
    description:
      "Evidence is cleaned, processed, chunked, and indexed. Retrieval combines semantic search and keyword-based search to find relevant information.",
    icon: Search,
    color: "bg-cyan-100 text-cyan-700",
    output: "Relevant evidence and investigation context.",
  },
  {
    number: "04",
    title: "Orchestrator Agent",
    subtitle: "Plan the investigation",
    description:
      "The orchestrator understands the incident context and breaks the investigation into smaller tasks that can be handled independently.",
    icon: BrainCircuit,
    color: "bg-purple-100 text-purple-700",
    output: "A set of focused investigation tasks.",
  },
  {
    number: "05",
    title: "Parallel Investigation",
    subtitle: "Multiple perspectives, one goal",
    description:
      "Multiple hypothesis agents investigate different aspects of the incident simultaneously. Each agent uses retrieved evidence to develop possible explanations.",
    icon: Network,
    color: "bg-pink-100 text-pink-700",
    output: "Multiple evidence-backed hypotheses.",
  },
  {
    number: "06",
    title: "Evidence Validation",
    subtitle: "Challenge every hypothesis",
    description:
      "The system maps evidence to hypotheses, checks supporting and contradicting information, and identifies gaps. Unsupported assumptions are not treated as facts.",
    icon: ShieldCheck,
    color: "bg-emerald-100 text-emerald-700",
    output: "Validated findings with traceable evidence.",
  },
  {
    number: "07",
    title: "Final RCA",
    subtitle: "Turn investigation into clarity",
    description:
      "RootWave combines the validated findings into a structured investigation report with likely root causes, supporting evidence, and unresolved questions.",
    icon: CheckCircle2,
    color: "bg-orange-100 text-orange-700",
    output: "A structured root-cause investigation report.",
  },
];

const features = [
  {
    icon: Database,
    title: "Unified Evidence Ingestion",
    description:
      "Bring logs, metrics, Jira issues, and Slack conversations into one investigation.",
  },
  {
    icon: Search,
    title: "Context-Aware Retrieval",
    description:
      "Retrieve relevant information using semantic and keyword-based search.",
  },
  {
    icon: BrainCircuit,
    title: "AI Hypothesis Generation",
    description:
      "Generate possible root causes based on incident context and available evidence.",
  },
  {
    icon: Network,
    title: "Parallel Agent Investigation",
    description:
      "Delegate investigation tasks to multiple specialized agents simultaneously.",
  },
  {
    icon: GitBranch,
    title: "Evidence Mapping",
    description:
      "Connect every hypothesis to the evidence that supports or challenges it.",
  },
  {
    icon: ShieldCheck,
    title: "Contradiction Checking",
    description:
      "Identify conflicting information and highlight unsupported conclusions.",
  },
  {
    icon: Activity,
    title: "Metrics Intelligence",
    description:
      "Analyze metric trends, anomalies, and unusual operational changes.",
  },
  {
    icon: FileSearch,
    title: "Structured RCA Reports",
    description:
      "Present findings, evidence gaps, and investigation outcomes in a clear format.",
  },
];

const sources = [
  { name: "Application Logs", detail: "Errors & events", icon: FileText },
  { name: "System Metrics", detail: "Performance trends", icon: BarChart3 },
  { name: "Jira Issues", detail: "Tickets & changes", icon: Layers3 },
  {
    name: "Slack Conversations",
    detail: "Team discussions",
    icon: MessageSquare,
  },
];

const agents = [
  {
    name: "Agent 01",
    role: "Performance Analysis",
    description:
      "Investigates latency, resource usage, and metric anomalies.",
  },
  {
    name: "Agent 02",
    role: "Log Investigation",
    description:
      "Looks for error patterns and unusual application events.",
  },
  {
    name: "Agent 03",
    role: "Change Analysis",
    description:
      "Examines deployments, tickets, and recent system changes.",
  },
];

const usage = [
  "Create an incident and provide its details.",
  "Connect or upload relevant operational evidence.",
  "Allow RootWave to process and retrieve context.",
  "Review the investigation tasks and AI-generated hypotheses.",
  "Explore evidence-backed findings and the final RCA report.",
];

const SectionHeading = ({
  label,
  title,
  description,
  dark = false,
}) => (
  <div className="max-w-2xl mb-10">
    <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#268C91] mb-3">
      {label}
    </p>

    <h2
      className={`text-3xl sm:text-4xl font-bold tracking-tight leading-tight ${
        dark ? "text-white" : "text-[#17172E]"
      }`}
    >
      {title}
    </h2>

    <p
      className={`mt-4 leading-7 ${
        dark ? "text-slate-300" : "text-gray-500"
      }`}
    >
      {description}
    </p>
  </div>
);

const WorkingButton = () => {
  const [activeStep, setActiveStep] = useState(0);

  const [isDark, setIsDark] = useState(
    () => localStorage.getItem("rootwave-theme") === "dark"
  );

  // Synchronize theme with homepage
  useEffect(() => {
    const syncTheme = () => {
      const dark = localStorage.getItem("rootwave-theme") === "dark";

      setIsDark(dark);
      document.documentElement.classList.toggle("dark", dark);
    };

    syncTheme();

    window.addEventListener("rootwave-theme-change", syncTheme);
    window.addEventListener("storage", syncTheme);

    return () => {
      window.removeEventListener("rootwave-theme-change", syncTheme);
      window.removeEventListener("storage", syncTheme);
    };
  }, []);
  const currentStep = workflow[activeStep];
  const ActiveIcon = currentStep.icon;

  return (
    <main
      className={`working-page min-h-screen overflow-hidden ${
        isDark ? "working-dark" : "working-light"
      }`}
    >
      {/* PAGE INTRODUCTION */}

      <section className="working-intro px-5 sm:px-8 lg:px-16 pt-10 pb-2">
        <div className="max-w-7xl mx-auto">
          <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.2em] text-[#268C91]">
            PRODUCT EXPLORATION
          </p>

          <h2 className="text-2xl sm:text-3xl font-bold mt-3">
            Understand how RootWave AI works
          </h2>

          <p className="working-muted mt-3 max-w-2xl leading-7">
            Explore the technology, investigation workflow, and
            multi-agent architecture behind intelligent root-cause
            investigation.
          </p>
        </div>
      </section>

      {/* HERO */}

      <section className="relative px-5 sm:px-8 lg:px-16 pt-10 pb-16">
        <div className="absolute top-0 right-0 w-72 h-72 bg-purple-200/30 blur-[100px] rounded-full pointer-events-none" />

        <div className="max-w-7xl mx-auto relative">
          <div className="inline-flex items-center gap-2 rounded-full border border-purple-200 bg-white px-4 py-2 text-sm text-purple-700 mb-7">
            <Sparkles size={15} />
            Discover the RootWave workflow
          </div>

          <div className="grid lg:grid-cols-[1.15fr_0.85fr] gap-10 items-center">
            <div>
              <h1 className="text-4xl sm:text-5xl lg:text-[58px] font-bold leading-[1.12] tracking-tight">
                From scattered signals
                <span className="block text-[#268C91]">
                  to the root cause.
                </span>
              </h1>

              <p className="mt-6 text-gray-500 text-base sm:text-lg leading-8 max-w-xl">
                Understand how RootWave AI transforms complex
                operational incidents into structured,
                evidence-backed investigations using intelligent
                retrieval and collaborative AI agents.
              </p>

              <div className="flex flex-wrap gap-4 mt-8">
                <a
                  href="#workflow"
                  className="inline-flex items-center gap-2 bg-[#268C91] text-white px-6 py-3 rounded-xl font-medium hover:bg-[#1e7075] transition"
                >
                  Explore the workflow
                  <ArrowRight size={17} />
                </a>

                <a
                  href="#architecture"
                  className="inline-flex items-center gap-2 border border-gray-300 bg-white px-6 py-3 rounded-xl font-medium hover:border-[#268C91] transition"
                >
                  Meet the agents
                </a>
              </div>

              <div className="flex flex-wrap gap-6 mt-10 text-sm text-gray-500">
                <span className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-[#268C91]" />
                  Evidence-driven
                </span>

                <span className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-[#268C91]" />
                  Multi-agent
                </span>

                <span className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-[#268C91]" />
                  Context-aware
                </span>
              </div>
            </div>

            {/* INVESTIGATION OVERVIEW */}

            <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-7 shadow-sm relative">
              <div className="flex justify-between items-center mb-7">
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-wider">
                    Investigation overview
                  </p>

                  <h3 className="font-semibold mt-1">
                    Incident analysis
                  </h3>
                </div>

                <span className="flex items-center gap-2 text-xs text-emerald-600 bg-emerald-50 px-3 py-2 rounded-full">
                  <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                  AI workflow
                </span>
              </div>

              <div className="space-y-3">
                {[
                  {
                    icon: Database,
                    label: "Evidence collected",
                    value: "04 sources",
                  },
                  {
                    icon: BrainCircuit,
                    label: "AI agents working",
                    value: "Parallel analysis",
                  },
                  {
                    icon: ShieldCheck,
                    label: "Evidence validation",
                    value: "Cross-checking",
                  },
                ].map((item) => {
                  const Icon = item.icon;

                  return (
                    <div
                      key={item.label}
                      className="flex items-center gap-4 p-4 bg-[#F8F9FC] rounded-xl"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#E4F3F2] text-[#268C91] flex items-center justify-center">
                        <Icon size={20} />
                      </div>

                      <div className="flex-1">
                        <p className="text-sm font-semibold">
                          {item.label}
                        </p>

                        <p className="text-xs text-gray-400 mt-1">
                          {item.value}
                        </p>
                      </div>

                      <CheckCircle2
                        size={18}
                        className="text-emerald-500"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex items-center justify-between border-t pt-5">
                <span className="text-sm text-gray-500">
                  Investigation pipeline
                </span>

                <span className="text-sm font-semibold text-[#268C91]">
                  7 stages
                  <ArrowUpRight
                    className="inline"
                    size={15}
                  />
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* INTRODUCTION */}

      <section className="px-5 sm:px-8 lg:px-16 py-16 bg-white">
        <div className="max-w-7xl mx-auto grid md:grid-cols-2 gap-10 items-center">
          <div>
            <SectionHeading
              label="The idea behind RootWave"
              title="Finding the cause shouldn't feel like finding a needle in a haystack."
              description="Modern systems generate enormous amounts of operational data. When an incident occurs, engineers often need to manually connect information scattered across different platforms."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              [
                "Scattered data",
                "Information across multiple tools",
              ],
              [
                "Manual investigation",
                "Time-consuming troubleshooting",
              ],
              [
                "Complex dependencies",
                "Multiple possible causes",
              ],
              [
                "Missing context",
                "Evidence is hard to connect",
              ],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="p-5 bg-[#F8F9FC] rounded-xl border border-gray-100 hover:border-[#268C91]/40 hover:-translate-y-1 transition duration-300"
              >
                <p className="font-semibold text-sm">{title}</p>

                <p className="text-xs text-gray-500 mt-2 leading-5">
                  {desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* DOMAIN */}

      <section className="px-5 sm:px-8 lg:px-16 py-16">
        <div className="max-w-7xl mx-auto">
          <SectionHeading
            label="The technology"
            title="Where AI meets Site Reliability Engineering."
            description="RootWave operates in the domain of Enterprise Operations, Site Reliability Engineering (SRE), and AI-powered Root Cause Analysis."
          />

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                icon: BrainCircuit,
                title: "Large Language Models",
                desc: "Understand incident context and generate investigation hypotheses.",
              },
              {
                icon: Search,
                title: "Retrieval-Augmented Generation",
                desc: "Retrieve relevant evidence before generating responses.",
              },
              {
                icon: Network,
                title: "Multi-Agent Systems",
                desc: "Coordinate specialized agents to investigate different tasks.",
              },
              {
                icon: Activity,
                title: "Root Cause Analysis",
                desc: "Investigate system failures using operational evidence.",
              },
            ].map((item) => {
              const Icon = item.icon;

              return (
                <div
                  key={item.title}
                  className="bg-white border border-gray-200 p-5 rounded-2xl hover:shadow-md hover:border-[#268C91]/40 transition duration-300"
                >
                  <div className="w-11 h-11 rounded-xl bg-[#E4F3F2] text-[#268C91] flex items-center justify-center mb-5">
                    <Icon size={21} />
                  </div>

                  <h3 className="font-semibold">{item.title}</h3>

                  <p className="text-sm text-gray-500 leading-6 mt-2">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* EVIDENCE SOURCES */}

      <section className="px-5 sm:px-8 lg:px-16 py-16 bg-white">
        <div className="max-w-7xl mx-auto">
          <SectionHeading
            label="Step one · Evidence intelligence"
            title="One incident. Multiple sources. One investigation."
            description="RootWave brings operational information together so engineers don't have to jump between multiple tools to understand what happened."
          />

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {sources.map((source) => {
              const Icon = source.icon;

              return (
                <div
                  key={source.name}
                  className="group flex items-center gap-3 border border-gray-200 bg-[#F8F9FC] p-4 rounded-xl hover:bg-[#EAF5F4] hover:border-[#268C91]/40 transition"
                >
                  <div className="w-11 h-11 shrink-0 flex items-center justify-center bg-white rounded-lg text-[#268C91] group-hover:scale-105 transition">
                    <Icon size={20} />
                  </div>

                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold">
                      {source.name}
                    </h3>

                    <p className="text-xs text-gray-400 mt-1">
                      {source.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-center mt-8">
            <div className="flex items-center gap-3 bg-[#EAF5F4] text-[#268C91] px-5 py-3 rounded-full text-sm font-medium">
              <ArrowRight size={17} />
              Unified evidence enters the investigation pipeline
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE WORKFLOW */}

      <section
        id="workflow"
        className="px-5 sm:px-8 lg:px-16 py-20"
      >
        <div className="max-w-7xl mx-auto">
          <SectionHeading
            label="Step two · The investigation journey"
            title="Seven stages. One clear path to the root cause."
            description="Explore each stage to understand how RootWave moves from an incident report to an evidence-backed investigation."
          />

          <div className="grid lg:grid-cols-[0.85fr_1.15fr] gap-8 items-start">
            <div className="space-y-2">
              {workflow.map((step, index) => {
                const Icon = step.icon;
                const isActive = activeStep === index;

                return (
                  <button
                    key={step.number}
                    onClick={() => setActiveStep(index)}
                    className={`w-full text-left flex items-center gap-4 p-4 rounded-xl border transition duration-200 ${
                      isActive
                        ? "bg-white border-[#268C91] shadow-sm"
                        : "bg-transparent border-transparent hover:bg-white hover:border-gray-200"
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        isActive
                          ? step.color
                          : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      <Icon size={20} />
                    </div>

                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-400">
                          {step.number}
                        </span>

                        <h3 className="font-semibold text-sm">
                          {step.title}
                        </h3>
                      </div>

                      <p className="text-xs text-gray-400 mt-1">
                        {step.subtitle}
                      </p>
                    </div>

                    <ChevronRight
                      size={18}
                      className={
                        isActive
                          ? "text-[#268C91]"
                          : "text-gray-300"
                      }
                    />
                  </button>
                );
              })}
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl p-6 sm:p-8 lg:sticky lg:top-8">
              <div className="flex items-center justify-between mb-8">
                <span className="text-xs uppercase tracking-widest text-[#268C91] font-semibold">
                  Stage {currentStep.number} / 07
                </span>

                <span className="text-xs text-gray-400">
                  Interactive workflow
                </span>
              </div>

              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center ${currentStep.color}`}
              >
                <ActiveIcon size={26} />
              </div>

              <h3 className="text-2xl font-bold mt-6">
                {currentStep.title}
              </h3>

              <p className="text-[#268C91] text-sm font-medium mt-2">
                {currentStep.subtitle}
              </p>

              <p className="text-gray-500 leading-7 mt-5">
                {currentStep.description}
              </p>

              <div className="mt-7 bg-[#F0F8F7] border border-[#D7ECEA] rounded-xl p-5">
                <p className="text-xs uppercase tracking-wider text-[#268C91] font-semibold">
                  Expected output
                </p>

                <p className="font-medium text-sm mt-2">
                  {currentStep.output}
                </p>
              </div>

              <div className="flex justify-between mt-7">
                <button
                  onClick={() =>
                    setActiveStep((prev) =>
                      Math.max(0, prev - 1)
                    )
                  }
                  disabled={activeStep === 0}
                  className="text-sm text-gray-500 hover:text-[#268C91] disabled:opacity-30"
                >
                  Previous
                </button>

                <button
                  onClick={() =>
                    setActiveStep((prev) =>
                      Math.min(workflow.length - 1, prev + 1)
                    )
                  }
                  disabled={activeStep === workflow.length - 1}
                  className="flex items-center gap-2 text-sm font-semibold text-[#268C91] disabled:opacity-30"
                >
                  Next stage <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MULTI AGENT ARCHITECTURE */}

      <section
        id="architecture"
        className="px-5 sm:px-8 lg:px-16 py-20 bg-[#17172E] text-white"
      >
        <div className="max-w-7xl mx-auto">
          <SectionHeading
            dark
            label="Step three · Multi-agent intelligence"
            title="Not one AI doing everything. Multiple agents working together."
            description="The orchestrator distributes investigation tasks to specialized hypothesis agents. Each agent examines a different perspective, while the system brings their findings together."
          />

          <div className="architecture-flow mx-auto mt-12 max-w-4xl text-center">
            {/* Orchestrator */}

            <div className="architecture-node architecture-node-primary inline-flex items-center gap-4 px-6 sm:px-8 py-5">
              <BrainCircuit
                className="architecture-accent shrink-0"
                size={26}
              />

              <div className="text-left">
                <p className="font-semibold">
                  Orchestrator Agent
                </p>

                <p className="text-sm architecture-muted mt-1">
                  Plans and delegates investigation tasks
                </p>
              </div>
            </div>

            <div className="architecture-connector architecture-vertical h-10 mx-auto" />

            <div className="architecture-branch mx-auto" />

            {/* Parallel agents */}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
              {agents.map((agent) => (
                <div
                  key={agent.name}
                  className="architecture-agent-wrap"
                >
                  <div className="architecture-connector architecture-vertical h-7 mx-auto" />

                  <article className="architecture-node architecture-agent h-full min-h-47.5 p-5 sm:p-6">
                    <div className="architecture-agent-icon mx-auto flex h-11 w-11 items-center justify-center rounded-xl">
                      <Bot size={21} />
                    </div>

                    <p className="architecture-accent text-xs mt-4">
                      {agent.name}
                    </p>

                    <h3 className="text-sm font-semibold mt-2">
                      {agent.role}
                    </h3>

                    <p className="architecture-muted text-xs leading-5 mt-3">
                      {agent.description}
                    </p>
                  </article>
                </div>
              ))}
            </div>

            <div className="architecture-connector architecture-vertical h-10 mx-auto" />

            {/* Validation */}

            <div className="architecture-node architecture-node-validator inline-flex items-center gap-4 px-6 sm:px-8 py-5">
              <ShieldCheck
                className="architecture-accent shrink-0"
                size={25}
              />

              <div className="text-left">
                <p className="font-semibold">
                  Evidence Validator
                </p>

                <p className="architecture-muted text-sm mt-1">
                  Checks and consolidates findings
                </p>
              </div>
            </div>

            <div className="architecture-connector architecture-vertical h-9 mx-auto" />

            {/* Final report */}

            <div className="architecture-node architecture-node-result inline-flex items-center gap-4 px-6 sm:px-8 py-5">
              <CheckCircle2
                className="shrink-0 text-[#268C91]"
                size={25}
              />

              <div className="text-left">
                <p className="font-semibold">
                  Final Investigation Report
                </p>

                <p className="text-sm mt-1">
                  Evidence-backed RCA findings
                </p>
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-gray-400 mt-8">
            Conceptual representation of the RootWave multi-agent
            investigation architecture.
          </p>
        </div>
      </section>

      {/* FEATURES */}

      <section className="px-5 sm:px-8 lg:px-16 py-20 bg-white">
        <div className="max-w-7xl mx-auto">
          <SectionHeading
            label="Step four · What makes it powerful"
            title="Everything needed for a smarter investigation."
            description="RootWave combines evidence intelligence, AI reasoning, and validation into one connected workflow."
          />

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {features.map((feature, index) => {
              const Icon = feature.icon;

              return (
                <div
                  key={feature.title}
                  className="group border border-gray-200 rounded-xl p-5 hover:-translate-y-1 hover:shadow-md hover:border-[#268C91]/40 transition duration-300"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg bg-[#EAF5F4] text-[#268C91] flex items-center justify-center group-hover:bg-[#268C91] group-hover:text-white transition">
                      <Icon size={20} />
                    </div>

                    <span className="text-xs text-gray-300">
                      0{index + 1}
                    </span>
                  </div>

                  <h3 className="font-semibold mt-5 text-sm">
                    {feature.title}
                  </h3>

                  <p className="text-sm text-gray-500 leading-6 mt-2">
                    {feature.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* USER JOURNEY */}

      <section className="px-5 sm:px-8 lg:px-16 py-20">
        <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <SectionHeading
              label="Step five · Getting started"
              title="Your investigation starts with a single incident."
              description="RootWave is designed to help engineers move through an investigation without manually connecting every piece of operational information."
            />

            <div className="space-y-5">
              {usage.map((item, index) => (
                <div
                  key={item}
                  className="flex gap-4 items-start"
                >
                  <div className="w-8 h-8 shrink-0 rounded-full bg-[#E4F3F2] text-[#268C91] flex items-center justify-center text-sm font-semibold">
                    {index + 1}
                  </div>

                  <p className="text-sm text-gray-600 leading-6 pt-1">
                    {item}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
            <div className="flex justify-between items-center border-b pb-4">
              <div>
                <p className="text-xs text-gray-400">
                  INVESTIGATION PREVIEW
                </p>

                <h3 className="font-semibold mt-1">
                  Incident #RW-1042
                </h3>
              </div>

              <span className="text-xs px-3 py-1.5 bg-amber-50 text-amber-700 rounded-full">
                Under investigation
              </span>
            </div>

            <div className="mt-5">
              <p className="text-xs text-gray-400">
                INCIDENT DESCRIPTION
              </p>

              <h4 className="font-semibold mt-2">
                Increased API response latency
              </h4>

              <p className="text-sm text-gray-500 leading-6 mt-2">
                Users are experiencing slower API responses.
                Engineers need to investigate possible causes
                using available operational evidence.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-6">
              <div className="bg-[#F8F9FC] p-4 rounded-xl">
                <Database
                  className="text-[#268C91]"
                  size={20}
                />

                <p className="text-xs text-gray-400 mt-3">
                  Evidence sources
                </p>

                <p className="text-lg font-bold mt-1">04</p>
              </div>

              <div className="bg-[#F8F9FC] p-4 rounded-xl">
                <Bot
                  className="text-[#268C91]"
                  size={20}
                />

                <p className="text-xs text-gray-400 mt-3">
                  Investigation agents
                </p>

                <p className="text-lg font-bold mt-1">
                  Multiple
                </p>
              </div>
            </div>

            <div className="mt-5 p-4 bg-[#EAF5F4] rounded-xl">
              <div className="flex items-center gap-2 text-[#268C91]">
                <Sparkles size={17} />

                <p className="text-sm font-semibold">
                  Investigation insight
                </p>
              </div>

              <p className="text-sm text-gray-600 leading-6 mt-2">
                RootWave organizes available evidence and evaluates
                possible explanations before presenting its findings.
              </p>
            </div>

            <p className="text-xs text-gray-400 mt-4">
              Illustrative example — not a live investigation.
            </p>
          </div>
        </div>
      </section>

      {/* FINAL CTA */}

      <section className="px-5 sm:px-8 lg:px-16 pb-16">
        <div className="max-w-7xl mx-auto bg-[#17172E] rounded-2xl px-7 sm:px-12 py-12 text-center relative overflow-hidden">
          <div className="absolute w-52 h-52 bg-[#268C91]/20 blur-[80px] rounded-full top-0 left-1/2 -translate-x-1/2" />

          <div className="relative">
            <div className="inline-flex items-center gap-2 text-[#67D5CD] text-sm mb-5">
              <Zap size={16} />
              Smarter investigations start here
            </div>

            <h2 className="text-3xl sm:text-4xl font-bold text-white">
              Less time chasing clues.
              <span className="block text-[#67D5CD] mt-2">
                More time understanding causes.
              </span>
            </h2>

            <p className="text-gray-400 max-w-xl mx-auto mt-5 leading-7">
              Bring your operational evidence together and let
              RootWave help make complex incident investigations
              more structured.
            </p>

            <a
              href="/"
              className="inline-flex items-center gap-2 mt-8 bg-[#268C91] hover:bg-[#1e7075] text-white px-6 py-3 rounded-xl font-medium transition"
            >
              Back to Home
              <ArrowUpRight size={17} />
            </a>
          </div>
        </div>
      </section>
    </main>
  );
};

export default WorkingButton;