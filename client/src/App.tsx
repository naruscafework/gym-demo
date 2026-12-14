import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AuthProvider } from "@/context/AuthContext";
import { AuthSessionShell } from "@/pages/AuthSessionShell";
import { LoginPage } from "@/pages/LoginPage";
import { RoleRouteShell } from "@/pages/RoleRouteShell";
import { UnauthorizedPage } from "@/pages/UnauthorizedPage";
import { ThemeProvider } from "@/theme/ThemeProvider";

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />

            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<AuthSessionShell />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={["OWNER"]} />}>
              <Route
                path="/owner"
                element={<RoleRouteShell area="Owner" allowedRoles={["OWNER"]} />}
              />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={["OWNER", "STAFF"]} />}>
              <Route
                path="/staff"
                element={<RoleRouteShell area="Staff" allowedRoles={["OWNER", "STAFF"]} />}
              />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={["MEMBER"]} />}>
              <Route
                path="/member"
                element={<RoleRouteShell area="Member" allowedRoles={["MEMBER"]} />}
              />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
