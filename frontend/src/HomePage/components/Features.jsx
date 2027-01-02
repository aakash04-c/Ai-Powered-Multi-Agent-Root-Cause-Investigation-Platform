const Features = () => {
  const features = [
    {
      number: "01",
      icon: "⇢",
      title: "Unified Evidence Ingestion",
      description:
        "Bring logs, metrics, Jira events, and operational data together in one place for a unified investigation.",
      tags: ["LOGS", "METRICS", "JIRA", "SLACK"],
    },
    {
      number: "02",
      icon: "⌕",
      title: "Context-Aware Retrieval",
      description:
        "Retrieve relevant evidence and connect scattered operational signals to understand the incident context.",
      tags: ["RAG", "CONTEXT", "RETRIEVAL"],
    },
    {
      number: "03",
      icon: "✧",
      title: "AI Hypothesis Generation",
      description:
        "Generate possible root-cause hypotheses using incident context and relevant supporting evidence.",
      tags: ["ANALYSIS", "HYPOTHESES", "AI"],
    },
    {
      number: "04",
      icon: "✓",
      title: "Evidence Mapping & Validation",
      description:
        "Connect hypotheses with supporting and contradicting evidence to validate findings and identify evidence gaps.",
      tags: ["MAPPING", "VALIDATION", "FINDINGS"],
    },
  ];

  return (
    <section
      className="relative overflow-hidden px-4 sm:px-6 md:px-10 lg:px-16 xl:px-20 py-16 sm:py-20 lg:py-24 bg-[#F8FAFA] dark:bg-[#111827]"
      id="features"
    >
      <div className="max-w-7xl mx-auto">

        {/* Section Heading */}
        <div className="mb-10 sm:mb-12 lg:mb-14 flex items-center justify-center flex-col text-center">

          <p className="text-[10px] sm:text-xs md:text-sm font-semibold tracking-[0.18em] sm:tracking-[0.2em] text-[#268C91] mb-3 sm:mb-4">
            POWERFUL CAPABILITIES
          </p>

          <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-[#263F48] dark:text-white leading-tight max-w-4xl">
            From Incident Chaos to{" "}
            <span className="text-[#268C91]">
              Clear Insights.
            </span>
          </h2>

          <p className="text-sm sm:text-base md:text-lg text-[#718187] dark:text-gray-400 mt-4 sm:mt-5 max-w-2xl leading-relaxed px-2">
            Everything your team needs to investigate incidents, connect
            operational evidence, and uncover probable root causes with AI.
          </p>
        </div>

        {/* Feature Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 lg:gap-6">

          {features.map((feature) => (
            <div
              key={feature.number}
              className="group relative min-h-70 sm:min-h-75 lg:min-h-77.5 p-5 sm:p-6 lg:p-7 rounded-2xl
              bg-white dark:bg-slate-900
              border border-[#E3EBE8] dark:border-slate-700
              flex flex-col
              transition-all duration-300
              hover:-translate-y-2
              hover:border-[#268C91]
              hover:shadow-[0_15px_35px_rgba(38,140,145,0.10)]"
            >

              {/* Number and Icon */}
              <div className="flex justify-between items-center mb-6 sm:mb-8">

                <span className="text-xs sm:text-sm font-semibold tracking-widest text-[#9AAEAD]">
                  {feature.number}
                </span>

                <div className="w-10 h-10 sm:w-11 sm:h-11 lg:w-12 lg:h-12 rounded-xl bg-[#DDF1EC] dark:bg-teal-950
                flex items-center justify-center text-xl sm:text-2xl text-[#268C91]
                group-hover:bg-[#268C91] group-hover:text-white transition duration-300">
                  {feature.icon}
                </div>

              </div>

              {/* Title */}
              <h3 className="text-lg sm:text-xl font-bold text-[#263F48] dark:text-white mb-3 sm:mb-4 leading-snug">
                {feature.title}
              </h3>

              {/* Description */}
              <p className="text-xs sm:text-sm leading-6 sm:leading-7 text-[#718187] dark:text-gray-400">
                {feature.description}
              </p>

              {/* Tags */}
              <div className="flex flex-wrap gap-2 mt-auto pt-6 sm:pt-7">

                {feature.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-[9px] sm:text-[10px] font-semibold tracking-wider
                    px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-md
                    bg-[#F0F6F4] dark:bg-slate-800
                    text-[#268C91] dark:text-teal-300"
                  >
                    {tag}
                  </span>
                ))}

              </div>

              {/* Bottom Hover Accent */}
              <div className="absolute bottom-0 left-7 right-7 h-0.5 bg-[#268C91] scale-x-0 group-hover:scale-x-100 transition-transform duration-300 rounded-full" />

            </div>
          ))}

        </div>
      </div>
    </section>
  );
};

export default Features;