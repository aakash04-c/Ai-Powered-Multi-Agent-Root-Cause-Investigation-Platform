
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  Activity,
  Network,
  Zap,
} from "lucide-react";
import "./Login.css";

export default function Login() {
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    setMessage("");
    navigate("/dashboard");
  };

  return (
    <main className="auth-page">

      {/* Left Branding Section */}
      <section className="auth-brand-panel">

        <Link to="/" className="auth-logo">
          RootWave<span>AI</span>
        </Link>

        <div className="auth-brand-content">
          <div className="auth-eyebrow">
            <span className="auth-status-dot" />
            AI-POWERED INCIDENT INTELLIGENCE
          </div>

          <h1>
            Resolve incidents.
            <br />
            <span>Restore confidence.</span>
          </h1>

          <p>
            Investigate complex production incidents with intelligent
            multi-agent analysis, connected evidence and actionable insights.
          </p>

          <div className="auth-visual">
            <div className="auth-visual-glow" />

            <div className="auth-orbit auth-orbit-one" />
            <div className="auth-orbit auth-orbit-two" />

            <div className="auth-core">
              <Network size={35} strokeWidth={1.5} />
              <span>ROOTWAVE AI</span>
            </div>

            <div className="auth-node auth-node-one">
              <Activity size={20} />
            </div>

            <div className="auth-node auth-node-two">
              <Zap size={20} />
            </div>

            <div className="auth-node auth-node-three">
              <ShieldCheck size={20} />
            </div>

            <div className="auth-connection auth-line-one" />
            <div className="auth-connection auth-line-two" />
            <div className="auth-connection auth-line-three" />
          </div>
        </div>

        <div className="auth-brand-footer">
          Intelligent investigation. Faster resolution.
        </div>
      </section>

      {/* Right Login Section */}
      <section className="auth-form-panel">

        <div className="auth-form-wrapper">

          <div className="auth-mobile-logo">
            RootWave<span>AI</span>
          </div>

          <div className="auth-heading">
            <span className="auth-welcome">WELCOME BACK</span>
            <h2>Sign in to your account</h2>
            <p>
              Enter your credentials to access your workspace.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">

            <div className="auth-field">
              <label htmlFor="email">Work email address</label>
              <input
                id="email"
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="auth-field">
              <label htmlFor="password">Password</label>

              <div className="auth-password-wrapper">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />

                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            <div className="auth-form-options">
              <label className="auth-remember">
                <input type="checkbox" />
                <span>Remember me</span>
              </label>

              <button
                type="button"
                className="auth-forgot"
                onClick={() =>
                  setMessage("Password recovery is not configured yet.")
                }
              >
                Forgot password?
              </button>
            </div>

            <button type="submit" className="auth-submit">
              Sign In
              <ArrowRight size={19} />
            </button>

            {message && (
              <p className="auth-message" role="status">
                {message}
              </p>
            )}

          </form>

          <div className="auth-switch">
            Don't have an account?
            <Link to="/signup">Create an account</Link>
          </div>

          <div className="auth-security">
            <ShieldCheck size={17} />
            Secure access to your incident workspace
          </div>

        </div>
      </section>
    </main>
  );
}
