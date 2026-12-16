import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CloudOff, Edit, LogIn, LogOut, RefreshCw, Search, Wifi } from "lucide-react";
import { KioskAdminPanel } from "@/components/attendance/KioskAdminPanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import {
  EmptyState,
  ErrorBanner,
  PaginationBar,
  SkeletonRows,
  StatusBadge,
} from "@/components/shared/States";
import { useDebounce } from "@/hooks/useDebounce";
import { ApiClientError } from "@/lib/api";
import { formatTimeIST, todayDateKeyIST } from "@/lib/format";
import {
  checkInMemberApi,
  checkOutMemberApi,
  correctAttendanceRecordApi,
  fetchAttendanceHistoryApi,
  fetchTodayAttendanceApi,
  searchAttendanceMembersApi,
  syncOfflineAttendanceApi,
} from "@/lib/gymApi";
import {
  enqueueOfflineCheckIn,
  getQueuedCheckIns,
  removeQueuedCheckIns,
  type QueuedCheckInItem,
} from "@/lib/offlineAttendance";
import type {
  AttendanceRecord,
  AttendanceSearchMember,
  PaginationMeta,
} from "@/types/gym";

type AttendanceTab = "today" | "history" | "kiosk";

export function AttendancePage() {
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";
  const { pushToast } = useToast();
  const searchRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<AttendanceTab>("today");
  const [correctTarget, setCorrectTarget] = useState<AttendanceRecord | null>(null);
  const [correctStatus, setCorrectStatus] = useState<"PRESENT" | "CHECKED_OUT">("CHECKED_OUT");
  const [correctReason, setCorrectReason] = useState("");
  const [correctNotes, setCorrectNotes] = useState("");
  const [correctBusy, setCorrectBusy] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [offlineQueue, setOfflineQueue] = useState<QueuedCheckInItem[]>(() =>
    getQueuedCheckIns(),
  );

  const [quickQuery, setQuickQuery] = useState("");
  const debouncedQuick = useDebounce(quickQuery, 200);
  const [searchResults, setSearchResults] = useState<AttendanceSearchMember[]>([]);
  const [searching, setSearching] = useState(false);

  const [todayDateKey, setTodayDateKey] = useState(todayDateKeyIST());
  const [presentCount, setPresentCount] = useState(0);
  const [totalToday, setTotalToday] = useState(0);
  const [todayItems, setTodayItems] = useState<AttendanceRecord[]>([]);
  const [loadingToday, setLoadingToday] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [syncingQueue, setSyncingQueue] = useState(false);

  // History filters
  const [histFrom, setHistFrom] = useState("");
  const [histTo, setHistTo] = useState("");
  const [histSearch, setHistSearch] = useState("");
  const debouncedHistSearch = useDebounce(histSearch, 300);
  const [histPage, setHistPage] = useState(1);
  const [historyItems, setHistoryItems] = useState<AttendanceRecord[]>([]);
  const [historyPagination, setHistoryPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    searchRef.current?.focus();
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const loadToday = useCallback(async () => {
    setLoadingToday(true);
    setError(null);
    try {
      const data = await fetchTodayAttendanceApi();
      setTodayDateKey(data.dateKey);
      setTotalToday(data.totalToday);
      setPresentCount(data.presentCount);
      setTodayItems(data.items);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Unable to load attendance.");
    } finally {
      setLoadingToday(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const data = await fetchAttendanceHistoryApi({
        from: histFrom || undefined,
        to: histTo || undefined,
        search: debouncedHistSearch.trim() || undefined,
        page: histPage,
        limit: 20,
      });
      setHistoryItems(data.items);
      setHistoryPagination(data.pagination);
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : "Failed to load history.",
        "error",
      );
    } finally {
      setLoadingHistory(false);
    }
  }, [histFrom, histTo, debouncedHistSearch, histPage, pushToast]);

  async function handleCorrectAttendance(e: FormEvent) {
    e.preventDefault();
    if (!correctTarget) return;
    setCorrectBusy(true);
    try {
      await correctAttendanceRecordApi(correctTarget.id, {
        status: correctStatus,
        reason: correctReason.trim(),
        ...(correctNotes.trim() ? { notes: correctNotes.trim() } : {}),
      });
      pushToast("Attendance corrected with audit trail.", "success");
      setCorrectTarget(null);
      await loadToday();
      if (tab === "history") await loadHistory();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Correction failed.", "error");
    } finally {
      setCorrectBusy(false);
    }
  }

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  useEffect(() => {
    setHistPage(1);
  }, [histFrom, histTo, debouncedHistSearch]);

  useEffect(() => {
    if (tab === "history") {
      void loadHistory();
    }
  }, [tab, loadHistory]);

  useEffect(() => {
    let cancelled = false;
    const q = debouncedQuick.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    searchAttendanceMembersApi(q)
      .then((items) => {
        if (!cancelled) setSearchResults(items);
      })
      .catch(() => {
        if (!cancelled) setSearchResults([]);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuick]);

  async function refreshSearchAndToday() {
    await loadToday();
    if (debouncedQuick.trim()) {
      try {
        const refreshed = await searchAttendanceMembersApi(debouncedQuick.trim());
        setSearchResults(refreshed);
      } catch {
        // Ignore transient search refresh failure
      }
    }
  }

  async function handleCheckIn(member: AttendanceSearchMember) {
    setActionBusyId(member.id);
    if (!isOnline) {
      enqueueOfflineCheckIn({
        memberId: member.id,
        memberCode: member.memberId,
        fullName: member.fullName,
      });
      setOfflineQueue(getQueuedCheckIns());
      pushToast(
        `Queued offline check-in for ${member.fullName}. Sync when internet returns.`,
        "info",
      );
      setActionBusyId(null);
      return;
    }

    try {
      await checkInMemberApi(member.id);
      pushToast(`Checked in ${member.fullName}`, "success");
      await refreshSearchAndToday();
    } catch (err: unknown) {
      if (err instanceof TypeError || !navigator.onLine) {
        enqueueOfflineCheckIn({
          memberId: member.id,
          memberCode: member.memberId,
          fullName: member.fullName,
        });
        setOfflineQueue(getQueuedCheckIns());
        pushToast(
          `Network unavailable — queued ${member.fullName} for offline sync.`,
          "info",
        );
      } else {
        pushToast(
          err instanceof ApiClientError ? err.message : "Check-in failed.",
          "error",
        );
      }
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleCheckOut(params: { attendanceId?: string; memberId?: string }, name: string) {
    const busyKey = params.attendanceId ?? params.memberId ?? "";
    setActionBusyId(busyKey);
    try {
      await checkOutMemberApi(params);
      pushToast(`Checked out ${name}`, "success");
      await refreshSearchAndToday();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Check-out failed.", "error");
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleSyncQueue() {
    if (offlineQueue.length === 0) return;
    setSyncingQueue(true);
    try {
      const result = await syncOfflineAttendanceApi(
        offlineQueue.map((item) => ({
          memberId: item.memberId,
          dateKey: item.dateKey,
          checkInAt: item.checkInAt,
          clientQueueId: item.clientQueueId,
          ...(item.notes ? { notes: item.notes } : {}),
        })),
      );
      const errorIds = new Set(result.errors.map((e) => e.clientQueueId));
      const processedIds = offlineQueue
        .filter((q) => !errorIds.has(q.clientQueueId))
        .map((q) => q.clientQueueId);
      removeQueuedCheckIns(processedIds);
      setOfflineQueue(getQueuedCheckIns());
      pushToast(
        `Synced ${result.syncedCount} check-ins (${result.skippedDuplicates} duplicate skipped).`,
        result.errors.length > 0 ? "info" : "success",
      );
      await refreshSearchAndToday();
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : "Offline sync failed.",
        "error",
      );
    } finally {
      setSyncingQueue(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Front Desk • {todayDateKey} IST
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Daily Attendance
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 font-mono text-xs">
            <span className="text-muted-foreground">Present Now:</span>
            <span className="wg-tabular font-semibold text-emerald-500">{presentCount}</span>
            <span className="text-border">|</span>
            <span className="text-muted-foreground">Total Today:</span>
            <span className="wg-tabular font-semibold text-foreground">{totalToday}</span>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 font-mono text-xs ${
              isOnline
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                : "border-amber-500/40 bg-amber-500/10 text-amber-400"
            }`}
          >
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
            {isOnline ? "Online" : "Offline Mode"}
          </span>
        </div>
      </div>

      {!isOnline && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
        >
          <strong>Connection offline.</strong> Check-ins queued below synchronize safely without
          creating duplicates once internet reconnects. Keep a written fallback note for new
          unregistered walk-ins until online.
        </div>
      )}

      {offlineQueue.length > 0 && (
        <Card className="border-amber-500/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
            <div>
              <p className="text-sm font-medium text-foreground">
                {offlineQueue.length} offline check-in{offlineQueue.length === 1 ? "" : "s"} awaiting sync
              </p>
              <p className="text-xs text-muted-foreground">
                Members:{" "}
                {offlineQueue.map((q) => `${q.fullName} (${q.dateKey})`).join(", ")}
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              disabled={!isOnline || syncingQueue}
              onClick={handleSyncQueue}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{syncingQueue ? "Syncing..." : "Sync Queue Now"}</span>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Fast Desk Check-In Search */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quick Member Check-In / Check-Out</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative">
            <Label htmlFor="quick-att-search" className="sr-only">
              Quick search member
            </Label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchRef}
              id="quick-att-search"
              placeholder="Type member name, phone, or WG ID (e.g. WG-0001)..."
              className="min-h-12 pl-10 text-base"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
            />
          </div>

          {searching && <SkeletonRows rows={2} />}

          {!searching && debouncedQuick.trim() !== "" && searchResults.length === 0 && (
            <EmptyState
              title="No matching members"
              description="Check the spelling, phone digits, or member ID."
            />
          )}

          {searchResults.length > 0 && (
            <div className="divide-y divide-border rounded-md border border-border">
              {searchResults.map((member) => {
                const todayAtt = member.todayAttendance;
                const isCheckedIn = todayAtt?.status === "PRESENT";
                const isCheckedOut = todayAtt?.status === "CHECKED_OUT";
                return (
                  <div
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{member.fullName}</span>
                        <StatusBadge status={member.membershipStatus} />
                        {todayAtt && <StatusBadge status={todayAtt.status} />}
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">
                        {member.memberId} • {member.phone}
                        {todayAtt ? ` • In ${formatTimeIST(todayAtt.checkInAt)}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {!todayAtt && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={actionBusyId === member.id}
                          onClick={() => handleCheckIn(member)}
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          <span>Check In</span>
                        </Button>
                      )}
                      {isCheckedIn && todayAtt && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={actionBusyId === todayAtt.id}
                          onClick={() =>
                            handleCheckOut({ attendanceId: todayAtt.id }, member.fullName)
                          }
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Check Out</span>
                        </Button>
                      )}
                      {isCheckedOut && (
                        <span className="font-mono text-xs text-muted-foreground">
                          Completed today
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => setTab("today")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "today"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Today&apos;s Check-Ins ({todayItems.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "history"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Attendance History & Date Reports
        </button>
        {isOwner && (
          <button
            type="button"
            onClick={() => setTab("kiosk")}
            className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
              tab === "kiosk"
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Kiosk Tablets & PINs
          </button>
        )}
      </div>

      {error && tab !== "kiosk" && <ErrorBanner message={error} onRetry={loadToday} />}

      {tab === "kiosk" && isOwner ? (
        <KioskAdminPanel />
      ) : tab === "today" ? (
        loadingToday ? (
          <SkeletonRows rows={5} />
        ) : todayItems.length === 0 ? (
          <EmptyState
            title="No attendance marked today"
            description="Search for any member above to mark check-in in one click."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[660px] text-left text-sm">
              <thead className="border-b border-border bg-secondary/50 font-mono text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Plan Status</th>
                  <th className="px-4 py-3">Check-In</th>
                  <th className="px-4 py-3">Check-Out</th>
                  <th className="px-4 py-3">Attendance</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {todayItems.map((rec) => (
                  <tr key={rec.id} className="hover:bg-secondary/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{rec.member.fullName}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {rec.member.memberId} • {rec.member.phone}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={rec.member.membershipStatus} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-foreground">
                      {formatTimeIST(rec.checkInAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {rec.checkOutAt ? formatTimeIST(rec.checkOutAt) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={rec.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {rec.status === "PRESENT" && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={actionBusyId === rec.id}
                            onClick={() =>
                              handleCheckOut({ attendanceId: rec.id }, rec.member.fullName)
                            }
                          >
                            <LogOut className="h-3.5 w-3.5" /> Check Out
                          </Button>
                        )}
                        {isOwner && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setCorrectStatus(rec.status);
                              setCorrectReason("");
                              setCorrectNotes(rec.notes ?? "");
                              setCorrectTarget(rec);
                            }}
                          >
                            <Edit className="h-3.5 w-3.5" /> Correct
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="ah-from">From Date (IST)</Label>
              <Input
                id="ah-from"
                type="date"
                value={histFrom}
                onChange={(e) => setHistFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ah-to">To Date (IST)</Label>
              <Input
                id="ah-to"
                type="date"
                value={histTo}
                onChange={(e) => setHistTo(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ah-search">Member Search</Label>
              <Input
                id="ah-search"
                placeholder="Name, phone, or WG ID..."
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
              />
            </div>
          </div>

          {loadingHistory ? (
            <SkeletonRows rows={5} />
          ) : historyItems.length === 0 ? (
            <EmptyState
              title="No attendance records match this range"
              description="Adjust your dates or search keyword."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full min-w-[660px] text-left text-sm">
                <thead className="border-b border-border bg-secondary/50 font-mono text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Date (IST)</th>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">In / Out</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Marked By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {historyItems.map((rec) => (
                    <tr key={rec.id}>
                      <td className="px-4 py-3 font-mono text-xs text-foreground">
                        {rec.dateKey}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">{rec.member.fullName}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {rec.member.memberId}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {formatTimeIST(rec.checkInAt)}
                        {rec.checkOutAt ? ` → ${formatTimeIST(rec.checkOutAt)}` : ""}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {rec.source}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {rec.kioskDevice
                          ? `Kiosk: ${rec.kioskDevice.name} (${rec.kioskDevice.deviceCode})`
                          : (rec.markedBy?.name ?? "Staff")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <PaginationBar pagination={historyPagination} onPageChange={setHistPage} />
        </div>
      )}

      <Modal
        open={correctTarget !== null}
        onClose={() => setCorrectTarget(null)}
        title="Correct Attendance Record (Owner)"
        description="Modifies the attendance status with an immutable audit entry."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCorrectAttendance} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cor-att-st">Attendance Status *</Label>
            <Select
              id="cor-att-st"
              value={correctStatus}
              onChange={(e) => setCorrectStatus(e.target.value as "PRESENT" | "CHECKED_OUT")}
            >
              <option value="PRESENT">Present (Checked In)</option>
              <option value="CHECKED_OUT">Checked Out</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cor-att-notes">Notes (Optional)</Label>
            <Input
              id="cor-att-notes"
              value={correctNotes}
              onChange={(e) => setCorrectNotes(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cor-att-reason">Audit Reason *</Label>
            <Textarea
              id="cor-att-reason"
              required
              minLength={3}
              value={correctReason}
              onChange={(e) => setCorrectReason(e.target.value)}
              placeholder="e.g. Member forgot to check out before leaving tablet."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCorrectTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={correctBusy}>
              {correctBusy ? "Saving..." : "Apply Correction"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
