
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Sun, Moon, Menu, X, ChevronDown } from "lucide-react";
import MegaMenu from "./MegaMenu";
import { megaMenuData } from "./megaMenuData";

const Navbar = () => {
    const navigate = useNavigate();

    const [activeMenu, setActiveMenu] = useState(null);
    const [mobileOpen, setMobileOpen] = useState(false);

    // Load previously saved theme
    const [darkMode, SetDarkMode] = useState(
        () => localStorage.getItem("rootwave-theme") === "dark"
    );

    // Apply and save theme
    useEffect(() => {
        document.documentElement.classList.toggle("dark", darkMode);

        localStorage.setItem(
            "rootwave-theme",
            darkMode ? "dark" : "light"
        );

        window.dispatchEvent(new Event("rootwave-theme-change"));
    }, [darkMode]);

    const toggleMenu = (menu) => {
        setActiveMenu((prev) => (prev === menu ? null : menu));
    };

    // Navigate to Dashboard
    const handleLogin = () => {
        setMobileOpen(false);
        setActiveMenu(null);
        navigate("/dashboard");
    };

    const menus = ["product", "solutions", "resources", "customers"];

    return (
        <nav
            onMouseLeave={() => setActiveMenu(null)}
            className="relative z-50 w-full bg-[#F8FAFA] dark:bg-[#111827] transition-colors duration-300"
        >
            <div className="relative w-full flex items-center justify-between px-4 sm:px-6 lg:px-6 xl:px-8 py-4 lg:py-5">

                {/* Logo */}
                <a
                    href="/"
                    className="relative z-10 text-xl sm:text-2xl font-bold tracking-tight text-[#263F48] dark:text-white shrink-0"
                >
                    RootWave<span className="text-[#268C91]">AI</span>
                </a>

                {/* Desktop Navigation */}
                <div className="hidden lg:flex absolute left-1/2 -translate-x-1/2 items-center gap-7 xl:gap-10">

                    {menus.map((menu) => (
                        <button
                            key={menu}
                            onMouseEnter={() => setActiveMenu(menu)}
                            onClick={() => toggleMenu(menu)}
                            aria-expanded={activeMenu === menu}
                            className={`relative capitalize text-base xl:text-lg font-medium whitespace-nowrap transition-colors duration-200
                                ${activeMenu === menu
                                    ? "text-[#268C91]"
                                    : "text-gray-700 dark:text-gray-200 hover:text-[#268C91]"
                                }`}
                        >
                            {menu}

                            <span
                                className={`absolute -bottom-2 left-0 h-0.5 rounded-full bg-[#268C91] transition-all duration-300
                                    ${activeMenu === menu ? "w-full" : "w-0"}`}
                            />
                        </button>
                    ))}

                </div>

                {/* Desktop Actions */}
                <div className="relative z-10 hidden lg:flex items-center gap-3 xl:gap-5 shrink-0">

                    <button
                        onClick={() => SetDarkMode(!darkMode)}
                        aria-label="Toggle dark mode"
                        className="p-2.5 rounded-full text-[#263F48] dark:text-gray-200 hover:bg-[#DDF1EC] dark:hover:bg-gray-700 transition-all duration-200"
                    >
                        {darkMode ? <Sun size={20} /> : <Moon size={20} />}
                    </button>

                    <button
                        onClick={handleLogin}
                        className="px-6 py-2.5 rounded-lg bg-[#268C91] text-white text-base font-semibold hover:bg-[#176F78] hover:shadow-lg hover:shadow-[#268C91]/20 transition-all duration-200"
                    >
                        Login
                    </button>

                </div>

                {/* Mobile Actions */}
                <div className="relative z-10 flex lg:hidden items-center gap-2 sm:gap-3">

                    <button
                        onClick={() => SetDarkMode(!darkMode)}
                        aria-label="Toggle dark mode"
                        className="p-2 rounded-full text-[#263F48] dark:text-white hover:bg-[#DDF1EC] dark:hover:bg-gray-700 transition"
                    >
                        {darkMode ? <Sun size={19} /> : <Moon size={19} />}
                    </button>

                    <button
                        onClick={() => {
                            setMobileOpen(!mobileOpen);
                            setActiveMenu(null);
                        }}
                        aria-label="Toggle navigation menu"
                        aria-expanded={mobileOpen}
                        className="p-2 rounded-lg text-[#263F48] dark:text-white hover:bg-[#DDF1EC] dark:hover:bg-gray-700 transition"
                    >
                        {mobileOpen ? <X size={25} /> : <Menu size={25} />}
                    </button>

                </div>
            </div>

            {/* Mobile Navigation */}
            {mobileOpen && (
                <div className="absolute top-full left-0 w-full lg:hidden bg-white dark:bg-[#111827] shadow-xl border-t border-gray-100 dark:border-gray-700 px-5 sm:px-8 py-5">

                    <div className="flex flex-col">

                        {menus.map((menu) => (
                            <div key={menu} className="border-b border-gray-100 dark:border-gray-700">

                                <button
                                    onClick={() => toggleMenu(menu)}
                                    aria-expanded={activeMenu === menu}
                                    className="w-full flex items-center justify-between py-4 capitalize text-base font-medium text-gray-700 dark:text-gray-200 hover:text-[#268C91] transition"
                                >
                                    {menu}

                                    <ChevronDown
                                        size={18}
                                        className={`transition-transform duration-300 ${
                                            activeMenu === menu ? "rotate-180" : ""
                                        }`}
                                    />
                                </button>

                                {/* Mobile Submenu */}
                                {activeMenu === menu && (
                                    <div className="pb-5 pl-3 space-y-5">

                                        {megaMenuData[menu]?.map((column, index) => (
                                            <div key={index}>

                                                <h3 className="text-xs uppercase tracking-wider text-[#268C91] font-semibold mb-3">
                                                    {column.heading}
                                                </h3>

                                                <div className="space-y-3">
                                                    {column.items.map((item, itemIndex) => (
                                                        <a
                                                            key={itemIndex}
                                                            href="#"
                                                            onClick={() => setMobileOpen(false)}
                                                            className="block text-sm text-gray-600 dark:text-gray-300 hover:text-[#268C91] transition"
                                                        >
                                                            {item}
                                                        </a>
                                                    ))}
                                                </div>

                                            </div>
                                        ))}

                                    </div>
                                )}

                            </div>
                        ))}

                    </div>

                    {/* Mobile Login */}
                    <button
                        onClick={handleLogin}
                        className="w-full mt-5 bg-[#268C91] text-white py-3 rounded-lg text-base font-semibold hover:bg-[#176F78] transition"
                    >
                        Login
                    </button>

                </div>
            )}

            {/* Desktop Overlay */}
            {activeMenu && (
                <div
                    className="hidden lg:block fixed inset-0 top-20 bg-black/20 backdrop-blur-sm z-40"
                    onClick={() => setActiveMenu(null)}
                />
            )}

            {/* Desktop Mega Menu */}
            <div className="hidden lg:block">
                <MegaMenu activeMenu={activeMenu} />
            </div>

        </nav>
    );
};

export default Navbar;
