import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

// Homepage
import Home from "./HomePage/Home";
import WorkingButton from "./HomePage/pages/WorkingButton";

// Dashboard
import Layout from "./components/Layout";
import DashboardPage from "./pages/DashboardPage";
import IncidentDetailPage from "./pages/IncidentDetailPage";
import IncidentsListPage from "./pages/IncidentsListPage";
import NewIncidentPage from "./pages/NewIncidentPage";
import AIAssistant from "./pages/AIAssistant";

export default function App() {

  // Apply saved theme globally
  useEffect(() => {
    const savedTheme = localStorage.getItem("rootwave-theme");

    document.documentElement.classList.toggle(
      "dark",
      savedTheme === "dark"
    );
  }, []);

  return (
    <BrowserRouter>
      <Routes>

        {/* Public Homepage */}
        <Route path="/" element={<Home />} />

        {/* Working / Product Explanation Page */}
        <Route path="/working" element={<WorkingButton />} />

        {/* Dashboard Application */}
        <Route path="/dashboard" element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="incidents" element={<IncidentsListPage />} />
          <Route path="incidents/new" element={<NewIncidentPage />} />
          <Route path="incidents/:id" element={<IncidentDetailPage />} />
          <Route path="assistant" element={<AIAssistant />} />
        </Route>

        {/* Redirect unknown routes */}
        <Route path="*" element={<Navigate to="/" replace />} />

      </Routes>
    </BrowserRouter>
  );
}