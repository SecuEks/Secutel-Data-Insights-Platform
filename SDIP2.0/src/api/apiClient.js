// @ts-nocheck
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:4000";

const ACCESS_KEY = "sdip_access_token";
const REFRESH_KEY = "sdip_refresh_token";
const USER_KEY = "sdip_user";

export function getAccessToken() { return localStorage.getItem(ACCESS_KEY); }
export function getRefreshToken() { return localStorage.getItem(REFRESH_KEY); }
export function getStoredUser() {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { localStorage.removeItem(USER_KEY); return null; }
}

export function setSession({ accessToken, refreshToken, user }) {
  if (accessToken) localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

let refreshInFlight = null;

async function refreshAccessToken() {
  if (refreshInFlight) return refreshInFlight;
  const rt = getRefreshToken();
  if (!rt) return null;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: rt }),
      });
      if (!res.ok) {
        clearSession();
        return null;
      }
      const json = await res.json();
      const { accessToken, user } = json.data || {};
      if (accessToken) localStorage.setItem(ACCESS_KEY, accessToken);
      if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
      return accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest(path, options = {}) {
  const doFetch = async () => {
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    const token = getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  };

  let response = await doFetch();

  // Silent refresh on 401, then retry once.
  if (
    response.status === 401 &&
    !path.startsWith("/api/auth/login") &&
    !path.startsWith("/api/auth/refresh") &&
    getRefreshToken()
  ) {
    const newToken = await refreshAccessToken();
    if (newToken) response = await doFetch();
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const error = new Error(
      typeof data === "object" && data?.error
        ? data.error
        : `Request failed with status ${response.status}`,
    );
    error.status = response.status;
    error.data = data;

    // Not authenticated — bail to login.
    if (response.status === 401) clearSession();

    throw error;
  }

  return data;
}

export async function login(email, password) {
  const response = await apiRequest("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  const { accessToken, refreshToken, user } = response.data || {};
  if (!accessToken || !user) {
    throw new Error("Invalid authentication response from SDIP server");
  }
  setSession({ accessToken, refreshToken, user });
  return user;
}

export async function logout() {
  const rt = getRefreshToken();
  if (rt) {
    try {
      await apiRequest("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken: rt }),
      });
    } catch {
      /* ignore */
    }
  }
  clearSession();
}

export function isAuthenticated() {
  return Boolean(getAccessToken() || getRefreshToken());
}