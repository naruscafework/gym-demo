import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { ErrorBanner, SkeletonRows } from "@/components/shared/States";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/api";
import { formatINR, todayDateKeyIST } from "@/lib/format";
import { downloadReportCsv, fetchReportsOverview } from "@/lib/gymApi";
import type { ReportsOverview } from "@/types/gym";

export function ReportsPage() {
  const { getAccessToken } = useAuth();
  const { pushToast } = useToast();

  const todayIST = todayDateKeyIST();
  const [from, setFrom] = useState(`${todayIST.slice(0, 7)}-01`);
  const [to, setTo] = useState(todayIST);
  const [data, setData] = useState<ReportsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchReportsOverview(from, to);
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function handleExport(type: "members" | "attendance" | "payments" | "expenses") {
    setExporting(type);
    try {
      await downloadReportCsv(type, from, to, getAccessToken);
      pushToast(`Downloaded ${type} CSV report.`, "success");
    } catch (err: unknown) {
      pushToast(err instanceof Error ? err.message : "CSV export failed.", "error");
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Financial & Operational Breakdown
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Reports & Analytics
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["members", "attendance", "payments", "expenses"] as const).map((type) => (
            <Button
              key={type}
              variant="secondary"
              size="sm"
              disabled={exporting !== null}
              onClick={() => handleExport(type)}
            >
              <Download className="h-3.5 w-3.5" />
              <span className="capitalize">
                {exporting === type ? "Exporting..." : `${type} CSV`}
              </span>
            </Button>
          ))}
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="rep-from" className="text-xs">From Date (IST)</Label>
            <Input
              id="rep-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rep-to" className="text-xs">To Date (IST)</Label>
            <Input
              id="rep-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="flex items-end gap-2 lg:col-span-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFrom(`${todayIST.slice(0, 7)}-01`);
                setTo(todayIST);
              }}
            >
              Current Month
            </Button>
            <Button variant="primary" size="sm" onClick={loadReports}>
              Refresh Range
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadReports} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : (
        data && (
          <>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent className="pt-6">
                  <p className="font-mono text-xs uppercase text-muted-foreground">
                    Net Fee Collection
                  </p>
                  <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
                    {formatINR(data.payments.netCollection)}
                  </p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    Gross {formatINR(data.payments.grossPayments)} • Refunds{" "}
                    {formatINR(data.payments.totalRefunds)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <p className="font-mono text-xs uppercase text-muted-foreground">
                    Total Expenses
                  </p>
                  <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
                    {formatINR(data.expenses.totalExpenses)}
                  </p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    Net Surplus: {formatINR(data.expenses.netSurplus)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <p className="font-mono text-xs uppercase text-muted-foreground">
                    Attendance Visits
                  </p>
                  <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
                    {data.attendance.totalCheckIns}
                  </p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    {data.range.from} → {data.range.to}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <p className="font-mono text-xs uppercase text-muted-foreground">
                    Member Snapshot
                  </p>
                  <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
                    {data.members.activeMembers} / {data.members.totalMembers} Active
                  </p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    New: {data.members.newRegistrations} • Outstanding{" "}
                    {formatINR(data.payments.outstandingFees)}
                  </p>
                </CardContent>
              </Card>
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Payment Method Breakdown</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.payments.byMethod.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No payments in selected range.</p>
                  ) : (
                    <div className="space-y-3">
                      {data.payments.byMethod.map((row) => (
                        <div key={row.method} className="flex items-center justify-between text-sm">
                          <span className="font-mono text-xs text-foreground">
                            {row.method} ({row.count} entries)
                          </span>
                          <span className="wg-tabular font-mono font-semibold text-foreground">
                            {formatINR(row.netTotal)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Expense Category Breakdown</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.expenses.byCategory.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No expenses in selected range.</p>
                  ) : (
                    <div className="space-y-3">
                      {data.expenses.byCategory.map((row) => (
                        <div key={row.category} className="flex items-center justify-between text-sm">
                          <span className="font-mono text-xs text-foreground">
                            {row.category.replace(/_/g, " ")} ({row.count})
                          </span>
                          <span className="wg-tabular font-mono font-semibold text-foreground">
                            {formatINR(row.total)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Daily Attendance Trend</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.attendance.daily.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No check-ins in date range.</p>
                  ) : (
                    <div className="space-y-2">
                      {data.attendance.daily.slice(-14).map((d) => {
                        const max = Math.max(1, ...data.attendance.daily.map((x) => x.count));
                        const pct = Math.round((d.count / max) * 100);
                        return (
                          <div
                            key={d.dateKey}
                            className="grid grid-cols-[96px_1fr_44px] items-center gap-3 text-xs"
                          >
                            <span className="font-mono text-muted-foreground">{d.dateKey}</span>
                            <div className="h-2.5 overflow-hidden rounded-sm bg-secondary">
                              <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="wg-tabular text-right font-mono">{d.count}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Daily Collections vs Expenses</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.payments.daily.length === 0 && data.expenses.daily.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No financial entries in date range.</p>
                  ) : (
                    <div className="space-y-2">
                      {data.payments.daily.slice(-14).map((d) => {
                        const expMatch = data.expenses.daily.find((e) => e.dateKey === d.dateKey);
                        return (
                          <div
                            key={d.dateKey}
                            className="flex items-center justify-between border-b border-border py-1.5 font-mono text-xs"
                          >
                            <span className="text-muted-foreground">{d.dateKey}</span>
                            <div className="wg-tabular flex gap-4">
                              <span className="text-emerald-500">+{formatINR(d.netTotal)}</span>
                              <span className="text-amber-500">
                                -{formatINR(expMatch?.total ?? 0)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </section>
          </>
        )
      )}
    </div>
  );
}
