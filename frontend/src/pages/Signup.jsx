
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
import "./Signup.css";

export default function Signup() {
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();

    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setMessage("");
    navigate("/dashboard");
  };

  return (
    <main className="signup-page">

      {/* Left Branding Section */}
      <section className="signup-brand-panel">

        <Link to="/" className="signup-logo">
          RootWave<span>AI</span>
        </Link>

        <div className="signup-brand-content">

          <div className="signup-eyebrow">
            <span className="signup-status-dot" />
            AI-POWERED INCIDENT INTELLIGENCE
          </div>

          <h1>
            Build resilience.
            <br />
            <span>Stay in control.</span>
          </h1>

          <p>
            Create your workspace and bring intelligent incident
            investigation, connected evidence and faster resolution
            to your team.
          </p>

          <div className="signup-visual">
            <div className="signup-visual-glow" />

            <div className="signup-orbit signup-orbit-one" />
            <div className="signup-orbit signup-orbit-two" />

            <div className="signup-core">
              <Network size={35} strokeWidth={1.5} />
              <span>ROOTWAVE AI</span>
            </div>

            <div className="signup-node signup-node-one">
              <Activity size={20} />
            </div>

            <div className="signup-node signup-node-two">
              <Zap size={20} />
            </div>

            <div className="signup-node signup-node-three">
              <ShieldCheck size={20} />
            </div>

            <div className="signup-connection signup-line-one" />
            <div className="signup-connection signup-line-two" />
            <div className="signup-connection signup-line-three" />
          </div>

        </div>

        <div className="signup-brand-footer">
          Intelligent investigation. Faster resolution.
        </div>

      </section>

      {/* Right Signup Section */}
      <section className="signup-form-panel">

        <div className="signup-form-wrapper">

          <div className="signup-mobile-logo">
            RootWave<span>AI</span>
          </div>

          <div className="signup-heading">
            <span className="signup-welcome">GET STARTED</span>
            <h2>Create your account</h2>
            <p>
              Enter your details to create your RootWave AI workspace.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="signup-form">

            <div className="signup-field">
              <label htmlFor="name">Full name</label>
              <input
                id="name"
                type="text"
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="signup-field">
              <label htmlFor="signup-email">Work email address</label>
              <input
                id="signup-email"
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="signup-field">
              <label htmlFor="signup-password">Password</label>

              <div className="signup-password-wrapper">
                <input
                  id="signup-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Create a password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />

                <button
                  type="button"
                  className="signup-password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            <div className="signup-field">
              <label htmlFor="confirm-password">Confirm password</label>

              <div className="signup-password-wrapper">
                <input
                  id="confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                />

                <button
                  type="button"
                  className="signup-password-toggle"
                  onClick={() =>
                    setShowConfirmPassword(!showConfirmPassword)
                  }
                  aria-label={
                    showConfirmPassword ? "Hide password" : "Show password"
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>
              </div>
            </div>

            {message && (
              <p className="signup-message" role="alert">
                {message}
              </p>
            )}

            <button type="submit" className="signup-submit">
              Create Account
              <ArrowRight size={19} />
            </button>

          </form>

          <div className="signup-switch">
            Already have an account?
            <Link to="/login">Sign in</Link>
          </div>

          <div className="signup-security">
            <ShieldCheck size={17} />
            Secure access to your incident workspace
          </div>

        </div>

      </section>

    </main>
  );
}
