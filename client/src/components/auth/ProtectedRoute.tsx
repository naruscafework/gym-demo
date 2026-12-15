import { Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "@/context/AuthContext";
import type { StaffPermission, UserRole } from "@/types/auth";

interface ProtectedRouteProps {
  allowedRoles?: readonly UserRole[];
  requiredPermission?: StaffPermission;
  anyPermissions?: readonly StaffPermission[];
}

export function ProtectedRoute({
  allowedRoles,
  requiredPermission,
  anyPermissions,
}: ProtectedRouteProps) {
  const { status, isAuthenticated, user, hasPermission, hasAnyPermission } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <main className="wg-container flex min-h-dvh items-center justify-center py-12">
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-border bg-card px-6 py-4 text-sm text-muted-foreground"
        >
          Verifying session...
        </div>
      </main>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    if (user.role === "MEMBER") {
      return <Navigate to="/member" replace />;
    }
    return <Navigate to="/unauthorized" state={{ requiredRoles: allowedRoles }} replace />;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return <Navigate to="/unauthorized" replace />;
  }

  if (anyPermissions && !hasAnyPermission(...anyPermissions)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <Outlet />;
}
