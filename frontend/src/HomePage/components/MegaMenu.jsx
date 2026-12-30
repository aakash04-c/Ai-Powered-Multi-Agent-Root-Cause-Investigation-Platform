import { megaMenuData } from "./megaMenuData";

const MegaMenu = ({ activeMenu }) => {

    if (!activeMenu) return null;

    const menuItems = megaMenuData[activeMenu];

    if (!menuItems) return null;

    return (
        <div className="absolute top-full left-0 w-full bg-white dark:bg-[#111827] shadow-xl rounded-b-2xl p-6 md:p-8 xl:p-10 z-50">

            <div className="grid grid-cols-4 gap-6 lg:gap-8">

                {menuItems.map((column, index) => (

                    <div key={index}>

                        <h3 className="text-gray-400 dark:text-gray-500 mb-4 lg:mb-6 font-medium text-sm">
                            {column.heading}
                        </h3>

                        <div className="space-y-4 lg:space-y-5">

                            {column.items.map((item, itemIndex) => (

                                <a
                                    key={itemIndex}
                                    href="#"
                                    className="block text-sm lg:text-base text-gray-900 dark:text-white hover:text-[#268C91] transition-colors"
                                >
                                    {item}
                                </a>

                            ))}

                        </div>

                    </div>

                ))}

            </div>

        </div>
    );
};

export default MegaMenu;