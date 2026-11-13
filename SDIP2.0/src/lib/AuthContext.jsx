// @ts-nocheck
import React, {
  createContext,
  useState,
  useContext,
  useEffect,
  useCallback,
  useRef,
} from "react";

import {
  getStoredUser,
  getAccessToken,
  getRefreshToken,
  login as apiLogin,
  logout as apiLogout,
  apiRequest,
} from "@/api/apiClient";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:4000";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null);

  // Blob URL for the current user's avatar. Null when there's no avatar.
  // Owned here so Topbar and Profile stay in sync automatically.
  const [avatarUrl, setAvatarUrl] = useState(null);
  const avatarUrlRef = useRef(null);

  // Revoke the previous blob URL to avoid memory leaks.
  const setAvatarUrlSafe = useCallback((next) => {
    setAvatarUrl((prev) => {
      if (prev && prev !== next) URL.revokeObjectURL(prev);
      avatarUrlRef.current = next;
      return next;
    });
  }, []);

  const fetchAvatarFor = useCallback(
    async (userId, hasAvatar) => {
      if (!userId) {
        setAvatarUrlSafe(null);
        return;
      }
      try {
        let avatarExists = hasAvatar;
        if (typeof avatarExists !== "boolean") {
          const profileResponse = await apiRequest("/api/users/me");
          avatarExists = profileResponse?.data?.hasAvatar === true;
        }
        if (!avatarExists) {
          setAvatarUrlSafe(null);
          return;
        }

        const token = getAccessToken();
        const res = await fetch(
          `${API_BASE_URL}/api/users/${userId}/avatar?t=${Date.now()}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} },
        );
        if (!res.ok) {
          setAvatarUrlSafe(null);
          return;
        }
        const blob = await res.blob();
        setAvatarUrlSafe(URL.createObjectURL(blob));
      } catch {
        setAvatarUrlSafe(null);
      }
    },
    [setAvatarUrlSafe],
  );

  const checkUserAuth = useCallback(async () => {
    setIsLoadingAuth(true);
    setAuthError(null);

    const token = getAccessToken();
    const refresh = getRefreshToken();
    const storedUser = getStoredUser();

    if (!token && !refresh) {
      setUser(null);
      setIsAuthenticated(false);
      setIsLoadingAuth(false);
      setAuthChecked(true);
      setAvatarUrlSafe(null);
      return;
    }

    try {
      const response = await apiRequest("/api/auth/me");
      const currentUser = response?.data;

      if (!currentUser) throw new Error("Invalid user response");

      setUser(currentUser);
      setIsAuthenticated(true);
      fetchAvatarFor(currentUser.id, currentUser.hasAvatar);
    } catch (error) {
      if (refresh && storedUser && error?.status !== 401) {
        setUser(storedUser);
        setIsAuthenticated(true);
        fetchAvatarFor(storedUser.id);
      } else {
        await apiLogout();
        setUser(null);
        setIsAuthenticated(false);
        setAvatarUrlSafe(null);

        if (error?.status === 401 || error?.status === 403) {
          setAuthError({
            type: "auth_required",
            message: "Authentication required",
          });
        } else {
          setAuthError({
            type: "unknown",
            message: error?.message || "Failed to verify authentication",
          });
        }
      }
    } finally {
      setIsLoadingAuth(false);
      setAuthChecked(true);
    }
  }, [fetchAvatarFor, setAvatarUrlSafe]);

  useEffect(() => {
    checkUserAuth();
  }, [checkUserAuth]);

  // Clean up the blob URL when the provider unmounts.
  useEffect(() => {
    return () => {
      if (avatarUrlRef.current) URL.revokeObjectURL(avatarUrlRef.current);
    };
  }, []);

  const login = useCallback(
    async (email, password) => {
      const loggedInUser = await apiLogin(email, password);
      setUser(loggedInUser);
      setIsAuthenticated(true);
      setAuthError(null);
      setAuthChecked(true);
      fetchAvatarFor(loggedInUser.id);
      return loggedInUser;
    },
    [fetchAvatarFor],
  );

  const logout = useCallback(
    async (shouldRedirect = true) => {
      await apiLogout();
      setUser(null);
      setIsAuthenticated(false);
      setAvatarUrlSafe(null);

      if (shouldRedirect && typeof window !== "undefined") {
        window.location.href = "/login";
      }
    },
    [setAvatarUrlSafe],
  );

  const navigateToLogin = useCallback(() => {
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
  }, []);

  // Called by Profile after avatar upload/removal. Refetches the blob
  // so both the Topbar and the Profile page update in the same tick.
  const refreshAvatar = useCallback(async () => {
    if (!user?.id) return;
    await fetchAvatarFor(user.id);
  }, [user?.id, fetchAvatarFor]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isLoadingAuth,
        isLoadingPublicSettings,
        authError,
        appPublicSettings,
        authChecked,
        avatarUrl,
        login,
        logout,
        navigateToLogin,
        checkUserAuth,
        checkAppState: checkUserAuth,
        refreshAvatar,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};