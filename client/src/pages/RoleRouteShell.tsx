import { Link } from "react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/types/auth";

interface RoleRouteShellProps {
  area: string;
  allowedRoles: readonly UserRole[];
}

export function RoleRouteShell({ area, allowedRoles }: RoleRouteShellProps) {
  const { user } = useAuth();

  return (
    <main className="wg-container flex min-h-dvh items-center justify-center py-12">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">
            Role Gate · {allowedRoles.join(" / ")}
          </p>
          <CardTitle className="mt-1 text-2xl">{area} Route Foundation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>
            Verified access granted for <strong className="text-foreground">{user?.name}</strong>{" "}
            ({user?.role}). Feature screens for this workspace will be implemented in later stages.
          </p>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded-md border border-border bg-secondary px-4 text-sm font-medium text-foreground hover:opacity-90"
          >
            Back to Session Shell
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
