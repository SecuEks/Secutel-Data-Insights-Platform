// @ts-nocheck
import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";

import SecutelLogo from "@/components/sdip/SecutelLogo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:4000";

// "password" (default) → password form only
// "both"               → password form + Microsoft button
// "oidc"               → Microsoft button only
const AUTH_MODE = import.meta.env.VITE_AUTH_MODE || "password";

const OIDC_ERROR_MESSAGES = {
  account_disabled:
    "Your account has been disabled. Contact an administrator.",
  state_missing: "Sign-in session expired. Please try again.",
  state_corrupt: "Sign-in session expired. Please try again.",
  state_mismatch: "Sign-in session expired. Please try again.",
  code_missing: "Sign-in was cancelled.",
  token_exchange_failed:
    "Could not complete sign-in. Please try again.",
  invalid_id_token:
    "Sign-in failed validation. Please try again.",
  network_error:
    "Network error. Please check your connection and try again.",
  exchange_failed:
    "Could not complete sign-in. Please try again.",
  exchange_invalid_response:
    "Sign-in returned an unexpected response. Please try again.",
  callback_missing_code:
    "Sign-in was interrupted. Please try again.",
};

function mapOidcError(code) {
  return OIDC_ERROR_MESSAGES[code] || decodeURIComponent(code);
}

function MicrosoftIcon({ className = "h-4 w-4" }) {
  return (
    <svg viewBox="0 0 23 23" className={className} aria-hidden="true">
      <rect x="1" y="1" width="10" height="10" fill="#f25022" />
      <rect x="12" y="1" width="10" height="10" fill="#7fba00" />
      <rect x="1" y="12" width="10" height="10" fill="#00a4ef" />
      <rect x="12" y="12" width="10" height="10" fill="#ffb900" />
    </svg>
  );
}

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  // Seed the error from ?error=... so a failed OIDC callback shows a
  // friendly message on first paint.
  const [error, setError] = useState(() => {
    const q = params.get("error");
    return q ? mapOidcError(q) : "";
  });

  const showPassword = AUTH_MODE !== "oidc";
  const showMicrosoft = AUTH_MODE !== "password";

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(email.trim(), password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err?.data?.error ||
          err?.message ||
          "Unable to sign in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const onMicrosoft = () => {
    // Full-page redirect: the backend sets the state cookie and 302s
    // to Microsoft. Nothing to do in JS beyond navigating.
    window.location.href = `${API_BASE_URL}/api/auth/oidc/login`;
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 items-center rounded-lg bg-white px-4">
            <SecutelLogo className="h-8" />
          </div>
          <div className="text-center">
            <h1 className="font-display text-xl font-semibold text-foreground">
              Secutel Data Insights
            </h1>
            <p className="text-sm text-muted-foreground">
              Secure enterprise access — authorized personnel only
            </p>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-border bg-card p-6">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/5 dark:text-rose-400">
              {error}
            </div>
          )}

          {showMicrosoft && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={onMicrosoft}
              disabled={busy}
            >
              <MicrosoftIcon className="mr-2 h-4 w-4" />
              Sign in with Microsoft
            </Button>
          )}

          {showMicrosoft && showPassword && (
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                <span className="bg-card px-2 text-muted-foreground">
                  or
                </span>
              </div>
            </div>
          )}

          {showPassword && (
            <form onSubmit={onSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-foreground">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@secutel.co.za"
                  autoComplete="username"
                  required
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-foreground">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                {busy ? "Signing in…" : "Sign in"}
              </Button>
            </form>
          )}
        </div>

      </div>
    </div>
  );
}