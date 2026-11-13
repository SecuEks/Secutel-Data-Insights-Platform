// @ts-nocheck
import { useEffect } from "react";
import { Loader2 } from "lucide-react";

import SecutelLogo from "@/components/sdip/SecutelLogo";
import { setSession } from "@/api/apiClient";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:4000";

/**
 * Landing page for the Microsoft OIDC redirect.
 *
 * Backend redirects here as `/auth/callback?code=<one-time-handoff>`
 * after it has already validated the ID token and created a session.
 * We trade the handoff for real tokens, store them, and bounce to `/`.
 *
 * The handoff code is single-use and expires in 60s — a page refresh
 * after a successful exchange will fail and fall back to `/login`.
 */
export default function AuthCallback() {
  useEffect(() => {
    let cancelled = false;

    const fail = (reason) => {
      if (cancelled) return;
      window.location.replace(
        `/login?error=${encodeURIComponent(reason)}`,
      );
    };

    const run = async () => {
      const code = new URLSearchParams(window.location.search).get(
        "code",
      );

      // No code means the user hit this URL directly. Send them home
      // and let ProtectedRoute handle the "not logged in" case.
      if (!code) {
        window.location.replace("/");
        return;
      }

      try {
        const res = await fetch(
          `${API_BASE_URL}/api/auth/oidc/exchange`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
          },
        );

        const json = await res.json().catch(() => ({}));

        if (!res.ok) {
          fail(json?.error || "exchange_failed");
          return;
        }

        const { accessToken, refreshToken, user } = json?.data || {};
        if (!accessToken || !user) {
          fail("exchange_invalid_response");
          return;
        }

        setSession({ accessToken, refreshToken, user });

        // Full reload so AuthProvider picks up the new session.
        window.location.replace("/");
      } catch {
        fail("network_error");
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md space-y-4 text-center">
        <div className="flex justify-center">
          <div className="flex h-12 items-center rounded-lg bg-white px-4">
            <SecutelLogo className="h-8" />
          </div>
        </div>
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Completing sign-in…
        </div>
      </div>
    </div>
  );
}