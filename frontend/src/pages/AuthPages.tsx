import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen, Eye, EyeOff } from "lucide-react";
import { api } from "../api/client";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Input } from "../components/Input";
import { useApp } from "../state/AppContext";

export const SignInPage: React.FC = () => {
  const navigate = useNavigate();
  const { refreshAuth, startDemoSession } = useApp();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter both your email and password.");
      return;
    }
    setLoading(true);
    try {
      await api.signin({ email, password });
      await refreshAuth();
      navigate("/app");
    } catch (err: any) {
      setError(err.message || "Sign in failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setLoading(true);
    try {
      await startDemoSession();
      navigate("/app");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center px-4 py-12">
      <Link to="/" className="mb-8 flex items-center gap-2.5 text-ink font-semibold text-lg">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white">
          <BookOpen size={18} />
        </span>
        Bol-Khata
      </Link>

      <Card glass className="w-full max-w-md p-7 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Welcome back</h1>
          <p className="text-sm text-ink-secondary">Sign in to open your shop khata.</p>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}
        {forgotSent && (
          <div className="rounded-2xl bg-accent/10 border border-accent/20 px-4 py-3 text-xs text-accent">
            Password reset instructions are sent to registered shop emails in production deployments.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="owner@mykirana.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Input
            label="Password"
            type={showPw ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            rightSlot={
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="text-ink-secondary hover:text-ink"
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            }
          />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setForgotSent(true)}
              className="text-xs font-medium text-accent hover:underline"
            >
              Forgot password?
            </button>
          </div>

          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
            {loading ? "Signing in..." : "Sign in"}
          </Button>
        </form>

        <div className="relative flex items-center justify-center">
          <span className="h-px w-full bg-hairline" />
          <span className="bg-surface px-3 text-xs text-ink-secondary">or</span>
          <span className="h-px w-full bg-hairline" />
        </div>

        <Button
          type="button"
          variant="secondary"
          size="md"
          className="w-full"
          onClick={handleDemo}
          disabled={loading}
        >
          Continue with Demo Sandbox
        </Button>

        <p className="text-center text-xs text-ink-secondary">
          New to Bol-Khata?{" "}
          <Link to="/signup" className="font-medium text-accent hover:underline">
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
};

export const SignUpPage: React.FC = () => {
  const navigate = useNavigate();
  const { refreshAuth } = useApp();

  const [fullName, setFullName] = useState("");
  const [shopName, setShopName] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState("Hinglish");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setLoading(true);
    try {
      await api.signup({
        email,
        password,
        full_name: fullName,
        shop_name: shopName,
        preferred_language: preferredLanguage,
      });
      await refreshAuth();
      navigate("/app");
    } catch (err: any) {
      setError(err.message || "Could not create account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center px-4 py-12">
      <Link to="/" className="mb-8 flex items-center gap-2.5 text-ink font-semibold text-lg">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white">
          <BookOpen size={18} />
        </span>
        Bol-Khata
      </Link>

      <Card glass className="w-full max-w-md p-7 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Create your shop account</h1>
          <p className="text-sm text-ink-secondary">
            Includes starter kirana inventory and customer templates.
          </p>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Your name"
            placeholder="Rajesh Gupta"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Input
            label="Shop name"
            placeholder="Gupta Kirana & General Store"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            required
          />
          <div className="space-y-1.5">
            <label htmlFor="pref-lang" className="block text-xs font-medium text-ink-secondary">
              Preferred voice language
            </label>
            <select
              id="pref-lang"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="w-full rounded-2xl border border-hairline bg-surface px-4 py-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="Hinglish">Hinglish (Hindi + English)</option>
              <option value="Hindi">Hindi</option>
              <option value="Tanglish">Tanglish (Tamil + English)</option>
              <option value="Tamil">Tamil</option>
            </select>
          </div>
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="owner@mykirana.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            label="Password"
            type={showPw ? "text" : "password"}
            autoComplete="new-password"
            placeholder="At least 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            rightSlot={
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="text-ink-secondary hover:text-ink"
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            }
          />

          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
            {loading ? "Creating shop..." : "Get started"}
          </Button>
        </form>

        <p className="text-center text-xs text-ink-secondary">
          Already have an account?{" "}
          <Link to="/signin" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
};
