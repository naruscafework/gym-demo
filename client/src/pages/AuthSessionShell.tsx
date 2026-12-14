import { useState } from "react";
import { Link } from "react-router";
import { LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { clientEnv } from "@/config/env";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/theme/ThemeProvider";

export function AuthSessionShell() {
  const { user, profile, logout, logoutAll } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const [busyAction, setBusyAction] = useState<"logout" | "logoutAll" | null>(null);

  if (!user) return null;

  async function handleLogout() {
    setBusyAction("logout");
    try {
      await logout();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLogoutAll() {
    setBusyAction("logoutAll");
    try {
      await logoutAll();
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <main className="wg-container flex min-h-dvh flex-col justify-center py-12">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-primary" aria-hidden="true" />
            <span className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
              {clientEnv.appName} · Stage 2 Auth Foundation
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
          </Button>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-primary">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <span className="font-mono text-xs uppercase tracking-[0.14em]">
                Authenticated Session Verified
              </span>
            </div>
            <CardTitle className="mt-1 text-2xl">{user.name}</CardTitle>
            <p className="text-sm text-muted-foreground">
              Server-verified account identity. Application dashboards are scheduled for Stage 3+.
            </p>
          </CardHeader>

          <CardContent className="space-y-6">
            <dl className="grid gap-3 rounded-md border border-border bg-secondary p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-mono text-xs uppercase text-muted-foreground">Role</dt>
                <dd className="mt-1 font-medium text-foreground">{user.role}</dd>
              </div>
              <div>
                <dt className="font-mono text-xs uppercase text-muted-foreground">Phone</dt>
                <dd className="mt-1 wg-tabular font-medium text-foreground">{user.phone}</dd>
              </div>
              {user.email && (
                <div>
                  <dt className="font-mono text-xs uppercase text-muted-foreground">Email</dt>
                  <dd className="mt-1 font-medium text-foreground">{user.email}</dd>
                </div>
              )}
              {profile && "memberId" in profile && (
                <div>
                  <dt className="font-mono text-xs uppercase text-muted-foreground">Member ID</dt>
                  <dd className="mt-1 font-mono text-foreground">{profile.memberId}</dd>
                </div>
              )}
            </dl>

            <div className="space-y-2">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-muted-foreground">
                Role-Protected Route Checks
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  to="/owner"
                  className="inline-flex min-h-10 items-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-secondary"
                >
                  /owner
                </Link>
                <Link
                  to="/staff"
                  className="inline-flex min-h-10 items-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-secondary"
                >
                  /staff
                </Link>
                <Link
                  to="/member"
                  className="inline-flex min-h-10 items-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-secondary"
                >
                  /member
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button
                variant="primary"
                onClick={handleLogout}
                disabled={busyAction !== null}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{busyAction === "logout" ? "Signing out..." : "Sign Out"}</span>
              </Button>
              <Button
                variant="secondary"
                onClick={handleLogoutAll}
                disabled={busyAction !== null}
              >
                <span>
                  {busyAction === "logoutAll" ? "Revoking..." : "Sign Out All Devices"}
                </span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
