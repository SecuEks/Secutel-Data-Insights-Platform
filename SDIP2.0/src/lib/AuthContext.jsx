import React, {
  createContext,
  useState,
  useContext,
  useEffect,
} from "react";

import {
  getStoredUser,
  getAccessToken,
  logout as clearLocalSession,
  apiRequest,
} from "@/api/apiClient";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);

  // Keep this available because parts of the existing UI may expect it.
  const [appPublicSettings, setAppPublicSettings] = useState(null);

  useEffect(() => {
    checkUserAuth();
  }, []);

  const checkUserAuth = async () => {
    setIsLoadingAuth(true);
    setAuthError(null);

    const token = getAccessToken();
    const storedUser = getStoredUser();

    if (!token || !storedUser) {
      setUser(null);
      setIsAuthenticated(false);
      setIsLoadingAuth(false);
      setAuthChecked(true);
      return;
    }

    try {
      // Validate the JWT against the backend instead of trusting
      // localStorage alone.
      const response = await apiRequest("/api/auth/me");

      const currentUser = response?.data;

      if (!currentUser) {
        throw new Error("Invalid user response");
      }

      setUser(currentUser);
      setIsAuthenticated(true);
    } catch (error) {
      console.error("User auth check failed:", error);

      clearLocalSession();

      setUser(null);
      setIsAuthenticated(false);

      if (error.status === 401 || error.status === 403) {
        setAuthError({
          type: "auth_required",
          message: "Authentication required",
        });
      } else {
        setAuthError({
          type: "unknown",
          message: error.message || "Failed to verify authentication",
        });
      }
    } finally {
      setIsLoadingAuth(false);
      setAuthChecked(true);
    }
  };

  const checkAppState = async () => {
    await checkUserAuth();
  };

  const logout = (shouldRedirect = true) => {
    clearLocalSession();

    setUser(null);
    setIsAuthenticated(false);

    if (shouldRedirect && typeof window !== "undefined") {
      window.location.href = "/login";
    }
  };

  const navigateToLogin = () => {
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
  };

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
        logout,
        navigateToLogin,
        checkUserAuth,
        checkAppState,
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