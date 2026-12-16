import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { KioskAdminPanel } from "@/components/attendance/KioskAdminPanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { ErrorBanner, PaginationBar, SkeletonRows } from "@/components/shared/States";
import { ApiClientError } from "@/lib/api";
import { formatDateTimeIST } from "@/lib/format";
import { fetchAuditLogsApi, fetchSettingsApi, updateSettingsApi } from "@/lib/gymApi";
import {
  PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  type StaffPermission,
} from "@/types/auth";
import type { PaginationMeta } from "@/types/gym";

type SettingsTab = "gym" | "kiosk" | "audit";

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useToast();

  const initialTabParam = searchParams.get("tab");
  const initialTab: SettingsTab =
    initialTabParam === "kiosk" || initialTabParam === "audit" ? initialTabParam : "gym";
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  const selectTab = (next: SettingsTab) => {
    setTab(next);
    setSearchParams(next === "gym" ? {} : { tab: next }, { replace: true });
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [gymName, setGymName] = useState("Warrior Gym");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [address, setAddress] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [expiryReminderDays, setExpiryReminderDays] = useState("7");
  const [enableExpiringSoonAlerts, setEnableExpiringSoonAlerts] = useState(true);
  const [enableExpiredAlerts, setEnableExpiredAlerts] = useState(true);
  const [enableOutstandingFeeAlerts, setEnableOutstandingFeeAlerts] = useState(true);
  const [receiptPrefix, setReceiptPrefix] = useState("WG-REC");
  const [receiptFooterNote, setReceiptFooterNote] = useState("");
  const [defaultStaffPermissions, setDefaultStaffPermissions] = useState<StaffPermission[]>([]);

  // Audit logs
  const [auditActionFilter, setAuditActionFilter] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      user?: { name: string; role: string; phone: string };
      action: string;
      entityType: string;
      entityId?: string;
      metadata?: Record<string, unknown>;
      ipAddress?: string;
      createdAt: string;
    }>
  >([]);
  const [auditPagination, setAuditPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await fetchSettingsApi();
      setGymName(s.gymName);
      setContactPhone(s.contactPhone);
      setContactEmail(s.contactEmail ?? "");
      setAddress(s.address);
      setCurrency(s.currency);
      setTimezone(s.timezone);
      setExpiryReminderDays(String(s.expiryReminderDays));
      setEnableExpiringSoonAlerts(s.enableExpiringSoonAlerts ?? true);
      setEnableExpiredAlerts(s.enableExpiredAlerts ?? true);
      setEnableOutstandingFeeAlerts(s.enableOutstandingFeeAlerts ?? true);
      setReceiptPrefix(s.receiptPrefix);
      setReceiptFooterNote(s.receiptFooterNote);
      setDefaultStaffPermissions(s.defaultStaffPermissions ?? []);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    try {
      const res = await fetchAuditLogsApi({
        action: auditActionFilter.trim() || undefined,
        page: auditPage,
        limit: 20,
      });
      setAuditLogs(res.items);
      setAuditPagination(res.pagination);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to load audit logs.", "error");
    }
  }, [auditActionFilter, auditPage, pushToast]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (tab === "audit") {
      void loadAuditLogs();
    }
  }, [tab, loadAuditLogs]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettingsApi({
        gymName: gymName.trim(),
        contactPhone: contactPhone.trim(),
        contactEmail: contactEmail.trim() || undefined,
        address: address.trim(),
        currency: currency.trim(),
        timezone: timezone.trim(),
        expiryReminderDays: Number(expiryReminderDays),
        enableExpiringSoonAlerts,
        enableExpiredAlerts,
        enableOutstandingFeeAlerts,
        receiptPrefix: receiptPrefix.trim(),
        receiptFooterNote: receiptFooterNote.trim(),
        defaultStaffPermissions,
      });
      pushToast("Gym settings updated.", "success");
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Save failed.", "error");
    } finally {
      setSaving(false);
    }
  }

  function toggleDefaultPerm(perm: StaffPermission) {
    setDefaultStaffPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
          Owner Configuration & Security Trail
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          Gym Settings
        </h1>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => selectTab("gym")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "gym"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Gym Profile & Preferences
        </button>
        <button
          type="button"
          onClick={() => selectTab("kiosk")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "kiosk"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Kiosk Tablets & PINs
        </button>
        <button
          type="button"
          onClick={() => selectTab("audit")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "audit"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Audit Logs
        </button>
      </div>

      {error && tab !== "kiosk" && <ErrorBanner message={error} onRetry={loadSettings} />}

      {tab === "kiosk" ? (
        <KioskAdminPanel />
      ) : loading ? (
        <SkeletonRows rows={6} />
      ) : tab === "gym" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Operational Defaults & Receipt Details</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="s-name">Gym Name *</Label>
                  <Input id="s-name" required value={gymName} onChange={(e) => setGymName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-phone">Contact Phone</Label>
                  <Input id="s-phone" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-email">Contact Email</Label>
                  <Input id="s-email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-rem">Expiry Reminder Lead Days</Label>
                  <Input
                    id="s-rem"
                    type="number"
                    min={1}
                    max={60}
                    value={expiryReminderDays}
                    onChange={(e) => setExpiryReminderDays(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-curr">Currency</Label>
                  <Input id="s-curr" value={currency} onChange={(e) => setCurrency(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-tz">Business Timezone</Label>
                  <Input id="s-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-addr">Gym Address</Label>
                <Input id="s-addr" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="s-rec-pre">Receipt Prefix</Label>
                  <Input id="s-rec-pre" value={receiptPrefix} onChange={(e) => setReceiptPrefix(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-rec-note">Receipt Footer Note</Label>
                  <Textarea
                    id="s-rec-note"
                    value={receiptFooterNote}
                    onChange={(e) => setReceiptFooterNote(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Reminder Alerts</Label>
                <div className="flex flex-wrap gap-4 text-sm text-foreground">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={enableExpiringSoonAlerts}
                      onChange={(e) => setEnableExpiringSoonAlerts(e.target.checked)}
                    />
                    <span>Expiring soon alerts</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={enableExpiredAlerts}
                      onChange={(e) => setEnableExpiredAlerts(e.target.checked)}
                    />
                    <span>Expired membership alerts</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={enableOutstandingFeeAlerts}
                      onChange={(e) => setEnableOutstandingFeeAlerts(e.target.checked)}
                    />
                    <span>Outstanding fee reminders</span>
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Default Staff Permissions</Label>
                <div className="grid gap-2 rounded-md border border-border bg-secondary/30 p-4 sm:grid-cols-2">
                  {STAFF_PERMISSIONS.map((perm) => (
                    <label key={perm} className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={defaultStaffPermissions.includes(perm)}
                        onChange={() => toggleDefaultPerm(perm)}
                      />
                      <span>{PERMISSION_LABELS[perm]}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? "Saving Settings..." : "Save Gym Settings"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input
              className="max-w-xs"
              placeholder="Filter action (e.g. PAYMENT_REFUNDED)"
              value={auditActionFilter}
              onChange={(e) => {
                setAuditPage(1);
                setAuditActionFilter(e.target.value);
              }}
            />
            <Button variant="secondary" size="sm" onClick={loadAuditLogs}>
              Filter
            </Button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b border-border bg-secondary/50 font-mono uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Timestamp (IST)</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-mono text-muted-foreground">
                      {formatDateTimeIST(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-foreground">
                        {log.user?.name ?? "System"}
                      </span>
                      {log.user?.role && (
                        <span className="ml-1 font-mono text-muted-foreground">
                          ({log.user.role})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium text-foreground">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">
                      {log.entityType}
                      {log.entityId ? ` #${log.entityId.slice(-6)}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar pagination={auditPagination} onPageChange={setAuditPage} />
        </div>
      )}
    </div>
  );
}
