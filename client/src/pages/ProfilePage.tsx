import { useState, type FormEvent } from "react";
import { Shield, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/shared/States";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/api";
import { formatDateTimeIST } from "@/lib/format";
import { PERMISSION_LABELS } from "@/types/auth";

export function ProfilePage() {
  const { user, changePassword, logout, logoutAll } = useAuth();
  const { pushToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      pushToast("New password confirmation does not match.", "error");
      return;
    }
    setSaving(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      pushToast("Password updated and all previous sessions rotated.", "success");
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : "Password change failed.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
          Account & Session Security
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          {user?.role === "OWNER" ? "Owner Profile" : "My Account"}
        </h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="font-mono text-xs uppercase text-muted-foreground">Name</p>
                <p className="mt-1 font-medium text-foreground">{user?.name}</p>
              </div>
              <div>
                <p className="font-mono text-xs uppercase text-muted-foreground">Role</p>
                <div className="mt-1">
                  <StatusBadge status={user?.role ?? "STAFF"} />
                </div>
              </div>
              <div>
                <p className="font-mono text-xs uppercase text-muted-foreground">Phone</p>
                <p className="mt-1 font-mono text-foreground">{user?.phone}</p>
              </div>
              <div>
                <p className="font-mono text-xs uppercase text-muted-foreground">Email</p>
                <p className="mt-1 text-foreground">{user?.email || "Not set"}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="font-mono text-xs uppercase text-muted-foreground">Last Login (IST)</p>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  {formatDateTimeIST(user?.lastLoginAt)}
                </p>
              </div>
            </div>

            {user?.role === "OWNER" ? (
              <div className="flex items-start gap-2.5 rounded-md border border-border bg-secondary/50 p-3 text-xs text-muted-foreground">
                <Shield className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  Full Owner authority enabled across members, memberships, payments, staff,
                  expenses, reports, and gym settings.
                </span>
              </div>
            ) : (
              user?.permissions && (
                <div>
                  <p className="mb-2 font-mono text-xs uppercase text-muted-foreground">
                    Assigned Permissions
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {user.permissions.map((perm) => (
                      <span
                        key={perm}
                        className="rounded border border-border bg-secondary px-2 py-0.5 text-xs text-foreground"
                      >
                        {PERMISSION_LABELS[perm]}
                      </span>
                    ))}
                  </div>
                </div>
              )
            )}

            <div className="flex flex-wrap gap-3 border-t border-border pt-4">
              <Button variant="secondary" onClick={() => void logout()}>
                Sign Out Current Device
              </Button>
              <Button variant="ghost" onClick={() => setConfirmLogoutAll(true)}>
                <ShieldAlert className="h-4 w-4" /> Sign Out All Devices
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Change Password</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="cp-curr">Current Password *</Label>
                <Input
                  id="cp-curr"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cp-new">New Password *</Label>
                <Input
                  id="cp-new"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cp-conf">Confirm New Password *</Label>
                <Input
                  id="cp-conf"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? "Updating..." : "Update Password"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmLogoutAll}
        onClose={() => setConfirmLogoutAll(false)}
        onConfirm={async () => {
          setConfirmLogoutAll(false);
          await logoutAll();
        }}
        title="Revoke All Active Sessions"
        message="This will sign out every browser and device currently signed in to your Warrior Gym account."
        confirmLabel="Sign Out Everywhere"
      />
    </div>
  );
}
