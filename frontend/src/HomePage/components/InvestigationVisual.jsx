const InvestigationVisual = () => {
    const inputs = [
        { label: "Logs", icon: "▤" },
        { label: "Metrics", icon: "▥" },
        { label: "Jira Events", icon: "◇" },
    ];

    const outputs = [
        { label: "AI Evidence", icon: "✧" },
        { label: "Evidence Mapping", icon: "⌘" },
        { label: "Root Cause", icon: "◎" },
    ];

    const Card = ({ item }) => (
        <div className="group relative flex items-center gap-3 rounded-xl border border-[#DDEBE8] bg-white/95 dark:bg-slate-800/95 px-3 py-3 sm:py-4 shadow-[0_5px_15px_rgba(38,140,145,0.08)] transition-all duration-300 hover:-translate-y-1 hover:border-[#268C91] hover:shadow-[0_12px_28px_rgba(38,140,145,0.20)]">

            <span className="text-xl text-[#268C91] transition-transform duration-300 group-hover:scale-125">
                {item.icon}
            </span>

            <span className="text-xs sm:text-sm font-semibold text-[#263F48] dark:text-white">
                {item.label}
            </span>

        </div>
    );

    const Core = () => (
        <div className="relative group">

            <div className="absolute -inset-5 rounded-4xl bg-[#268C91]/20 blur-2xl opacity-70" />

            <div className="core-3d relative flex items-center justify-center w-28 h-28 sm:w-44 sm:h-44 rounded-2xl border border-[#73C9C5] bg-linear-to-br from-white via-[#DDF1EC] to-[#A5DCD5] shadow-[0_18px_45px_rgba(38,140,145,0.25)] transition-all duration-500 group-hover:-translate-y-2">

                <div className="absolute inset-2 rounded-xl border border-white/70" />

                <div className="text-center relative z-10">
                    <div className="text-4xl sm:text-5xl text-[#176F78]">✧</div>

                    <p className="font-bold text-[#263F48] text-xs sm:text-base mt-2">
                        RootWave AI
                    </p>

                    <p className="text-[9px] sm:text-xs text-[#718187] mt-1">
                        Investigating
                    </p>
                </div>

            </div>
        </div>
    );

    return (
        <section className="relative w-full max-w-6xl mx-auto px-0 sm:px-4 pt-8 sm:pt-10 pb-4">

            <div className="relative rounded-2xl sm:rounded-3xl bg-white/60 dark:bg-slate-900/50 border border-[#DDEBE8] dark:border-slate-700 p-4 sm:p-6 md:p-10 overflow-hidden shadow-[0_20px_60px_rgba(38,140,145,0.08)]">

                {/* Background Effects */}
                <div className="absolute inset-0 pointer-events-none">

                    <div className="absolute w-72 h-72 sm:w-96 sm:h-96 bg-[#8ADBD0]/25 blur-[100px] rounded-full top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />

                    <div className="absolute inset-0 opacity-[0.10]"
                        style={{
                            backgroundImage: "radial-gradient(#268C91 1px, transparent 1px)",
                            backgroundSize: "24px 24px"
                        }}
                    />

                </div>

                {/* ================================= */}
                {/* DESKTOP / TABLET HORIZONTAL FLOW */}
                {/* ================================= */}

                <div className="hidden sm:grid relative grid-cols-3 items-center gap-4 md:gap-8 min-h-87.5">

                    {/* Inputs */}
                    <div className="flex flex-col gap-8 z-10">
                        {inputs.map((item) => (
                            <Card key={item.label} item={item} />
                        ))}
                    </div>

                    {/* Core */}
                    <div className="flex justify-center z-10">
                        <Core />
                    </div>

                    {/* Outputs */}
                    <div className="flex flex-col gap-8 z-10">
                        {outputs.map((item) => (
                            <Card key={item.label} item={item} />
                        ))}
                    </div>

                    {/* Horizontal Animation */}
                    <svg
                        className="absolute inset-0 w-full h-full pointer-events-none"
                        viewBox="0 0 1000 350"
                        preserveAspectRatio="none"
                    >
                        {[75, 175, 275].map((y, i) => (
                            <g key={i}>

                                <path
                                    d={`M 190 ${y} C 310 ${y}, 350 175, 440 175`}
                                    stroke="#70CFC6"
                                    strokeWidth="2"
                                    fill="none"
                                    opacity="0.6"
                                />

                                <path
                                    d={`M 560 175 C 650 175, 690 ${y}, 810 ${y}`}
                                    stroke="#70CFC6"
                                    strokeWidth="2"
                                    fill="none"
                                    opacity="0.6"
                                />

                                <circle r="5" fill="#159E9B">
                                    <animateMotion
                                        dur={`${2.8 + i * 0.5}s`}
                                        repeatCount="indefinite"
                                        path={`M 190 ${y} C 310 ${y}, 350 175, 440 175`}
                                    />
                                </circle>

                                <circle r="5" fill="#159E9B">
                                    <animateMotion
                                        dur={`${3 + i * 0.5}s`}
                                        repeatCount="indefinite"
                                        path={`M 560 175 C 650 175, 690 ${y}, 810 ${y}`}
                                    />
                                </circle>

                            </g>
                        ))}
                    </svg>

                </div>

                {/* ========================= */}
                {/* MOBILE VERTICAL FLOW */}
                {/* ========================= */}

                <div className="sm:hidden relative flex flex-col items-center gap-0 py-4">

                    {/* INPUTS */}
                    <div className="w-full max-w-xs relative z-10">

                        <p className="text-xs font-semibold tracking-widest text-[#268C91] text-center mb-4">
                            EVIDENCE SOURCES
                        </p>

                        <div className="grid grid-cols-3 gap-2">

                            {inputs.map((item) => (
                                <div key={item.label} className="min-w-0">
                                    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[#DDEBE8] bg-white/95 dark:bg-slate-800 px-1 py-4 shadow-sm">

                                        <span className="text-xl text-[#268C91]">
                                            {item.icon}
                                        </span>

                                        <span className="text-[10px] font-semibold text-center text-[#263F48] dark:text-white">
                                            {item.label}
                                        </span>

                                    </div>
                                </div>
                            ))}

                        </div>
                    </div>

                    {/* VERTICAL FLOW 1 */}
                    <div className="relative h-16 w-full flex justify-center items-center">

                        <div className="absolute h-full w-0.5 bg-[#70CFC6]/50" />

                        {[0, 1, 2].map((item) => (
                            <span
                                key={item}
                                className="absolute w-2 h-2 rounded-full bg-[#159E9B] shadow-[0_0_10px_#159E9B] animate-mobile-flow"
                                style={{
                                    animationDelay: `${item * 0.65}s`
                                }}
                            />
                        ))}

                        <span className="absolute bottom-0 text-[#268C91] text-xl">
                            ↓
                        </span>

                    </div>

                    {/* ROOTWAVE CORE */}
                    <div className="relative z-10 flex flex-col items-center">

                        <p className="text-xs font-semibold tracking-widest text-[#268C91] mb-4">
                            AI INVESTIGATION ENGINE
                        </p>

                        <Core />

                    </div>

                    {/* VERTICAL FLOW 2 */}
                    <div className="relative h-16 w-full flex justify-center items-center">

                        <div className="absolute h-full w-0.5 bg-[#70CFC6]/50" />

                        {[0, 1, 2].map((item) => (
                            <span
                                key={item}
                                className="absolute w-2 h-2 rounded-full bg-[#159E9B] shadow-[0_0_10px_#159E9B] animate-mobile-flow"
                                style={{
                                    animationDelay: `${item * 0.65}s`
                                }}
                            />
                        ))}

                        <span className="absolute bottom-0 text-[#268C91] text-xl">
                            ↓
                        </span>

                    </div>

                    {/* OUTPUTS */}
                    <div className="w-full max-w-xs relative z-10">

                        <p className="text-xs font-semibold tracking-widest text-[#268C91] text-center mb-4">
                            INVESTIGATION RESULTS
                        </p>

                        <div className="flex flex-col gap-3">

                            {outputs.map((item) => (
                                <Card key={item.label} item={item} />
                            ))}

                        </div>

                    </div>

                </div>

            </div>

            {/* Mobile Particle Animation */}
            <style>
                {`
                    @keyframes mobileFlow {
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

                    .animate-mobile-flow {
                        animation: mobileFlow 2s linear infinite;
                    }
                `}
            </style>

        </section>
    );
};

export default InvestigationVisual;