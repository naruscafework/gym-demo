import { useCallback, useEffect, useState, type FormEvent } from "react";
import { History, LogIn, LogOut, Plus, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { EmptyState, ErrorBanner, SkeletonRows, StatusBadge } from "@/components/shared/States";
import { ApiClientError } from "@/lib/api";
import { formatDateTimeIST, formatINR, formatTimeIST } from "@/lib/format";
import {
  createStaffApi,
  fetchStaffDetailApi,
  fetchStaffListApi,
  staffCheckInApi,
  staffCheckOutApi,
  updateStaffApi,
  updateStaffPermissionsApi,
  updateStaffStatusApi,
} from "@/lib/gymApi";
import {
  PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  type StaffPermission,
} from "@/types/auth";
import type { StaffAccount } from "@/types/gym";

export function StaffPage() {
  const { pushToast } = useToast();

  const [staffList, setStaffList] = useState<StaffAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StaffAccount | null>(null);
  const [permTarget, setPermTarget] = useState<StaffAccount | null>(null);
  const [toggleTarget, setToggleTarget] = useState<StaffAccount | null>(null);
  const [detailData, setDetailData] = useState<{
    staff: StaffAccount;
    attendance: Array<{
      _id: string;
      dateKey: string;
      checkInAt: string;
      checkOutAt?: string;
      status: string;
    }>;
    activity: Array<{
      id: string;
      action: string;
      entityType: string;
      createdAt: string;
    }>;
  } | null>(null);

  // Create / Edit state
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [designation, setDesignation] = useState("Trainer");
  const [salary, setSalary] = useState("");
  const [notes, setNotes] = useState("");
  const [permissions, setPermissions] = useState<StaffPermission[]>([
    "VIEW_MEMBERS",
    "MARK_ATTENDANCE",
  ]);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchStaffListApi();
      setStaffList(items);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load staff list.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  function togglePerm(perm: StaffPermission) {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  }

  function openCreate() {
    setName("");
    setPhone("");
    setEmail("");
    setPassword("");
    setDesignation("Floor Trainer");
    setSalary("");
    setNotes("");
    setPermissions(["VIEW_MEMBERS", "ADD_MEMBERS", "MARK_ATTENDANCE"]);
    setCreateOpen(true);
  }

  function openEdit(s: StaffAccount) {
    setEditTarget(s);
    setName(s.name);
    setPhone(s.phone);
    setEmail(s.email ?? "");
    setDesignation(s.designation);
    setSalary(s.salary ? String(s.salary) : "");
    setNotes(s.notes ?? "");
  }

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await createStaffApi({
        name: name.trim(),
        phone: phone.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        password,
        designation: designation.trim(),
        permissions,
        ...(salary ? { salary: Number(salary) } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      pushToast(`Staff account created: ${created.name} (${created.staffId})`, "success");
      setCreateOpen(false);
      await loadStaff();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Create failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleEditStaff(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    try {
      await updateStaffApi(editTarget.id, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        designation: designation.trim(),
        ...(salary ? { salary: Number(salary) } : {}),
        notes: notes.trim() || undefined,
      });
      pushToast("Staff profile updated.", "success");
      setEditTarget(null);
      await loadStaff();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Update failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePermissions(e: FormEvent) {
    e.preventDefault();
    if (!permTarget) return;
    setBusy(true);
    try {
      await updateStaffPermissionsApi(permTarget.id, permissions);
      pushToast("Permissions updated cleanly.", "success");
      setPermTarget(null);
      await loadStaff();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Update failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleStatus() {
    if (!toggleTarget) return;
    setBusy(true);
    try {
      await updateStaffStatusApi(toggleTarget.id, !toggleTarget.isActive);
      pushToast(
        `${toggleTarget.name} ${toggleTarget.isActive ? "deactivated" : "activated"}.`,
        "success",
      );
      setToggleTarget(null);
      await loadStaff();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Action failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleStaffAttendance(staff: StaffAccount, mode: "in" | "out") {
    setBusy(true);
    try {
      if (mode === "in") {
        await staffCheckInApi(staff.id);
        pushToast(`Marked shift check-in for ${staff.name}.`, "success");
      } else {
        await staffCheckOutApi(staff.id);
        pushToast(`Marked shift check-out for ${staff.name}.`, "success");
      }
      await loadStaff();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function openDetailModal(staffId: string) {
    setBusy(true);
    try {
      const res = await fetchStaffDetailApi(staffId);
      setDetailData(res);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to load activity.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Owner Access Control & Shift Attendance
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Staff Management
          </h1>
        </div>
        <Button variant="primary" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Create Staff Account
        </Button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadStaff} />}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : staffList.length === 0 ? (
        <EmptyState
          title="No staff accounts yet"
          description="Create staff accounts with custom permissions so trusted team members can handle check-ins or member signups when you are away."
          action={
            <Button variant="primary" onClick={openCreate}>
              Create First Staff Account
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4">
          {staffList.map((staff) => (
            <Card key={staff.id}>
              <CardContent className="flex flex-wrap items-start justify-between gap-4 pt-6">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold text-foreground">{staff.name}</h2>
                    <StatusBadge status={staff.isActive ? "ACTIVE" : "INACTIVE"} />
                    {staff.todayAttendance && (
                      <StatusBadge status={staff.todayAttendance.status} />
                    )}
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">
                    {staff.staffId} • {staff.designation} • {staff.phone}
                    {staff.salary ? ` • Salary ${formatINR(staff.salary)}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {staff.permissions.length === 0 ? (
                      <span className="text-xs text-muted-foreground">No permissions assigned</span>
                    ) : (
                      staff.permissions.map((p) => (
                        <span
                          key={p}
                          className="rounded border border-border bg-secondary px-2 py-0.5 font-mono text-[10px] text-foreground"
                        >
                          {p}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {staff.isActive && !staff.todayAttendance && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleStaffAttendance(staff, "in")}
                    >
                      <LogIn className="h-3.5 w-3.5" /> Shift In
                    </Button>
                  )}
                  {staff.todayAttendance?.status === "PRESENT" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleStaffAttendance(staff, "out")}
                    >
                      <LogOut className="h-3.5 w-3.5" /> Shift Out
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setPermissions([...staff.permissions]);
                      setPermTarget(staff);
                    }}
                  >
                    <Shield className="h-3.5 w-3.5" /> Permissions
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => openEdit(staff)}>
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openDetailModal(staff.id)}
                  >
                    <History className="h-3.5 w-3.5" /> Activity
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setToggleTarget(staff)}
                  >
                    {staff.isActive ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create Staff Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Staff Account"
        description="Assign only the operational permissions needed for this staff role."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="st-name">Full Name *</Label>
              <Input id="st-name" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-phone">Phone Number *</Label>
              <Input id="st-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-email">Email (Optional)</Label>
              <Input id="st-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-pass">Initial Password *</Label>
              <Input
                id="st-pass"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, mixed case + digit"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-des">Designation *</Label>
              <Input id="st-des" required value={designation} onChange={(e) => setDesignation(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-sal">Monthly Salary (INR)</Label>
              <Input id="st-sal" type="number" min={0} value={salary} onChange={(e) => setSalary(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Permissions</Label>
            <div className="grid gap-2 rounded-md border border-border bg-secondary/30 p-3 sm:grid-cols-2">
              {STAFF_PERMISSIONS.map((perm) => (
                <label key={perm} className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={permissions.includes(perm)}
                    onChange={() => togglePerm(perm)}
                  />
                  <span>{PERMISSION_LABELS[perm]}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Creating..." : "Create Staff Account"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="Edit Staff Profile"
      >
        <form onSubmit={handleEditStaff} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="se-name">Name</Label>
              <Input id="se-name" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="se-phone">Phone</Label>
              <Input id="se-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="se-des">Designation</Label>
              <Input id="se-des" required value={designation} onChange={(e) => setDesignation(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="se-sal">Monthly Salary</Label>
              <Input id="se-sal" type="number" min={0} value={salary} onChange={(e) => setSalary(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="se-notes">Notes</Label>
            <Input id="se-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Permissions Modal */}
      <Modal
        open={permTarget !== null}
        onClose={() => setPermTarget(null)}
        title={`Permissions — ${permTarget?.name ?? ""}`}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSavePermissions} className="space-y-4">
          <div className="grid gap-2.5 rounded-md border border-border bg-secondary/30 p-4 sm:grid-cols-2">
            {STAFF_PERMISSIONS.map((perm) => (
              <label key={perm} className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={permissions.includes(perm)}
                  onChange={() => togglePerm(perm)}
                />
                <span>{PERMISSION_LABELS[perm]}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setPermTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>Save Permissions</Button>
          </div>
        </form>
      </Modal>

      {/* Staff Activity & Shift Attendance Modal */}
      <Modal
        open={detailData !== null}
        onClose={() => setDetailData(null)}
        title={`Staff History — ${detailData?.staff.name ?? ""}`}
        maxWidthClass="max-w-2xl"
      >
        {detailData && (
          <div className="space-y-5">
            <div>
              <h4 className="mb-2 font-mono text-xs uppercase text-muted-foreground">
                Recent Shift Attendance
              </h4>
              {detailData.attendance.length === 0 ? (
                <p className="text-sm text-muted-foreground">No shift records logged yet.</p>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border text-xs">
                  {detailData.attendance.map((a) => (
                    <div key={a._id} className="flex justify-between px-3 py-2">
                      <span className="font-mono">{a.dateKey}</span>
                      <span className="font-mono text-muted-foreground">
                        In {formatTimeIST(a.checkInAt)}
                        {a.checkOutAt ? ` → Out ${formatTimeIST(a.checkOutAt)}` : ""}
                      </span>
                      <StatusBadge status={a.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2 font-mono text-xs uppercase text-muted-foreground">
                Audited Actions Performed
              </h4>
              {detailData.activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audited actions logged yet.</p>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border text-xs">
                  {detailData.activity.map((log) => (
                    <div key={log.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                      <span className="font-mono font-medium text-foreground">
                        {log.action} ({log.entityType})
                      </span>
                      <span className="font-mono text-muted-foreground">
                        {formatDateTimeIST(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={toggleTarget !== null}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleToggleStatus}
        title={toggleTarget?.isActive ? "Deactivate Staff Account" : "Activate Staff Account"}
        message={
          toggleTarget?.isActive
            ? `Deactivating ${toggleTarget.name} immediately revokes all active sessions and prevents login.`
            : `Restore login and dashboard access for ${toggleTarget?.name ?? "this staff account"}?`
        }
        confirmLabel={toggleTarget?.isActive ? "Deactivate Staff" : "Activate Staff"}
        busy={busy}
      />
    </div>
  );
}
