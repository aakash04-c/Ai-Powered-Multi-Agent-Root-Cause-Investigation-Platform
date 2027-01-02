const sources = ["Logs", "Metrics", "Jira", "Slack"];

const agents = [
  { id: "H1", name: "Agent 1" },
  { id: "H2", name: "Agent 2" },
  { id: "H3", name: "Agent 3" },
];

// Reusable architecture node
const Node = ({ title, subtitle, icon, highlight = false }) => (
  <div
    className={`relative min-w-0 rounded-xl border p-3 sm:p-4 text-center
    transition-all duration-300
    ${
      highlight
        ? "border-[#8CCFC4] bg-[#EAF6F2] dark:bg-teal-950"
        : "border-[#DDEBE8] bg-white dark:bg-slate-800"
    }
    shadow-[0_5px_0_#DCEBE7,0_10px_20px_rgba(38,140,145,0.07)]
    dark:shadow-[0_5px_0_#243C43,0_10px_20px_rgba(0,0,0,0.15)]`}
  >
    <div className="text-xl sm:text-2xl text-[#268C91] mb-1">
      {icon}
    </div>

    <h4 className="text-xs sm:text-sm font-bold text-[#263F48] dark:text-white">
      {title}
    </h4>

    <p className="text-[9px] sm:text-xs text-[#718187] dark:text-gray-400 mt-1 leading-relaxed">
      {subtitle}
    </p>
  </div>
);

// Vertical animated connector inside zones
const Arrow = () => (
  <div className="relative h-8 sm:h-9 flex items-center justify-center">

    <div className="w-0.5 h-full bg-[#B8DED8] dark:bg-teal-800" />

    <span className="absolute bottom-0 text-[#268C91] text-sm">
      ▼
    </span>

    <span
      className="absolute left-1/2 -translate-x-1/2
      w-2 h-2 rounded-full bg-[#268C91]
      shadow-[0_0_10px_#268C91]
      animate-flow-vertical"
    />

  </div>
);

// Horizontal animated connector between desktop zones
const HorizontalArrow = () => (
  <div className="hidden lg:flex relative items-center justify-center">

    <div className="w-full h-0.5 bg-[#B8DED8] dark:bg-teal-800" />

    <span
      className="absolute left-0 w-2 h-2 rounded-full
      bg-[#268C91] shadow-[0_0_10px_#268C91]
      animate-flow-horizontal"
    />

  </div>
);

// Vertical animated connector between mobile/tablet zones
const ZoneArrow = () => (
  <div className="relative lg:hidden h-12 sm:h-14 flex items-center justify-center">

    <div className="w-0.5 h-full bg-[#B8DED8] dark:bg-teal-800" />

    <span className="absolute bottom-0 text-[#268C91] text-sm">
      ▼
    </span>

    <span
      className="absolute left-1/2 -translate-x-1/2
      w-2 h-2 rounded-full bg-[#268C91]
      shadow-[0_0_10px_#268C91]
      animate-flow-vertical"
    />

  </div>
);

const EvidenceIntelligence = () => {
  return (
    <section
      id="how-it-works"
      className="relative w-full px-4 sm:px-6 md:px-10 lg:px-12 xl:px-16
      pt-8 sm:pt-10 lg:pt-6 pb-12 sm:pb-16
      bg-[#FCE4EC] dark:bg-[#111827]
      overflow-hidden transition-colors duration-300"
    >

      <style>{`

        @keyframes flowVertical {
          0% {
            top: 0%;
            opacity: 0;
          }

          15% {
            opacity: 1;
          }

          85% {
            opacity: 1;
          }

          100% {
            top: 100%;
            opacity: 0;
          }
        }

        .animate-flow-vertical {
          animation: flowVertical 1.8s linear infinite;
        }

        @keyframes flowHorizontal {
          0% {
            left: 0%;
            opacity: 0;
          }

          15% {
            opacity: 1;
          }

          85% {
            opacity: 1;
          }

          100% {
            left: 100%;
            opacity: 0;
          }
        }

        .animate-flow-horizontal {
          animation: flowHorizontal 2s linear infinite;
        }

        @media (prefers-reduced-motion: reduce) {
          .animate-flow-vertical,
          .animate-flow-horizontal {
            animation: none;
          }
        }

      `}</style>

      <div className="max-w-7xl mx-auto">

        {/* SECTION HEADING */}
        <div className="mb-8 sm:mb-10 lg:mb-12 flex items-center justify-center flex-col text-center">

          <p className="text-xs sm:text-sm md:text-base font-bold tracking-[0.18em] sm:tracking-[0.2em] text-[#268C91]">
            HOW IT WORKS
          </p>

          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold
            text-[#263F48] dark:text-white mt-3 leading-tight">
            Inside the Investigation Engine
          </h2>

          <p className="text-xs sm:text-sm md:text-base text-[#718187]
            dark:text-gray-400 mt-3 max-w-xl leading-relaxed">
            From operational evidence to validated root-cause insights.
          </p>

        </div>

        {/* MAIN ARCHITECTURE CONTAINER */}
        <div
          className="relative rounded-2xl sm:rounded-3xl border
          border-[#DDEBE8] dark:border-slate-700
          bg-white/70 dark:bg-slate-900/60
          p-3 sm:p-5 md:p-7 overflow-hidden"
        >

          {/* Background pattern */}
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                "radial-gradient(#268C91 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          />

          {/* THREE ARCHITECTURE ZONES */}
          <div
            className="relative z-10 grid grid-cols-1
            lg:grid-cols-[minmax(0,1fr)_28px_minmax(0,1.15fr)_28px_minmax(0,1fr)]
            gap-0 lg:gap-3 items-stretch"
          >

            {/* ================================= */}
            {/* ZONE 1 - EVIDENCE INTELLIGENCE */}
            {/* ================================= */}

            <div
              className="min-w-0 rounded-xl sm:rounded-2xl p-3 sm:p-4
              bg-[#F0F6F4] dark:bg-slate-800/70
              border border-[#DDEBE8] dark:border-slate-700"
            >

              <div className="mb-4 sm:mb-5">

                <span className="text-[9px] sm:text-[10px] font-bold
                  tracking-widest text-[#268C91]">
                  01 / EVIDENCE INTELLIGENCE
                </span>

                <h3 className="text-base sm:text-lg font-bold
                  text-[#263F48] dark:text-white mt-2">
                  Evidence Pipeline
                </h3>

              </div>

              {/* Evidence Sources */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">

                {sources.map((source, index) => (

                  <div
                    key={source}
                    className="rounded-lg p-2 sm:p-2.5 text-center
                    bg-white dark:bg-slate-900
                    border border-[#DDEBE8] dark:border-slate-700"
                  >

                    <span className="text-[#268C91] text-lg sm:text-xl">
                      {["▤", "▥", "◇", "▧"][index]}
                    </span>

                    <p className="text-[10px] sm:text-xs font-semibold
                      text-[#263F48] dark:text-white mt-1">
                      {source}
                    </p>

                  </div>

                ))}

              </div>

              <Arrow />

              <Node
                icon="⚙"
                title="Evidence Processor"
                subtitle="Clean • Normalize • Chunk • Embed"
                highlight
              />

              <Arrow />

              {/* Vector Store */}
              <div
                className="rounded-xl p-3 sm:p-4
                bg-linear-to-br from-[#DDF1EC] to-[#E5EFF8]
                dark:from-teal-950 dark:to-slate-800
                border border-[#A9DCD5]"
              >

                <div className="flex items-center gap-3">

                  <div
                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg
                    bg-white dark:bg-slate-900
                    flex items-center justify-center
                    text-xl sm:text-2xl text-[#268C91] shrink-0"
                  >
                    ▤
                  </div>

                  <div className="min-w-0">

                    <h4 className="text-xs sm:text-sm font-bold
                      text-[#263F48] dark:text-white">
                      Vector Store
                    </h4>

                    <p className="text-[9px] sm:text-xs text-[#718187]
                      dark:text-gray-400 mt-1">
                      RAG Retrieval
                    </p>

                  </div>

                </div>

              </div>

            </div>

            {/* MOBILE CONNECTION 1 */}
            <ZoneArrow />

            {/* DESKTOP CONNECTION 1 */}
            <HorizontalArrow />

            {/* ============================== */}
            {/* ZONE 2 - AI INVESTIGATION */}
            {/* ============================== */}

            <div
              className="min-w-0 rounded-xl sm:rounded-2xl p-3 sm:p-4
              bg-[#F0F6F4] dark:bg-slate-800/70
              border border-[#DDEBE8] dark:border-slate-700"
            >

              <div className="mb-4 sm:mb-5">

                <span className="text-[9px] sm:text-[10px] font-bold
                  tracking-widest text-[#268C91]">
                  02 / AI INVESTIGATION
                </span>

                <h3 className="text-base sm:text-lg font-bold
                  text-[#263F48] dark:text-white mt-2">
                  Investigation Engine
                </h3>

              </div>

              {/* Orchestrator */}
              <Node
                icon="✧"
                title="Orchestrator Agent"
                subtitle="Context Window • Task Planning"
                highlight
              />

              <Arrow />

              {/* Parallel Hypothesis Agents */}
              <div>

                <p className="text-[9px] sm:text-[10px] font-bold
                  tracking-widest text-[#268C91]
                  text-center mb-3">
                  PARALLEL HYPOTHESIS AGENTS
                </p>

                <div className="grid grid-cols-3 gap-2">

                  {agents.map((agent) => (

                    <div
                      key={agent.id}
                      className="min-w-0 rounded-xl p-2 text-center
                      bg-white dark:bg-slate-900
                      border border-[#B8DED8] dark:border-slate-700"
                    >

                      <div
                        className="w-8 h-8 sm:w-9 sm:h-9 mx-auto
                        rounded-lg bg-[#DDF1EC] dark:bg-teal-950
                        flex items-center justify-center
                        text-[10px] font-bold text-[#268C91]"
                      >
                        {agent.id}
                      </div>

                      <p className="text-[9px] sm:text-[10px] font-bold
                        text-[#263F48] dark:text-white mt-2">
                        {agent.name}
                      </p>

                      <span
                        className="block w-1.5 h-1.5 rounded-full
                        bg-[#268C91] mx-auto mt-2 animate-pulse"
                      />

                    </div>

                  ))}

                </div>

              </div>

              <Arrow />

              {/* Aggregator */}
              <Node
                icon="⫶"
                title="Aggregator"
                subtitle="Combines Agent Findings"
                highlight
              />

            </div>

            {/* MOBILE CONNECTION 2 */}
            <ZoneArrow />

            {/* DESKTOP CONNECTION 2 */}
            <HorizontalArrow />

            {/* ================================= */}
            {/* ZONE 3 - VALIDATION & INSIGHTS */}
            {/* ================================= */}

            <div
              className="min-w-0 rounded-xl sm:rounded-2xl p-3 sm:p-4
              bg-[#F0F6F4] dark:bg-slate-800/70
              border border-[#DDEBE8] dark:border-slate-700"
            >

              <div className="mb-4 sm:mb-5">

                <span className="text-[9px] sm:text-[10px] font-bold
                  tracking-widest text-[#268C91]">
                  03 / VALIDATION & INSIGHTS
                </span>

                <h3 className="text-base sm:text-lg font-bold
                  text-[#263F48] dark:text-white mt-2">
                  Findings Engine
                </h3>

              </div>

              <Node
                icon="⇄"
                title="Contradiction Agent"
                subtitle="Conflicting Evidence • Gaps"
              />

              <Arrow />

              <Node
                icon="✓"
                title="Validator"
                subtitle="Evidence & Finding Checks"
                highlight
              />

              <Arrow />

              {/* Final Findings */}
              <div
                className="rounded-xl p-4 sm:p-5 text-center
                bg-linear-to-br from-[#DDF1EC] to-[#E5EFF8]
                dark:from-teal-950 dark:to-slate-800
                border border-[#8CCFC4]
                shadow-[0_10px_25px_rgba(38,140,145,0.12)]"
              >

                <div className="text-3xl sm:text-4xl text-[#268C91] mb-2">
                  ◎
                </div>

                <p className="text-[9px] sm:text-[10px] tracking-widest
                  text-[#268C91] font-bold">
                  INVESTIGATION COMPLETE
                </p>

                <h3 className="text-sm sm:text-base font-bold
                  text-[#263F48] dark:text-white mt-2">
                  Root Cause Findings
                </h3>

                <p className="text-[10px] sm:text-xs text-[#718187]
                  dark:text-gray-400 mt-2">
                  Evidence-backed probable causes
                </p>

              </div>

            </div>

          </div>

          {/* BOTTOM FLOW INDICATOR */}
          <div
            className="relative z-10 mt-5 sm:mt-6 pt-4
            border-t border-[#DDEBE8] dark:border-slate-700
            flex justify-center"
          >

            <p className="text-[8px] sm:text-[10px] font-bold
              tracking-[0.12em] sm:tracking-[0.2em]
              text-[#718187] text-center leading-relaxed">

              EVIDENCE

              <span className="text-[#268C91] mx-1 sm:mx-2">
                →
              </span>

              INVESTIGATION

              <span className="text-[#268C91] mx-1 sm:mx-2">
                →
              </span>

              VALIDATED INSIGHTS

            </p>

          </div>

        </div>

      </div>

    </section>
  );
};

export default EvidenceIntelligence;