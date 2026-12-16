import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router";
import { ArrowLeft } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppShell } from "@/components/layout/AppShell";
import { SkeletonRows } from "@/components/shared/States";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/context/AuthContext";
import { LoginPage } from "@/pages/LoginPage";
import { UnauthorizedPage } from "@/pages/UnauthorizedPage";
import { ThemeProvider } from "@/theme/ThemeProvider";

const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const MembersPage = lazy(() =>
  import("@/pages/MembersPage").then((m) => ({ default: m.MembersPage })),
);
const MemberDetailPage = lazy(() =>
  import("@/pages/MemberDetailPage").then((m) => ({ default: m.MemberDetailPage })),
);
const AttendancePage = lazy(() =>
  import("@/pages/AttendancePage").then((m) => ({ default: m.AttendancePage })),
);
const PlansPage = lazy(() =>
  import("@/pages/PlansPage").then((m) => ({ default: m.PlansPage })),
);
const PaymentsPage = lazy(() =>
  import("@/pages/PaymentsPage").then((m) => ({ default: m.PaymentsPage })),
);
const StaffPage = lazy(() =>
  import("@/pages/StaffPage").then((m) => ({ default: m.StaffPage })),
);
const ExpensesPage = lazy(() =>
  import("@/pages/ExpensesPage").then((m) => ({ default: m.ExpensesPage })),
);
const ReportsPage = lazy(() =>
  import("@/pages/ReportsPage").then((m) => ({ default: m.ReportsPage })),
);
const NotificationsPage = lazy(() =>
  import("@/pages/NotificationsPage").then((m) => ({ default: m.NotificationsPage })),
);
const SettingsPage = lazy(() =>
  import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const ProfilePage = lazy(() =>
  import("@/pages/ProfilePage").then((m) => ({ default: m.ProfilePage })),
);
const MemberPortalPage = lazy(() =>
  import("@/pages/MemberPortalPage").then((m) => ({ default: m.MemberPortalPage })),
);
const KioskPage = lazy(() =>
  import("@/pages/KioskPage").then((m) => ({ default: m.KioskPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="wg-container py-8">
      <SkeletonRows rows={6} />
    </div>
  );
}

function MemberProfileWrapper() {
  return (
    <main className="wg-container min-h-dvh space-y-6 py-8">
      <div>
        <Link
          to="/member"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Member Portal
        </Link>
      </div>
      <ProfilePage />
    </main>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/unauthorized" element={<UnauthorizedPage />} />
                <Route path="/kiosk" element={<KioskPage />} />
                <Route path="/kiosk/*" element={<Navigate to="/kiosk" replace />} />

                {/* Explicit alias blocks so direct /owner or /admin visits enforce strict OWNER RBAC */}
                <Route element={<ProtectedRoute allowedRoles={["OWNER"]} />}>
                  <Route path="/owner" element={<Navigate to="/" replace />} />
                  <Route path="/admin" element={<Navigate to="/" replace />} />
                </Route>

                {/* Dedicated self-portal for MEMBER role logins */}
                <Route element={<ProtectedRoute allowedRoles={["MEMBER"]} />}>
                  <Route path="/member" element={<MemberPortalPage />} />
                  <Route path="/member/profile" element={<MemberProfileWrapper />} />
                </Route>

                {/* Main management dashboard for OWNER & STAFF */}
                <Route element={<ProtectedRoute allowedRoles={["OWNER", "STAFF"]} />}>
                  <Route element={<AppShell />}>
                    <Route index element={<DashboardPage />} />

                    <Route element={<ProtectedRoute requiredPermission="VIEW_MEMBERS" />}>
                      <Route path="/members" element={<MembersPage />} />
                      <Route path="/members/:id" element={<MemberDetailPage />} />
                    </Route>

                    <Route
                      element={
                        <ProtectedRoute anyPermissions={["MARK_ATTENDANCE", "VIEW_MEMBERS"]} />
                      }
                    >
                      <Route path="/attendance" element={<AttendancePage />} />
                    </Route>

                    <Route
                      element={
                        <ProtectedRoute
                          anyPermissions={["MANAGE_MEMBERSHIPS", "VIEW_MEMBERS"]}
                        />
                      }
                    >
                      <Route path="/plans" element={<PlansPage />} />
                    </Route>

                    <Route element={<ProtectedRoute requiredPermission="VIEW_PAYMENTS" />}>
                      <Route path="/payments" element={<PaymentsPage />} />
                    </Route>

                    <Route element={<ProtectedRoute allowedRoles={["OWNER"]} />}>
                      <Route path="/staff" element={<StaffPage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                    </Route>

                    <Route
                      element={
                        <ProtectedRoute anyPermissions={["VIEW_EXPENSES", "RECORD_EXPENSES"]} />
                      }
                    >
                      <Route path="/expenses" element={<ExpensesPage />} />
                    </Route>

                    <Route element={<ProtectedRoute requiredPermission="VIEW_REPORTS" />}>
                      <Route path="/reports" element={<ReportsPage />} />
                    </Route>

                    <Route
                      element={
                        <ProtectedRoute
                          anyPermissions={[
                            "VIEW_NOTIFICATIONS",
                            "VIEW_MEMBERS",
                            "VIEW_PAYMENTS",
                          ]}
                        />
                      }
                    >
                      <Route path="/notifications" element={<NotificationsPage />} />
                    </Route>

                    <Route path="/profile" element={<ProfilePage />} />
                  </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
