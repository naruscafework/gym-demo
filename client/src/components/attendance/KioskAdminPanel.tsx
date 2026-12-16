import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, KeyRound, Plus, RefreshCw, ShieldOff, Tablet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  EmptyState,
  ErrorBanner,
  PaginationBar,
  SkeletonRows,
  StatusBadge,
} from "@/components/shared/States";
import { ApiClientError } from "@/lib/api";
import { formatDateTimeIST } from "@/lib/format";
import {
  fetchKioskDevicesApi,
  fetchKioskSyncEventsApi,
  fetchMembers,
  regenerateKioskActivationApi,
  registerKioskDeviceApi,
  resolveKioskSyncConflictApi,
  revokeKioskDeviceApi,
  setKioskMaintenancePinApi,
  setMemberKioskPinApi,
} from "@/lib/gymApi";
import type {
  GymMember,
  KioskDeviceRecord,
  KioskSyncEventRecord,
  PaginationMeta,
} from "@/types/gym";

export function KioskAdminPanel() {
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [devices, setDevices] = useState<KioskDeviceRecord[]>([]);
  const [hasMaintenancePin, setHasMaintenancePin] = useState(false);
  const [maintPinUpdatedAt, setMaintPinUpdatedAt] = useState<string | null>(null);

  const [events, setEvents] = useState<KioskSyncEventRecord[]>([]);
  const [unresolvedCount, setUnresolvedCount] = useState(0);
  const [eventPagination, setEventPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [unresolvedOnly, setUnresolvedOnly] = useState(false);
  const [eventPage, setEventPage] = useState(1);

  const [members, setMembers] = useState<GymMember[]>([]);
  const [selectedPinMemberId, setSelectedPinMemberId] = useState("");
  const [memberPinInput, setMemberPinInput] = useState("");

  // Modals
  const [registerOpen, setRegisterOpen] = useState(false);
  const [devName, setDevName] = useState("");
  const [devLocation, setDevLocation] = useState("Main Reception Desk");
  const [issuedCreds, setIssuedCreds] = useState<{
    deviceCode: string;
    activationCode: string;
    name: string;
  } | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<KioskDeviceRecord | null>(null);
  const [maintPinModalOpen, setMaintPinModalOpen] = useState(false);
  const [maintPinInput, setMaintPinInput] = useState("");

  const [resolveTarget, setResolveTarget] = useState<KioskSyncEventRecord | null>(null);
  const [resolveNote, setResolveNote] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [devRes, evtRes, memRes] = await Promise.all([
        fetchKioskDevicesApi(),
        fetchKioskSyncEventsApi({
          outcome: outcomeFilter || undefined,
          unresolvedOnly,
          page: eventPage,
          limit: 15,
        }),
        fetchMembers({ archived: "false", limit: 100 }),
      ]);
      setDevices(devRes.items);
      setHasMaintenancePin(devRes.hasMaintenancePin);
      setMaintPinUpdatedAt(devRes.maintenancePinUpdatedAt);
      setEvents(evtRes.items);
      setUnresolvedCount(evtRes.unresolvedConflicts);
      setEventPagination(evtRes.pagination);
      setMembers(memRes.items);
      if (memRes.items.length > 0) {
        setSelectedPinMemberId((prev) => prev || memRes.items[0].id);
      }
    } catch (err: unknown) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load kiosk management data.",
      );
    } finally {
      setLoading(false);
    }
  }, [outcomeFilter, unresolvedOnly, eventPage]);

  useEffect(() => {
    setEventPage(1);
  }, [outcomeFilter, unresolvedOnly]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleRegisterDevice(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await registerKioskDeviceApi({
        name: devName.trim(),
        location: devLocation.trim() || undefined,
      });
      setIssuedCreds({
        deviceCode: res.device.deviceCode,
        activationCode: res.activationCode,
        name: res.device.name,
      });
      setRegisterOpen(false);
      setDevName("");
      await loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to register tablet.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerateCode(device: KioskDeviceRecord) {
    setBusy(true);
    try {
      const res = await regenerateKioskActivationApi(device.id);
      setIssuedCreds({
        deviceCode: res.device.deviceCode,
        activationCode: res.activationCode,
        name: res.device.name,
      });
      await loadAll();
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : "Could not generate activation code.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeDevice() {
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await revokeKioskDeviceApi(revokeTarget.id);
      pushToast(`Revoked ${revokeTarget.deviceCode}.`, "success");
      setRevokeTarget(null);
      await loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Revocation failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveMaintPin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await setKioskMaintenancePinApi(maintPinInput.trim());
      pushToast("Kiosk maintenance PIN updated securely.", "success");
      setMaintPinModalOpen(false);
      setMaintPinInput("");
      await loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to set PIN.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetMemberPin(e: FormEvent) {
    e.preventDefault();
    if (!selectedPinMemberId) return;
    setBusy(true);
    try {
      const res = await setMemberKioskPinApi(selectedPinMemberId, memberPinInput.trim());
      pushToast(`Saved Kiosk PIN for ${res.memberCode}.`, "success");
      setMemberPinInput("");
      await loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to set member PIN.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveConflict(e: FormEvent) {
    e.preventDefault();
    if (!resolveTarget) return;
    setBusy(true);
    try {
      await resolveKioskSyncConflictApi(resolveTarget.id, resolveNote.trim());
      pushToast("Conflict marked as resolved.", "success");
      setResolveTarget(null);
      setResolveNote("");
      await loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to resolve conflict.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={loadAll} />}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : (
        <>
          {/* Quick status & Owner controls bar */}
          <section className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Tablet className="h-4 w-4 text-primary" /> Registered Kiosk Tablets
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="wg-tabular text-2xl font-semibold">
                  {devices.filter((d) => d.status === "ACTIVE").length} Active{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    ({devices.length} total)
                  </span>
                </p>
                <Button variant="primary" size="sm" onClick={() => setRegisterOpen(true)}>
                  <Plus className="h-4 w-4" /> Register Kiosk Tablet
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <KeyRound className="h-4 w-4 text-primary" /> Tablet Maintenance PIN
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-2 text-sm">
                  <StatusBadge status={hasMaintenancePin ? "ACTIVE" : "PENDING"} />
                  <span className="text-xs text-muted-foreground">
                    {hasMaintenancePin && maintPinUpdatedAt
                      ? `Updated ${formatDateTimeIST(maintPinUpdatedAt)}`
                      : "Set a private 4–8 digit PIN to allow tablet unpair/diagnostics"}
                  </span>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setMaintPinModalOpen(true)}>
                  {hasMaintenancePin ? "Change Maintenance PIN" : "Set Maintenance PIN"}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-4 w-4 text-amber-500" /> Sync Conflicts
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="wg-tabular text-2xl font-semibold">{unresolvedCount}</p>
                <p className="text-xs text-muted-foreground">
                  Unresolved offline conflicts or rejected events awaiting owner review.
                </p>
              </CardContent>
            </Card>
          </section>

          {/* Devices table */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Authorized Kiosk Devices</CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Active tablets refresh their member directory automatically every 45s while
                  online and upon kiosk sync.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void loadAll()}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh Status
              </Button>
            </CardHeader>
            <CardContent>
              {devices.length === 0 ? (
                <EmptyState
                  title="No kiosk tablets registered"
                  description="Register a gym tablet to generate a one-time activation code for /kiosk."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-xs">
                    <thead className="border-b border-border font-mono uppercase text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4">Device</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 pr-4">Last Seen / Last Sync (IST)</th>
                        <th className="py-2 pr-4">Directory Sync</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {devices.map((dev) => (
                        <tr key={dev.id}>
                          <td className="py-3 pr-4">
                            <p className="font-medium text-foreground">{dev.name}</p>
                            <p className="font-mono text-muted-foreground">
                              {dev.deviceCode} • {dev.location}
                            </p>
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge status={dev.status} />
                          </td>
                          <td className="py-3 pr-4 font-mono text-muted-foreground">
                            <div>Seen: {dev.lastSeenAt ? formatDateTimeIST(dev.lastSeenAt) : "—"}</div>
                            <div>Sync: {dev.lastSyncAt ? formatDateTimeIST(dev.lastSyncAt) : "—"}</div>
                          </td>
                          <td className="py-3 pr-4 font-mono text-muted-foreground">
                            {dev.directoryRefreshedAt
                              ? formatDateTimeIST(dev.directoryRefreshedAt)
                              : "Pending"}
                          </td>
                          <td className="py-3 text-right">
                            {dev.status !== "REVOKED" && (
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => void handleRegenerateCode(dev)}
                                >
                                  New Activation Code
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => setRevokeTarget(dev)}
                                >
                                  <ShieldOff className="h-3.5 w-3.5" /> Revoke
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Quick Member Attendance PIN Manager */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Member Kiosk PIN Setup & Reset</CardTitle>
              <p className="text-xs text-muted-foreground">
                Set or reset an individual 4–6 digit offline attendance PIN for any active member.
              </p>
            </CardHeader>
            <CardContent>
              {members.length === 0 ? (
                <p className="text-sm text-muted-foreground">Register a member first.</p>
              ) : (
                <form
                  onSubmit={handleSetMemberPin}
                  className="grid gap-3 sm:grid-cols-[1fr_200px_auto_auto] sm:items-end"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="adm-pin-mem">Select Member</Label>
                    <Select
                      id="adm-pin-mem"
                      value={selectedPinMemberId}
                      onChange={(e) => setSelectedPinMemberId(e.target.value)}
                    >
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName} ({m.memberId}) —{" "}
                          {m.hasKioskPin ? "PIN Set" : "No PIN"}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="adm-pin-val">New PIN (4–6 digits)</Label>
                    <Input
                      id="adm-pin-val"
                      required
                      pattern="\d{4,6}"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="e.g. 482910"
                      className="font-mono tracking-widest"
                      value={memberPinInput}
                      onChange={(e) =>
                        setMemberPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      const arr = new Uint32Array(1);
                      crypto.getRandomValues(arr);
                      setMemberPinInput(String(100000 + (arr[0] % 900000)));
                    }}
                  >
                    Generate 6-Digit
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={busy || memberPinInput.length < 4}
                  >
                    Save Member PIN
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Kiosk Sync Event Log & Conflict Resolution */}
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Kiosk Synchronization Log & Conflicts
                </CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Select
                  aria-label="Filter sync outcome"
                  className="w-44"
                  value={outcomeFilter}
                  onChange={(e) => setOutcomeFilter(e.target.value)}
                >
                  <option value="">All Outcomes</option>
                  <option value="CONFLICT">Conflicts Only</option>
                  <option value="REJECTED">Rejected Only</option>
                  <option value="SYNCED">Synced Only</option>
                </Select>
                <label className="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={unresolvedOnly}
                    onChange={(e) => setUnresolvedOnly(e.target.checked)}
                  />
                  <span>Unresolved Only</span>
                </label>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {events.length === 0 ? (
                <EmptyState
                  title="No kiosk sync events logged"
                  description="Check-ins and check-outs synchronized from registered tablets appear here with original tablet timestamps."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="border-b border-border font-mono uppercase text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Member & Event</th>
                        <th className="py-2 pr-3">Device Time → Server Receipt (IST)</th>
                        <th className="py-2 pr-3">Tablet</th>
                        <th className="py-2 pr-3">Outcome</th>
                        <th className="py-2 pr-3">Reason / Note</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {events.map((evt) => (
                        <tr key={evt.id}>
                          <td className="py-3 pr-3">
                            <p className="font-medium text-foreground">
                              {evt.member?.fullName ?? evt.memberCode ?? "Unknown"}
                            </p>
                            <p className="font-mono text-muted-foreground">
                              {evt.eventType} ({evt.dateKey})
                            </p>
                          </td>
                          <td className="py-3 pr-3 font-mono text-muted-foreground">
                            <div>Dev: {formatDateTimeIST(evt.deviceTimestamp)}</div>
                            <div>Srv: {formatDateTimeIST(evt.serverReceivedAt)}</div>
                          </td>
                          <td className="py-3 pr-3 font-mono text-muted-foreground">
                            {evt.deviceCode}
                          </td>
                          <td className="py-3 pr-3">
                            <StatusBadge status={evt.outcome} />
                          </td>
                          <td className="py-3 pr-3 text-muted-foreground">
                            {evt.conflictReason || evt.resolutionNote || "—"}
                          </td>
                          <td className="py-3 text-right">
                            {(evt.outcome === "CONFLICT" || evt.outcome === "REJECTED") &&
                              !evt.resolved && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    setResolveNote("");
                                    setResolveTarget(evt);
                                  }}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                                </Button>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <PaginationBar pagination={eventPagination} onPageChange={setEventPage} />
            </CardContent>
          </Card>
        </>
      )}

      {/* Register Kiosk Tablet Modal */}
      <Modal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        title="Register Kiosk Tablet"
        description="Generates a dedicated device credential with a single-use 24-hour activation code."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRegisterDevice} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="kd-name">Tablet Name *</Label>
            <Input
              id="kd-name"
              required
              placeholder="e.g. Entrance Android Tablet"
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="kd-loc">Placement Location</Label>
            <Input
              id="kd-loc"
              value={devLocation}
              onChange={(e) => setDevLocation(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRegisterOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              Register Device
            </Button>
          </div>
        </form>
      </Modal>

      {/* One-time Activation Code Display Modal */}
      <Modal
        open={issuedCreds !== null}
        onClose={() => setIssuedCreds(null)}
        title="One-Time Tablet Activation Credentials"
        description="Enter these values on the Android tablet at /kiosk. The activation code works once and cannot be retrieved again after closing."
        maxWidthClass="max-w-md"
      >
        {issuedCreds && (
          <div className="space-y-4">
            <div className="space-y-2 rounded-md border border-border bg-secondary/40 p-4 font-mono text-sm">
              <div>
                <span className="text-xs text-muted-foreground">Tablet:</span>{" "}
                <strong className="text-foreground">{issuedCreds.name}</strong>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Device Code:</span>{" "}
                <strong className="text-primary select-all">{issuedCreds.deviceCode}</strong>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Activation Code:</span>{" "}
                <strong className="text-primary select-all">{issuedCreds.activationCode}</strong>
              </div>
            </div>
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => setIssuedCreds(null)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Maintenance PIN Modal */}
      <Modal
        open={maintPinModalOpen}
        onClose={() => setMaintPinModalOpen(false)}
        title="Set Tablet Maintenance PIN"
        description="Required to unlock kiosk diagnostics or unpair a tablet. Stored bcrypt-hashed on the server."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveMaintPin} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="m-pin-set">Maintenance PIN (4–8 Digits) *</Label>
            <Input
              id="m-pin-set"
              type="password"
              inputMode="numeric"
              pattern="\d{4,8}"
              maxLength={8}
              required
              value={maintPinInput}
              onChange={(e) => setMaintPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMaintPinModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy || maintPinInput.length < 4}>
              Save Maintenance PIN
            </Button>
          </div>
        </form>
      </Modal>

      {/* Resolve Sync Conflict Modal */}
      <Modal
        open={resolveTarget !== null}
        onClose={() => setResolveTarget(null)}
        title="Resolve Kiosk Sync Conflict"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleResolveConflict} className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Conflict: {resolveTarget?.conflictReason}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="res-note">Owner Resolution Note *</Label>
            <Textarea
              id="res-note"
              required
              minLength={2}
              value={resolveNote}
              onChange={(e) => setResolveNote(e.target.value)}
              placeholder="e.g. Verified manual check-in was valid; discarded duplicate offline retry."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setResolveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              Mark Resolved
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        onConfirm={handleRevokeDevice}
        title="Revoke Kiosk Tablet"
        message={`Revoke ${revokeTarget?.name ?? ""} (${revokeTarget?.deviceCode ?? ""})? It will immediately stop syncing attendance and refreshing the member directory.`}
        confirmLabel="Revoke Tablet"
        busy={busy}
      />
    </div>
  );
}
