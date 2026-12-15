import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { LogOut, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorBanner, SkeletonRows, StatusBadge } from "@/components/shared/States";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/api";
import { formatDateTimeIST, formatINR, formatTimeIST } from "@/lib/format";
import { fetchMemberPortalOverviewApi } from "@/lib/gymApi";
import type { AttendanceRecord, GymMember, GymMembership, PaymentRecord } from "@/types/gym";

export function MemberPortalPage() {
  const { user, logout } = useAuth();

  const [member, setMember] = useState<GymMember | null>(null);
  const [memberships, setMemberships] = useState<GymMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMemberPortalOverviewApi();
      setMember(data.member);
      setMemberships(data.memberships);
      setPayments(data.payments);
      setAttendance(data.attendance);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load your overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  return (
    <main className="wg-container min-h-dvh space-y-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Warrior Gym Member Portal
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-foreground">
            {member?.fullName ?? user?.name ?? "Member"}
          </h1>
          {member && (
            <p className="font-mono text-xs text-muted-foreground">
              {member.memberId} • {member.phone}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {member && <StatusBadge status={member.membershipStatus} />}
          <Link to="/member/profile">
            <Button variant="secondary" size="sm">
              <User className="h-3.5 w-3.5" /> Account
            </Button>
          </Link>
          <Button variant="ghost" size="sm" onClick={() => void logout()}>
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </Button>
        </div>
      </header>

      {error && <ErrorBanner message={error} onRetry={loadOverview} />}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">My Memberships</CardTitle>
            </CardHeader>
            <CardContent>
              {memberships.length === 0 ? (
                <EmptyState
                  title="No memberships on record"
                  description="Visit the front desk to activate a Warrior Gym plan."
                />
              ) : (
                <div className="divide-y divide-border">
                  {memberships.map((ms) => (
                    <div key={ms.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <p className="font-medium text-foreground">{ms.plan.name}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {ms.startDateKey} → {ms.endDateKey}
                        </p>
                      </div>
                      <div className="text-right">
                        <StatusBadge status={ms.status} />
                        {ms.balanceDue > 0 && (
                          <p className="wg-tabular mt-1 font-mono text-xs text-destructive">
                            Due {formatINR(ms.balanceDue)}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Fee Payments</CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <EmptyState title="No payments logged" description="Verified payments appear here." />
              ) : (
                <div className="divide-y divide-border">
                  {payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <p className="font-mono text-xs text-foreground">
                          {p.receiptNumber ?? p.recordType} • {p.paymentMethod}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {formatDateTimeIST(p.paymentDate)}
                        </p>
                      </div>
                      <span className="wg-tabular font-mono font-semibold text-foreground">
                        {formatINR(p.signedDelta)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Recent Gym Visits</CardTitle>
            </CardHeader>
            <CardContent>
              {attendance.length === 0 ? (
                <EmptyState title="No check-ins recorded" description="Your visit logs appear here." />
              ) : (
                <div className="divide-y divide-border">
                  {attendance.map((rec) => (
                    <div key={rec.id} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="font-mono text-xs text-foreground">
                        {rec.dateKey} • In {formatTimeIST(rec.checkInAt)}
                        {rec.checkOutAt ? ` • Out ${formatTimeIST(rec.checkOutAt)}` : ""}
                      </span>
                      <StatusBadge status={rec.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </main>
  );
}
