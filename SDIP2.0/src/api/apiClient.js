// @ts-nocheck
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:4000";

const TOKEN_KEY = "sdip_access_token";
const USER_KEY = "sdip_user";

export function getAccessToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser() {
  const value = localStorage.getItem(USER_KEY);

  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    localStorage.removeItem(USER_KEY);
    return null;
  }
}

export function setSession(accessToken, user) {
  localStorage.setItem(TOKEN_KEY, accessToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function apiRequest(path, options = {}) {
  const token = getAccessToken();

  const headers = new Headers(options.headers || {});

  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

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

    throw error;
  }

  return data;
}

export async function devLogin(email) {
  const response = await apiRequest("/api/auth/dev-login", {
    method: "POST",
    body: JSON.stringify({ email }),
  });

  if (!response?.data?.accessToken || !response?.data?.user) {
    throw new Error("Invalid authentication response from SDIP server");
  }

  setSession(response.data.accessToken, response.data.user);

  return response.data.user;
}

export function logout() {
  clearSession();
}

export function isAuthenticated() {
  return Boolean(getAccessToken());
}

export async function getReport(reportType, datasetId, fileId) {
  const params = new URLSearchParams({
    datasetId,
    fileId,
  });

  return apiRequest(
    `/api/reports/${encodeURIComponent(reportType)}?${params.toString()}`,
  );
}