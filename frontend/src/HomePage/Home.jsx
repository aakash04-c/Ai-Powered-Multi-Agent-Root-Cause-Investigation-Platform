import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import Features from "./components/Features";
import HowItWorks from "./components/HowItWorks";
import Footer from "./components/Footer";

const Home = () => {
  return (
    <main className="bg-[#FCE4EC] min-h-screen dark:bg-[#111827] text-gray-900 dark:text-white transition-colors duration-300">
      <Navbar />
      <Hero />
      <Features />
      <HowItWorks />
      <Footer />
    </main>
  );
};

export default Home;
