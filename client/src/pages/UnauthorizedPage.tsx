import { Link, useLocation } from "react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";

export function UnauthorizedPage() {
  const { user } = useAuth();
  const location = useLocation();
  const requiredRoles =
    (location.state as { requiredRoles?: string[] } | null)?.requiredRoles ?? [];

  return (
    <main className="wg-container flex min-h-dvh items-center justify-center py-12">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">
            403 · Access Restricted
          </p>
          <CardTitle className="mt-1 text-2xl">Permission required</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>
            Your current role (<strong className="text-foreground">{user?.role ?? "Guest"}</strong>)
            does not have permission to open that route
            {requiredRoles.length > 0 ? ` (requires ${requiredRoles.join(" or ")})` : ""}.
          </p>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Return to Account Home
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
