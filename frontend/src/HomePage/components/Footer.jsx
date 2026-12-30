const Footer = () => {
  const platformLinks = [
    ["Overview", "#"],
    ["Features", "#features"],
    ["How It Works", "#how-it-works"],
    ["Dashboard", "/"],
  ];

  const capabilities = [
    "Evidence Ingestion",
    "Context-Aware Retrieval",
    "AI Hypothesis Generation",
    "Evidence Validation",
  ];

  return (
    <footer className="relative overflow-hidden bg-[#101D29] text-white">

      {/* Background Effects */}
      <div className="absolute -top-32 right-0 w-96 h-96 rounded-full bg-[#268C91]/10 blur-[120px] pointer-events-none" />
      <div className="absolute -bottom-40 left-0 w-96 h-96 rounded-full bg-[#527FA3]/10 blur-[120px] pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-6 sm:px-10 lg:px-16 pt-16 pb-7">

        {/* Four Column Layout */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-12 pb-14">

          {/* Column 1 - Brand */}
          <div>
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-[#268C91] flex items-center justify-center text-white text-xl font-bold">
                R
              </div>

              <h2 className="text-2xl font-bold tracking-tight">
                RootWave <span className="text-[#5BC1B5]">AI</span>
              </h2>
            </div>

            <p className="mt-5 text-sm leading-7 text-slate-400 max-w-xs">
              From scattered operational signals to actionable insights.
              Investigate incidents, connect evidence, and uncover probable
              root causes with AI.
            </p>

            <div className="mt-6 flex items-center gap-2 text-xs text-[#75CFC2]">
              <span className="w-2 h-2 rounded-full bg-[#45B8A8]" />
              Evidence-driven intelligence
            </div>
          </div>

          {/* Column 2 - Platform */}
          <div>
            <h3 className="text-sm font-bold tracking-[0.15em] text-white mb-6">
              PLATFORM
            </h3>

            <ul className="space-y-4">
              {platformLinks.map(([label, link]) => (
                <li key={label}>
                  <a
                    href={link}
                    className="text-sm text-slate-400 hover:text-[#75CFC2] transition-colors duration-200"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3 - Capabilities */}
          <div>
            <h3 className="text-sm font-bold tracking-[0.15em] text-white mb-6">
              CAPABILITIES
            </h3>

            <ul className="space-y-4">
              {capabilities.map((item) => (
                <li
                  key={item}
                  className="text-sm text-slate-400 hover:text-[#75CFC2] transition-colors duration-200"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4 - About */}
          <div>
            <h3 className="text-sm font-bold tracking-[0.15em] text-white mb-6">
              ABOUT ROOTWAVE
            </h3>

            <p className="text-sm leading-7 text-slate-400">
              RootWave AI brings intelligent investigation into enterprise
              operations, helping engineering teams understand incidents
              through connected evidence and AI-powered analysis.
            </p>

            <a
              href="#how-it-works"
              className="inline-flex items-center gap-2 mt-5 text-sm font-semibold text-[#75CFC2] hover:text-white transition-colors"
            >
              Explore our workflow <span>→</span>
            </a>
          </div>

        </div>

        {/* Bottom Bar */}
        <div className="border-t border-slate-700/70 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">

          <p className="text-xs sm:text-sm text-slate-500 text-center">
            © {new Date().getFullYear()} RootWave AI. All rights reserved.
          </p>

          <p className="text-xs sm:text-sm text-slate-500 text-center">
            Intelligent Investigation.
            <span className="text-[#75CFC2]"> Evidence-Driven Clarity.</span>
          </p>

        </div>

      </div>
    </footer>
  );
};

export default Footer;