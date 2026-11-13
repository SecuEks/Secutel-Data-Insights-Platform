import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission } from "@/lib/permissions";

export default function ProtectedRoute({ 
  unauthenticatedElement = <Navigate to="/login" replace />,
  permission = null 
}) {
  const { user, isAuthenticated, isLoadingAuth } = useAuth();

  if (isLoadingAuth) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return unauthenticatedElement;
  }

  if (permission && !hasPermission(user, permission)) {
    // You can route to a 403 page, or just bounce them to the dashboard
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}