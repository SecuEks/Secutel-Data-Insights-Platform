import { Toaster } from "@/components/ui/toaster";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClientInstance } from "@/lib/query-client";
import {
  BrowserRouter as Router,
  Route,
  Routes,
  Navigate,
} from "react-router-dom";
import PageNotFound from "./lib/PageNotFound";
import { AuthProvider, useAuth } from "@/lib/AuthContext";
import UserNotRegisteredError from "@/components/UserNotRegisteredError";
import ScrollToTop from "./components/ScrollToTop";
import ProtectedRoute from "@/components/ProtectedRoute";
import { ThemeProvider } from "@/lib/themeContext";
import SdipLayout from "@/components/sdip/SdipLayout";

// Auth pages
import Login from "@/pages/Login";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import AuthCallback from "@/pages/AuthCallback";
import OAuthConsent from "@/pages/OAuthConsent";

// SDIP pages
import Dashboard from "@/pages/Dashboard";
import UploadData from "@/pages/UploadData";
import DataLibrary from "@/pages/DataLibrary";
import DataSources from "@/pages/DataSources";
import Analytics from "@/pages/Analytics";
import Reports from "@/pages/Reports";
import Profile from "@/pages/Profile";
import UserManagement from "@/pages/UserManagement";
import AddUser from "@/pages/AddUser";
import UserDetail from "@/pages/UserDetail";
import DeletedUsers from "@/pages/DeletedUsers";
import AuditLogs from "@/pages/AuditLogs";
import SettingsPage from "@/pages/Settings";
import AccessManagement from "@/pages/AccessManagement";

import { PERMISSIONS } from "@/lib/permissions";

const AuthenticatedApp = () => {
  const {
    isLoadingAuth,
    isLoadingPublicSettings,
    authError,
    navigateToLogin,
  } = useAuth();

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError) {
    if (authError.type === "user_not_registered") {
      return <UserNotRegisteredError />;
    } else if (authError.type === "auth_required") {
      navigateToLogin();
      return null;
    }
  }

  return (
    <Routes>
      {/* ---------- Public auth routes ---------- */}
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/oauth/consent" element={<OAuthConsent />} />

      {/* ---------- Authenticated app shell ---------- */}
      <Route
        element={
          <ProtectedRoute
            unauthenticatedElement={<Navigate to="/login" replace />}
          />
        }
      >
        <Route element={<SdipLayout />}>
          {/* --- Open to any signed-in user --- */}
          <Route path="/" element={<Dashboard />} />
          <Route path="/data-library" element={<DataLibrary />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/profile" element={<Profile />} />

          {/* --- Upload — requires UPLOAD_DATA --- */}
          <Route
            element={<ProtectedRoute permission={PERMISSIONS.UPLOAD_DATA} />}
          >
            <Route path="/upload" element={<UploadData />} />
          </Route>

          {/* --- System config — requires MANAGE_SETTINGS --- */}
          <Route
            element={
              <ProtectedRoute permission={PERMISSIONS.MANAGE_SETTINGS} />
            }
          >
            <Route path="/data-sources" element={<DataSources />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          {/* --- User management — requires MANAGE_USERS --- */}
          <Route
            element={<ProtectedRoute permission={PERMISSIONS.MANAGE_USERS} />}
          >
            <Route path="/users" element={<UserManagement />} />
            <Route path="/users/add" element={<AddUser />} />
            <Route path="/users/:id" element={<UserDetail />} />
            <Route path="/deleted-users" element={<DeletedUsers />} />
            <Route path="/access" element={<AccessManagement />} />
          </Route>

          {/* --- Audit — requires VIEW_AUDIT --- */}
          <Route
            element={<ProtectedRoute permission={PERMISSIONS.VIEW_AUDIT} />}
          >
            <Route path="/audit" element={<AuditLogs />} />
          </Route>
        </Route>
      </Route>

      {/* ---------- Fallback ---------- */}
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};

function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router
            future={{
              v7_startTransition: true,
              v7_relativeSplatPath: true,
            }}
          >
            <ScrollToTop />
            <AuthenticatedApp />
          </Router>
          <Toaster />
        </QueryClientProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}

export default App;