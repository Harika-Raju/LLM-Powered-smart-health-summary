// src/LandingPage.tsx
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import Ellipse1 from "../assets/ellipse-1.svg";
import Ellipse2 from "../assets/ellipse-2.svg";
import GoogleLogo from "../assets/google-logo.svg";
// import our new firebase-backed authService
import { authService } from "./authService";

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [error, setError] = useState("");
  const [googleAccount, setGoogleAccount] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleEmailSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isLoginMode) {
        // Login
        const result = await authService.signInWithEmail(email.trim(), password);
        if (result.success) {
          // already persisted currentUserEmail in authService
          navigate("/home");
        } else {
          setError(result.error || "Invalid email id or password");
        }
      } else {
        // Signup
        if (password !== confirmPassword) {
          setError("Passwords do not match");
          setLoading(false);
          return;
        }

        const passwordValidation = validatePassword(password);
        if (!passwordValidation.valid) {
          setError(passwordValidation.error || "Password does not meet requirements");
          setLoading(false);
          return;
        }

        const result = await authService.signUpWithEmail(email.trim(), password);
        if (result.success) {
          navigate("/home");
        } else {
          setError(result.error || "Failed to create account");
        }
      }
    } catch (err: any) {
      setError(err?.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleContinue = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await authService.signInWithGoogle();
      if (res.success && res.user) {
        setGoogleAccount(res.user.name || res.user.email || "Google User");
        // navigation and localStorage handled inside service
        navigate("/home");
      } else {
        setError(res.error || "Failed to sign in with Google");
      }
    } catch (err: any) {
      setError(err?.message || "Google sign-in failed");
    } finally {
      setLoading(false);
    }
  };

  const validatePassword = (pwd: string): { valid: boolean; error?: string } => {
    if (pwd.length < 8) {
      return { valid: false, error: "Password must be at least 8 characters long" };
    }

    if (!/[A-Z]/.test(pwd)) {
      return { valid: false, error: "Password must contain at least one uppercase letter" };
    }

    if (!/[a-z]/.test(pwd)) {
      return { valid: false, error: "Password must contain at least one lowercase letter" };
    }

    if (!/[0-9]/.test(pwd)) {
      return { valid: false, error: "Password must contain at least one number" };
    }

    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd)) {
      return { valid: false, error: "Password must contain at least one special character" };
    }

    return { valid: true };
  };

  const toggleMode = () => {
    setIsLoginMode(!isLoginMode);
    setError("");
    setPassword("");
    setConfirmPassword("");
  };

  return (
    <div className="landing-root">
      <img src={Ellipse1} alt="" className="bg-ellipse bg-ellipse-blue" aria-hidden="true" />
      <img src={Ellipse2} alt="" className="bg-ellipse bg-ellipse-green" aria-hidden="true" />

      <main className="landing-main">
        <h1 className="landing-title">Smart Summary</h1>

        <section className="landing-card" aria-label={isLoginMode ? "Log in" : "Create an account"}>
          <div className="card-copy">
            <h2 className="card-title">{isLoginMode ? "Log in" : "Create an account"}</h2>
            <p className="card-subcopy">
              {isLoginMode ? "Enter your email and password to log in" : "Enter your email to sign up for this app"}
            </p>
          </div>

          {error && <div className="auth-error">{error}</div>}

          {googleAccount && <div className="google-account-display"><span className="google-account-text">Signed in as: {googleAccount}</span></div>}

          <form className="card-form" onSubmit={handleEmailSubmit}>
            <div className="field-row">
              <div className="field">
                <input
                  id="email"
                  name="email"
                  type="email"
                  className="field-input"
                  placeholder="email@domain.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(""); }}
                  required
                  disabled={!!googleAccount || loading}
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field field-with-icon">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  className="field-input"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(""); }}
                  required
                  disabled={!!googleAccount || loading}
                />
                <button
                  type="button"
                  className="field-icon-button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  disabled={!!googleAccount || loading}
                >
                  {showPassword ? ( /* eye-off */ <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /></svg> ) : ( /* eye */ <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>)}
                </button>
              </div>
            </div>

            {!isLoginMode && (
              <div className="password-requirements">
                <p className="password-requirements-title">Password must contain:</p>
                <ul className="password-requirements-list">
                  <li className={password.length >= 8 ? "requirement-met" : ""}>At least 8 characters</li>
                  <li className={/[A-Z]/.test(password) ? "requirement-met" : ""}>One uppercase letter</li>
                  <li className={/[a-z]/.test(password) ? "requirement-met" : ""}>One lowercase letter</li>
                  <li className={/[0-9]/.test(password) ? "requirement-met" : ""}>One number</li>
                  <li className={/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password) ? "requirement-met" : ""}>One special character</li>
                </ul>
              </div>
            )}

            {!isLoginMode && (
              <div className="field-row">
                <div className="field field-with-icon">
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    className="field-input"
                    placeholder="Confirm password"
                    value={confirmPassword}
                    onChange={(e) => { setConfirmPassword(e.target.value); setError(""); }}
                    required
                    disabled={loading}
                  />
                  <button
                    type="button"
                    className="field-icon-button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    disabled={loading}
                  >
                    {showConfirmPassword ? ( /* eye-off */ <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /></svg> ) : ( /* eye */ <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>)}
                  </button>
                </div>
              </div>
            )}

            {!isLoginMode && <p className="auth-note">Remember your email id and password to log in next time.</p>}

            <button type="submit" className="btn btn-primary btn-wide" disabled={!!googleAccount || loading}>
              {loading ? (isLoginMode ? "Logging in..." : "Creating account...") : (isLoginMode ? "Log in" : "Sign up with email")}
            </button>
          </form>

          <div className="auth-toggle">
            <button type="button" className="auth-toggle-link" onClick={toggleMode} disabled={loading}>
              {isLoginMode ? "Don't have an account? Sign up" : "Already have an account? Log in"}
            </button>
          </div>

          <div className="divider">
            <span className="divider-line" />
            <span className="divider-label">or continue with</span>
            <span className="divider-line" />
          </div>

          <button className="btn btn-secondary btn-wide" type="button" onClick={handleGoogleContinue} disabled={!!googleAccount || loading}>
            <span className="google-icon">
              <img src={GoogleLogo} alt="Google" width={20} height={20} />
            </span>
            <span className="google-label">{googleAccount ? `Signed in as ${googleAccount}` : (isLoginMode ? "Continue with Google" : "Sign up with Google")}</span>
          </button>

          <p className="terms">By clicking continue, you agree to our Terms of Service and Privacy Policy</p>
        </section>
      </main>
    </div>
  );
};

export default LandingPage;
