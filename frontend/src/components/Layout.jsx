import { useEffect, useState, useCallback } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { checkHealth } from "../api/client";

function BackendStatusIndicator() {
  const [state, setState] = useState({
    status: "loading",
    error: null,
  });

  const verify = useCallback(async () => {
    setState((prev) => ({ ...prev, status: "loading", error: null }));
    try {
      const data = await checkHealth();
      if (data && data.status === "ok") {
        setState({ status: "connected", error: null });
      } else {
        setState({
          status: "disconnected",
          error: `Unexpected health response: ${JSON.stringify(data)}`,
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

  const isConnected = state.status === "connected";
  const isLoading = state.status === "loading";

  const dotClass = isConnected
    ? "bg-success"
    : isLoading
      ? "bg-muted"
      : "bg-danger";

  const label = isConnected
    ? "Backend connected"
    : isLoading
      ? "Checking backend"
      : "Backend disconnected";

  return (
    <button
      type="button"
      onClick={verify}
      title={
        state.error
          ? `Error: ${state.error} (click to recheck)`
          : "Click to recheck /health"
      }
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] border border-border bg-bg text-[12px] text-muted hover:text-ink hover:border-border-strong cursor-pointer"
    >
      <span className={`w-2 h-2 rounded-full ${dotClass}`} />
      <span>{label}</span>
      {!isConnected && !isLoading && (
        <RefreshCw size={16} className="text-muted ml-0.5" />
      )}
    </button>
  );
}

export default function Layout() {
  const navLinkClass = ({ isActive }) =>
    `inline-flex items-center h-12 px-1 text-[13px] font-medium border-b-2 ${
      isActive
        ? "border-accent text-ink"
        : "border-transparent text-muted hover:text-ink"
    }`;

  return (
    <div className="min-h-screen bg-bg text-text flex flex-col">
      <header className="bg-surface border-b border-border">
        <div className="max-w-6xl mx-auto px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <NavLink
              to="/"
              className="rw-serif text-[17px] font-semibold text-ink tracking-tight"
            >
              RootWave
            </NavLink>

            <nav className="flex items-center gap-5" aria-label="Primary">
              <NavLink to="/incidents" className={navLinkClass}>
                Incidents
              </NavLink>
            </nav>
          </div>

          <BackendStatusIndicator />
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-6">
        <Outlet />
      </main>
    </div>
  );
}
