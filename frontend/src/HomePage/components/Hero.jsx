import { useNavigate } from "react-router-dom";
import InvestigationVisual from "./InvestigationVisual";

const Hero = () => {
    const navigate = useNavigate();

    return (
        <section className="relative isolate overflow-hidden px-4 sm:px-6 pt-12 sm:pt-16 pb-4 bg-[#FCE4EC] dark:bg-[#111827]">

            {/* Background Effects */}
            <div className="absolute inset-0 z-0 pointer-events-none">
                <div className="absolute 
                    w-72 h-72 sm:w-96 sm:h-96 lg:w-125 lg:h-125
                    rounded-full bg-[#A9CBEA]/30
                    blur-[100px] lg:blur-[130px]
                    top-10 sm:top-20 -right-32 sm:-right-40"
                />
            </div>

            {/* Hero Content */}
            <div className="relative z-10 w-full mx-auto text-center">

                {/* Label */}
                <p className="text-[10px] sm:text-xs md:text-sm font-semibold tracking-[0.15em] sm:tracking-[0.2em] text-[#268C91] mb-5 sm:mb-6">
                    AI-POWERED INCIDENT INVESTIGATION PLATFORM
                </p>

                {/* Heading */}
                <h1 className="max-w-5xl mx-auto text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold text-[#263F48] dark:text-white leading-tight">
                    From Incident Chaos
                    <br className="hidden sm:block" />
                    {" "}to Root Cause Clarity.
                </h1>

                {/* Subtitle */}
                <p className="max-w-3xl mx-auto font-bold text-[#3a606d] dark:text-[#8ADBD0] text-base sm:text-lg md:text-xl mt-4 leading-relaxed">
                    Every Incident Tells a Story. We Help You Uncover What Went Wrong.
                </p>

                {/* Description */}
                <p className="max-w-2xl mx-auto mt-5 sm:mt-8 px-2 text-sm sm:text-base md:text-lg text-[#718187] dark:text-gray-400 leading-relaxed">
                    Bring logs, metrics, and operational evidence together to investigate
                    complex incidents and uncover their probable root causes with AI.
                </p>

                {/* Buttons */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 mt-8 sm:mt-12">

                    <button className="w-full sm:w-auto px-7 py-3 rounded-lg bg-[#268C91] text-white font-medium hover:bg-[#176F78] transition">
                        Explore Demo →
                    </button>

                    <button
                        onClick={() => navigate("/working")}
                        className="w-full sm:w-auto px-7 py-3 rounded-lg border border-[#268C91] text-[#268C91] dark:text-white font-medium hover:bg-[#DDF1EC] transition"
                    >
                        How It Works
                    </button>

                </div>

                {/* Investigation Visual */}
                <div className="w-full mt-6 sm:mt-4">
                    <InvestigationVisual />
                </div>

            </div>

        </section>
    );
};

export default Hero;