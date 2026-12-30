
import { useEffect, useState, useCallback } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Activity,
  LayoutDashboard,
  AlertTriangle,
  RefreshCw,
  ChevronRight,
  BrainCircuit,
} from "lucide-react";

import { checkHealth } from "../api/client";
import "./Layout.css";

function BackendStatusIndicator() {
  const [state, setState] = useState({
    status: "loading",
    error: null,
  });

  const verify = useCallback(async () => {
    setState({ status: "loading", error: null });

    try {
      const data = await checkHealth();

      if (data && data.status === "ok") {
        setState({ status: "connected", error: null });
      } else {
        setState({
          status: "disconnected",
          error: "Unexpected health response",
        });
      }
    } catch (err) {
      setState({
        status: "disconnected",
        error: err.message || "Backend unreachable",
      });
    }
  }, []);

  useEffect(() => {
    verify();
  }, [verify]);

  const connected = state.status === "connected";
  const loading = state.status === "loading";

  return (
    <button
      type="button"
      onClick={verify}
      title={state.error || "Click to check backend connection"}
      className="layout-status-card"
    >
      <span
        className={`layout-status-dot ${connected ? "connected" : loading ? "loading" : "disconnected"
          }`}
      />

      <span className="layout-status-content">
        <span className="layout-status-title">
          {connected
            ? "Backend connected"
            : loading
              ? "Checking backend..."
              : "Backend disconnected"}
        </span>

        <span className="layout-status-subtitle">
          {connected ? "API operational" : "Click to recheck"}
        </span>
      </span>

      {!connected && !loading && (
        <RefreshCw size={14} className="layout-status-refresh" />
      )}
    </button>
  );
}

export default function Layout() {
  const navItems = [
    {
      label: "Dashboard",
      path: "/dashboard",
      icon: LayoutDashboard,
      end: true,
    },
    {
      label: "Incidents",
      path: "/dashboard/incidents",
      icon: AlertTriangle,
    },
    {
      label: "AI Assistant",
      path: "/dashboard/assistant",
      icon: BrainCircuit,
    },
  ];

  return (
    <div className="rootwave-layout">
      <aside className="rootwave-sidebar">
        <div className="rootwave-brand">
          <div className="rootwave-brand-text">
            <h1>
              RootWave<span>AI</span>
            </h1>
            <p>INTELLIGENCE PLATFORM</p>
          </div>
        </div>

        <div className="rootwave-navigation">
          <p className="rootwave-section-label">WORKSPACE</p>

          <nav className="rootwave-nav-list" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.end}
                  className={({ isActive }) =>
                    `rootwave-nav-item ${isActive ? "active" : ""}`
                  }
                >
                  <Icon size={18} strokeWidth={1.9} />
                  <span>{item.label}</span>
                  <ChevronRight className="rootwave-nav-arrow" size={15} />
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="rootwave-sidebar-bottom">
          <div className="rootwave-system-heading">
            <Activity size={15} />
            <span>SYSTEM STATUS</span>
          </div>

          <BackendStatusIndicator />

          <div className="rootwave-sidebar-footer">
            <div className="rootwave-footer-brand">
              <span className="rootwave-footer-dot" />
              RootWave AI
            </div>
            <span>Operations Platform</span>
          </div>
        </div>
      </aside>

      <div className="rootwave-main">
        <header className="rootwave-topbar">
          <p>
            Enterprise Operations <span>/</span> SRE
          </p>

          <div className="rootwave-topbar-status">
            <span />
            Operations Console
          </div>
        </header>

        <main className="rootwave-main-content">
          <div className="rootwave-page-container">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
