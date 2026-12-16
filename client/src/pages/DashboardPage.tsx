import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  Activity,
  ArrowRight,
  Bell,
  CalendarClock,
  CreditCard,
  IndianRupee,
  Receipt,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ErrorBanner, EmptyState, SkeletonRows, StatusBadge } from "@/components/shared/States";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/api";
import { formatDateTimeIST, formatINR, formatTimeIST } from "@/lib/format";
import { createMotionContext, gsap, useGSAP } from "@/lib/gsap";
import { fetchDashboardAnalytics, fetchDashboardSummary } from "@/lib/gymApi";
import type { DashboardAnalytics, DashboardSummary } from "@/types/gym";

export function DashboardPage() {
  const { user, hasPermission, hasAnyPermission } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, analyticsRes] = await Promise.all([
        fetchDashboardSummary(),
        fetchDashboardAnalytics(),
      ]);
      setSummary(summaryRes);
      setAnalytics(analyticsRes);
    } catch (err: unknown) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load dashboard overview.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useGSAP(
    () => {
      if (loading || !summary) return;
      const mm = createMotionContext();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-kpi-card]", {
          y: 12,
          autoAlpha: 0,
          duration: 0.35,
          stagger: 0.04,
          ease: "power2.out",
          clearProps: "transform",
        });
      });
      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [loading, Boolean(summary)] },
  );

  const kpiCards = summary
    ? [
        summary.cards.totalMembers !== null && {
          label: "Total Members",
          value: String(summary.cards.totalMembers),
          icon: Users,
          to: "/members",
        },
        summary.cards.activeMembers !== null && {
          label: "Active Members",
          value: String(summary.cards.activeMembers),
          icon: UserCheck,
          to: "/members",
        },
        summary.cards.expiredMemberships !== null && {
          label: "Expired Memberships",
          value: String(summary.cards.expiredMemberships),
          icon: CalendarClock,
          to: "/plans",
        },
        summary.cards.newMembersThisMonth !== null && {
          label: "New This Month",
          value: String(summary.cards.newMembersThisMonth),
          icon: UserPlus,
          to: "/members",
        },
        summary.cards.todayAttendance !== null && {
          label: "Today Attendance",
          value: String(summary.cards.todayAttendance),
          icon: Activity,
          to: "/attendance",
        },
        summary.cards.currentlyPresentMembers !== null && {
          label: "Currently Present",
          value: String(summary.cards.currentlyPresentMembers),
          icon: UserCheck,
          to: "/attendance",
        },
        summary.cards.todayCollection !== null && {
          label: "Today Collection",
          value: formatINR(summary.cards.todayCollection),
          icon: IndianRupee,
          to: "/payments",
        },
        summary.cards.monthlyCollection !== null && {
          label: "Monthly Collection",
          value: formatINR(summary.cards.monthlyCollection),
          icon: CreditCard,
          to: "/payments",
        },
        summary.cards.outstandingFees !== null && {
          label: "Outstanding Fees",
          value: formatINR(summary.cards.outstandingFees),
          icon: Receipt,
          to: "/payments",
        },
        summary.cards.monthlyExpenses !== null && {
          label: "Monthly Expenses",
          value: formatINR(summary.cards.monthlyExpenses),
          icon: Receipt,
          to: "/expenses",
        },
      ].filter(
        (
          item,
        ): item is {
          label: string;
          value: string;
          icon: typeof Users;
          to: string;
        } => Boolean(item),
      )
    : [];

  const maxRevenue = analytics
    ? Math.max(1, ...analytics.months.map((m) => m.revenue ?? 0))
    : 1;
  const maxExpense = analytics
    ? Math.max(1, ...analytics.months.map((m) => m.expenses ?? 0))
    : 1;
  const showRevenueChart = analytics?.months.some((m) => m.revenue !== null) ?? false;
  const showExpenseChart = analytics?.months.some((m) => m.expenses !== null) ?? false;

  return (
    <div ref={rootRef} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Warrior Gym Operations {summary ? `• ${summary.dateKey} IST` : ""}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Welcome back, {user?.name ?? "Team"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasPermission("MARK_ATTENDANCE") && (
            <Link to="/attendance">
              <Button variant="primary" size="sm">
                Quick Check-In
              </Button>
            </Link>
          )}
          {hasPermission("ADD_MEMBERS") && (
            <Link to="/members">
              <Button variant="secondary" size="sm">
                Members
              </Button>
            </Link>
          )}
          {hasPermission("RECORD_PAYMENTS") && (
            <Link to="/payments">
              <Button variant="secondary" size="sm">
                Payments
              </Button>
            </Link>
          )}
          {user?.role === "OWNER" && (
            <Link to="/settings?tab=kiosk">
              <Button variant="secondary" size="sm">
                Kiosk Tablets
              </Button>
            </Link>
          )}
          {summary &&
            summary.cards.unreadNotifications !== null &&
            summary.cards.unreadNotifications > 0 && (
              <Link to="/notifications">
                <Button variant="secondary" size="sm">
                  <Bell className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{summary.cards.unreadNotifications} Alerts</span>
                </Button>
              </Link>
            )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadDashboard} />}

      {loading && <SkeletonRows rows={6} />}

      {!loading && summary && (
        <>
          {kpiCards.length > 0 ? (
            <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {kpiCards.map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.label}
                    to={card.to}
                    data-kpi-card
                    className="group rounded-lg border border-border bg-card p-4 transition-colors hover:border-foreground/30"
                  >
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="font-mono uppercase tracking-[0.08em]">{card.label}</span>
                      <Icon
                        className="h-4 w-4 text-muted-foreground group-hover:text-foreground"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="wg-tabular mt-3 text-2xl font-semibold text-foreground">
                      {card.value}
                    </p>
                  </Link>
                );
              })}
            </section>
          ) : (
            <EmptyState
              title="Limited dashboard permissions"
              description="Your staff profile currently has no metric widgets assigned. Use the sidebar links available to your role."
            />
          )}

          {(showRevenueChart || showExpenseChart) && analytics && (
            <section className="grid gap-4 lg:grid-cols-2">
              {showRevenueChart && (
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base">Monthly Revenue (6 Months)</CardTitle>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Net verified fee collections in INR
                      </p>
                    </div>
                    <Link
                      to="/reports"
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Reports <ArrowRight className="h-3 w-3" />
                    </Link>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2.5">
                      {analytics.months.map((item) => {
                        const value = item.revenue ?? 0;
                        const pct = Math.max(0, Math.min(100, Math.round((value / maxRevenue) * 100)));
                        return (
                          <div key={`rev-${item.month}`} className="grid grid-cols-[72px_1fr_92px] items-center gap-3 text-xs">
                            <span className="font-mono text-muted-foreground">{item.month}</span>
                            <div className="h-3 w-full overflow-hidden rounded-sm bg-secondary">
                              <div
                                className="h-full bg-primary transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="wg-tabular text-right font-medium text-foreground">
                              {formatINR(value)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              )}

              {showExpenseChart && (
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base">Monthly Expenses (6 Months)</CardTitle>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Recorded gym operating expenses
                      </p>
                    </div>
                    <Link
                      to="/expenses"
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Expenses <ArrowRight className="h-3 w-3" />
                    </Link>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2.5">
                      {analytics.months.map((item) => {
                        const value = item.expenses ?? 0;
                        const pct = Math.max(0, Math.min(100, Math.round((value / maxExpense) * 100)));
                        return (
                          <div key={`exp-${item.month}`} className="grid grid-cols-[72px_1fr_92px] items-center gap-3 text-xs">
                            <span className="font-mono text-muted-foreground">{item.month}</span>
                            <div className="h-3 w-full overflow-hidden rounded-sm bg-secondary">
                              <div
                                className="h-full bg-amber-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="wg-tabular text-right font-medium text-foreground">
                              {formatINR(value)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              )}
            </section>
          )}

          <section className="grid gap-4 lg:grid-cols-2">
            {hasPermission("MARK_ATTENDANCE") && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">Today&apos;s Attendance Activity</CardTitle>
                  <Link
                    to="/attendance"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Open Attendance <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {summary.sections.todayAttendanceActivity.length === 0 ? (
                    <EmptyState
                      title="No check-ins recorded today"
                      description="Use Quick Check-In to record member visits."
                    />
                  ) : (
                    <div className="divide-y divide-border">
                      {summary.sections.todayAttendanceActivity.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        >
                          <div>
                            <p className="font-medium text-foreground">{item.member.fullName}</p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {item.member.memberId} • In {formatTimeIST(item.checkInAt)}
                              {item.checkOutAt ? ` • Out ${formatTimeIST(item.checkOutAt)}` : ""}
                            </p>
                          </div>
                          <StatusBadge status={item.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {hasPermission("VIEW_PAYMENTS") && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">Recent Payments</CardTitle>
                  <Link
                    to="/payments"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    View Ledger <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {summary.sections.recentPayments.length === 0 ? (
                    <EmptyState
                      title="No payments recorded yet"
                      description="Verified Cash, UPI, and Bank Transfer receipts will appear here."
                    />
                  ) : (
                    <div className="divide-y divide-border">
                      {summary.sections.recentPayments.map((payment) => (
                        <div
                          key={payment.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        >
                          <div>
                            <p className="font-medium text-foreground">
                              {payment.member.fullName}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {payment.receiptNumber ?? payment.recordType} • {payment.paymentMethod} •{" "}
                              {formatDateTimeIST(payment.paymentDate)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="wg-tabular font-semibold text-foreground">
                              {formatINR(payment.signedDelta)}
                            </p>
                            <StatusBadge status={payment.recordType} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {hasAnyPermission("VIEW_MEMBERS", "MANAGE_MEMBERSHIPS") && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">Upcoming Membership Expiries</CardTitle>
                  <Link
                    to="/plans"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Memberships <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {summary.sections.upcomingExpiries.length === 0 ? (
                    <EmptyState
                      title="No upcoming expiries"
                      description="Memberships nearing expiry within the configured reminder window appear here."
                    />
                  ) : (
                    <div className="divide-y divide-border">
                      {summary.sections.upcomingExpiries.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        >
                          <div>
                            <p className="font-medium text-foreground">{item.member.fullName}</p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {item.plan.name} • {item.member.phone}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-xs font-medium text-amber-500">
                              Ends {item.endDateKey}
                            </p>
                            {item.balanceDue > 0 && (
                              <p className="wg-tabular text-xs text-destructive">
                                Due {formatINR(item.balanceDue)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {hasPermission("VIEW_MEMBERS") && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">Recently Registered Members</CardTitle>
                  <Link
                    to="/members"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Directory <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {summary.sections.recentlyRegisteredMembers.length === 0 ? (
                    <EmptyState
                      title="No members registered yet"
                      description="Add your first Warrior Gym member from the Members page."
                    />
                  ) : (
                    <div className="divide-y divide-border">
                      {summary.sections.recentlyRegisteredMembers.map((member) => (
                        <Link
                          key={member.id}
                          to={`/members/${member.id}`}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm transition-colors hover:bg-secondary/40"
                        >
                          <div>
                            <p className="font-medium text-foreground">{member.fullName}</p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {member.memberId} • {member.phone}
                            </p>
                          </div>
                          <StatusBadge status={member.membershipStatus} />
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}
