import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, CreditCard, Edit, KeyRound, Plus, ShieldAlert, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { EmptyState, ErrorBanner, SkeletonRows, StatusBadge } from "@/components/shared/States";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/api";
import {
  formatDateTimeIST,
  formatINR,
  formatTimeIST,
  todayDateKeyIST,
} from "@/lib/format";
import {
  archiveMemberApi,
  assignMembershipApi,
  cancelMembershipApi,
  extendMembershipApi,
  fetchMemberDetail,
  fetchPlans,
  reactivateMemberApi,
  recordPaymentApi,
  renewMembershipApi,
  setMemberKioskPinApi,
  suspendMemberApi,
  updateMemberApi,
} from "@/lib/gymApi";
import type {
  AttendanceRecord,
  Gender,
  GymMember,
  GymMembership,
  MembershipPlan,
  PaymentMethod,
  PaymentRecord,
} from "@/types/gym";

type DetailTab = "memberships" | "payments" | "attendance";

function makeIdempotencyKey() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `key-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function MemberDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, hasPermission } = useAuth();
  const { pushToast } = useToast();
  const isOwner = user?.role === "OWNER";

  const [member, setMember] = useState<GymMember | null>(null);
  const [memberships, setMemberships] = useState<GymMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [activeTab, setActiveTab] = useState<DetailTab>("memberships");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [confirmReactivate, setConfirmReactivate] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [kioskPinInput, setKioskPinInput] = useState("");

  const [renewTarget, setRenewTarget] = useState<GymMembership | null>(null);
  const [extendTarget, setExtendTarget] = useState<GymMembership | null>(null);
  const [cancelTarget, setCancelTarget] = useState<GymMembership | null>(null);

  const [busy, setBusy] = useState(false);

  // Edit member form
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editAge, setEditAge] = useState("");
  const [editGender, setEditGender] = useState<Gender | "">("");
  const [editAddress, setEditAddress] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Assign / Renew form
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [startDate, setStartDate] = useState(todayDateKeyIST());
  const [discount, setDiscount] = useState("0");
  const [initialPaid, setInitialPaid] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [txRef, setTxRef] = useState("");
  const [msNotes, setMsNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);

  // Payment form
  const [paymentMembershipId, setPaymentMembershipId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [paymentTxRef, setPaymentTxRef] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");

  // Suspend / Extend / Cancel inputs
  const [suspendReason, setSuspendReason] = useState("");
  const [extraDays, setExtraDays] = useState("7");
  const [extendNotes, setExtendNotes] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const canEdit = hasPermission("EDIT_MEMBERS");
  const canManagePlans = hasPermission("MANAGE_MEMBERSHIPS");
  const canRecordPay = hasPermission("RECORD_PAYMENTS");

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, planList] = await Promise.all([
        fetchMemberDetail(id),
        canManagePlans ? fetchPlans(true) : Promise.resolve([]),
      ]);
      setMember(detail.member);
      setMemberships(detail.memberships);
      setPayments(detail.payments);
      setAttendance(detail.attendance);
      setPlans(planList);
      if (planList.length > 0) {
        setSelectedPlanId((prev) => prev || planList[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load member details.");
    } finally {
      setLoading(false);
    }
  }, [id, canManagePlans]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  function openEditModal() {
    if (!member) return;
    setEditName(member.fullName);
    setEditPhone(member.phone);
    setEditEmail(member.email ?? "");
    setEditAge(member.age ? String(member.age) : "");
    setEditGender(member.gender ?? "");
    setEditAddress(member.address ?? "");
    setEditNotes(member.notes ?? "");
    setEditOpen(true);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!member) return;
    setBusy(true);
    try {
      await updateMemberApi(member.id, {
        fullName: editName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim() || undefined,
        ...(editAge ? { age: Number(editAge) } : {}),
        ...(editGender ? { gender: editGender } : {}),
        address: editAddress.trim() || undefined,
        notes: editNotes.trim() || undefined,
      });
      pushToast("Member profile updated.", "success");
      setEditOpen(false);
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Update failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  const chosenPlan = plans.find((p) => p.id === selectedPlanId);
  const payablePreview = chosenPlan
    ? Math.max(0, chosenPlan.price + chosenPlan.joiningFee - (Number(discount) || 0))
    : 0;

  async function handleAssignMembership(e: FormEvent) {
    e.preventDefault();
    if (!member || !selectedPlanId) return;
    setBusy(true);
    try {
      await assignMembershipApi({
        memberId: member.id,
        planId: selectedPlanId,
        startDate,
        discount: Number(discount) || 0,
        ...(initialPaid !== "" && Number(initialPaid) > 0
          ? {
              initialPaidAmount: Number(initialPaid),
              paymentMethod: payMethod,
              ...(txRef.trim() ? { transactionReference: txRef.trim() } : {}),
            }
          : {}),
        idempotencyKey,
        ...(msNotes.trim() ? { notes: msNotes.trim() } : {}),
      });
      pushToast("Membership assigned successfully.", "success");
      setAssignOpen(false);
      await loadDetail();
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : "Unable to assign membership.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRenewMembership(e: FormEvent) {
    e.preventDefault();
    if (!renewTarget) return;
    setBusy(true);
    try {
      await renewMembershipApi(renewTarget.id, {
        ...(selectedPlanId ? { planId: selectedPlanId } : {}),
        ...(startDate ? { startDate } : {}),
        discount: Number(discount) || 0,
        ...(initialPaid !== "" && Number(initialPaid) > 0
          ? {
              initialPaidAmount: Number(initialPaid),
              paymentMethod: payMethod,
              ...(txRef.trim() ? { transactionReference: txRef.trim() } : {}),
            }
          : {}),
        idempotencyKey,
        ...(msNotes.trim() ? { notes: msNotes.trim() } : {}),
      });
      pushToast("Membership renewed; previous record preserved.", "success");
      setRenewTarget(null);
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Renewal failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!member) return;
    setBusy(true);
    try {
      await recordPaymentApi({
        memberId: member.id,
        ...(paymentMembershipId ? { membershipId: paymentMembershipId } : {}),
        amount: Number(paymentAmount),
        paymentMethod,
        ...(paymentTxRef.trim() ? { transactionReference: paymentTxRef.trim() } : {}),
        idempotencyKey,
        ...(paymentNotes.trim() ? { notes: paymentNotes.trim() } : {}),
      });
      pushToast("Payment recorded and receipt generated.", "success");
      setPaymentOpen(false);
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Payment failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSuspend(e: FormEvent) {
    e.preventDefault();
    if (!member) return;
    setBusy(true);
    try {
      await suspendMemberApi(member.id, suspendReason.trim());
      pushToast("Member suspended.", "success");
      setSuspendOpen(false);
      setSuspendReason("");
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to suspend.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleReactivate() {
    if (!member) return;
    setBusy(true);
    try {
      await reactivateMemberApi(member.id);
      pushToast("Member reactivated.", "success");
      setConfirmReactivate(false);
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to reactivate.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    if (!member) return;
    setBusy(true);
    try {
      await archiveMemberApi(member.id);
      pushToast("Member archived with financial history preserved.", "success");
      setConfirmArchive(false);
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to archive.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleExtend(e: FormEvent) {
    e.preventDefault();
    if (!extendTarget) return;
    setBusy(true);
    try {
      await extendMembershipApi(
        extendTarget.id,
        Number(extraDays),
        extendNotes.trim() || undefined,
      );
      pushToast("Membership expiry extended.", "success");
      setExtendTarget(null);
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Extension failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelMembership(e: FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await cancelMembershipApi(cancelTarget.id, cancelReason.trim());
      pushToast("Membership cancelled.", "success");
      setCancelTarget(null);
      setCancelReason("");
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Cancellation failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveKioskPin(e: FormEvent) {
    e.preventDefault();
    if (!member) return;
    setBusy(true);
    try {
      await setMemberKioskPinApi(member.id, kioskPinInput.trim());
      pushToast(`Updated offline kiosk PIN for ${member.fullName}.`, "success");
      setPinModalOpen(false);
      setKioskPinInput("");
      await loadDetail();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to set kiosk PIN.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/members"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Members
        </Link>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadDetail} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : !member ? (
        <EmptyState title="Member not found" description="Check the URL or return to Members." />
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-start justify-between gap-4 pt-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-semibold text-foreground">{member.fullName}</h1>
                  <StatusBadge status={member.membershipStatus} />
                  {member.isArchived && <StatusBadge status="ARCHIVED" />}
                </div>
                <p className="font-mono text-xs text-muted-foreground">
                  {member.memberId} • Phone: {member.phone}
                  {member.email ? ` • Email: ${member.email}` : " • No email recorded"}
                  {" • "}Kiosk PIN: {member.hasKioskPin ? "Configured" : "Not Set"}
                </p>
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                  {member.age && <span>Age: {member.age}</span>}
                  {member.gender && <span>Gender: {member.gender}</span>}
                  {member.address && <span>Address: {member.address}</span>}
                  {member.emergencyContact?.phone && (
                    <span>
                      Emergency: {member.emergencyContact.name ?? "Contact"} (
                      {member.emergencyContact.phone})
                    </span>
                  )}
                </div>
                {member.suspendedReason && (
                  <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
                    Suspension reason: {member.suspendedReason}
                  </p>
                )}
                {member.notes && (
                  <p className="text-sm text-muted-foreground">Notes: {member.notes}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {canManagePlans && !member.isArchived && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setStartDate(todayDateKeyIST());
                      setDiscount("0");
                      setInitialPaid("");
                      setTxRef("");
                      setMsNotes("");
                      setIdempotencyKey(makeIdempotencyKey());
                      setAssignOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Assign Plan
                  </Button>
                )}
                {canRecordPay && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const openMs = memberships.find((m) => m.balanceDue > 0);
                      setPaymentMembershipId(openMs?.id ?? "");
                      setPaymentAmount(openMs ? String(openMs.balanceDue) : "");
                      setPaymentMethod("CASH");
                      setPaymentTxRef("");
                      setPaymentNotes("");
                      setIdempotencyKey(makeIdempotencyKey());
                      setPaymentOpen(true);
                    }}
                  >
                    <CreditCard className="h-3.5 w-3.5" /> Record Payment
                  </Button>
                )}
                {isOwner && !member.isArchived && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setKioskPinInput("");
                      setPinModalOpen(true);
                    }}
                  >
                    <KeyRound className="h-3.5 w-3.5" />{" "}
                    {member.hasKioskPin ? "Reset Kiosk PIN" : "Set Kiosk PIN"}
                  </Button>
                )}
                {canEdit && (
                  <>
                    <Button variant="secondary" size="sm" onClick={openEditModal}>
                      <Edit className="h-3.5 w-3.5" /> Edit
                    </Button>
                    {member.membershipStatus === "SUSPENDED" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setConfirmReactivate(true)}
                      >
                        <UserCheck className="h-3.5 w-3.5" /> Reactivate
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setSuspendOpen(true)}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" /> Suspend
                      </Button>
                    )}
                    {!member.isArchived && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmArchive(true)}
                      >
                        Archive
                      </Button>
                    )}
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-2 border-b border-border pb-2">
            {(["memberships", "payments", "attendance"] as DetailTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium capitalize transition-colors ${
                  activeTab === tab
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab} ({tab === "memberships" ? memberships.length : tab === "payments" ? payments.length : attendance.length})
              </button>
            ))}
          </div>

          {activeTab === "memberships" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Membership History</CardTitle>
              </CardHeader>
              <CardContent>
                {memberships.length === 0 ? (
                  <EmptyState
                    title="No memberships assigned yet"
                    description="Assign a membership plan to track duration and fees."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-sm">
                      <thead className="border-b border-border font-mono text-[11px] uppercase text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-4">Plan</th>
                          <th className="py-2 pr-4">Dates (IST)</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 pr-4 text-right">Final</th>
                          <th className="py-2 pr-4 text-right">Paid</th>
                          <th className="py-2 pr-4 text-right">Due</th>
                          <th className="py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {memberships.map((ms) => (
                          <tr key={ms.id}>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-foreground">{ms.plan.name}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {ms.paymentStatus}
                                {ms.cancellationReason ? ` • ${ms.cancellationReason}` : ""}
                              </p>
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                              {ms.startDateKey} → {ms.endDateKey}
                              {ms.extensionDays > 0 && (
                                <span className="ml-1 text-emerald-500">
                                  (+{ms.extensionDays}d)
                                </span>
                              )}
                            </td>
                            <td className="py-3 pr-4">
                              <StatusBadge status={ms.status} />
                            </td>
                            <td className="wg-tabular py-3 pr-4 text-right font-mono text-xs">
                              {formatINR(ms.finalAmount)}
                            </td>
                            <td className="wg-tabular py-3 pr-4 text-right font-mono text-xs">
                              {formatINR(ms.amountPaid)}
                            </td>
                            <td className="wg-tabular py-3 pr-4 text-right font-mono text-xs font-medium">
                              {ms.balanceDue > 0 ? (
                                <span className="text-destructive">
                                  {formatINR(ms.balanceDue)}
                                </span>
                              ) : (
                                "₹0.00"
                              )}
                            </td>
                            <td className="py-3 text-right">
                              {canManagePlans && (
                                <div className="flex justify-end gap-1.5">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => {
                                      setSelectedPlanId(ms.plan.id ?? plans[0]?.id ?? "");
                                      setStartDate("");
                                      setDiscount("0");
                                      setInitialPaid("");
                                      setTxRef("");
                                      setMsNotes("");
                                      setIdempotencyKey(makeIdempotencyKey());
                                      setRenewTarget(ms);
                                    }}
                                  >
                                    Renew
                                  </Button>
                                  {ms.status !== "CANCELLED" && (
                                    <>
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => {
                                          setExtraDays("7");
                                          setExtendNotes("");
                                          setExtendTarget(ms);
                                        }}
                                      >
                                        Extend
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => {
                                          setCancelReason("");
                                          setCancelTarget(ms);
                                        }}
                                      >
                                        Cancel
                                      </Button>
                                    </>
                                  )}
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
          )}

          {activeTab === "payments" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Payment Ledger</CardTitle>
              </CardHeader>
              <CardContent>
                {payments.length === 0 ? (
                  <EmptyState
                    title="No payment transactions"
                    description="Manual fee payments, instalments, and refunds appear here."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead className="border-b border-border font-mono text-[11px] uppercase text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-4">Receipt / Type</th>
                          <th className="py-2 pr-4">Date</th>
                          <th className="py-2 pr-4">Method</th>
                          <th className="py-2 pr-4">Recorded By</th>
                          <th className="py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {payments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-3 pr-4">
                              <p className="font-mono text-xs text-foreground">
                                {p.receiptNumber ?? "LEDGER"}
                              </p>
                              <StatusBadge status={p.recordType} />
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                              {formatDateTimeIST(p.paymentDate)}
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs text-foreground">
                              {p.paymentMethod}
                              {p.transactionReference ? ` (${p.transactionReference})` : ""}
                            </td>
                            <td className="py-3 pr-4 text-xs text-muted-foreground">
                              {p.recordedBy?.name ?? "System"}
                              {p.reason ? ` • ${p.reason}` : ""}
                            </td>
                            <td className="wg-tabular py-3 text-right font-mono font-semibold text-foreground">
                              {formatINR(p.signedDelta)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {activeTab === "attendance" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Recent Attendance</CardTitle>
              </CardHeader>
              <CardContent>
                {attendance.length === 0 ? (
                  <EmptyState
                    title="No attendance logs yet"
                    description="Member check-ins recorded from the Attendance desk appear here."
                  />
                ) : (
                  <div className="divide-y divide-border">
                    {attendance.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div>
                          <p className="font-mono text-xs font-medium text-foreground">
                            {rec.dateKey} • In {formatTimeIST(rec.checkInAt)}
                            {rec.checkOutAt ? ` • Out ${formatTimeIST(rec.checkOutAt)}` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Source: {rec.source} • Marked by {rec.markedBy?.name ?? "Staff"}
                          </p>
                        </div>
                        <StatusBadge status={rec.status} />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Edit Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Member Profile">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="em-name">Full Name</Label>
              <Input id="em-name" required value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-phone">Phone</Label>
              <Input id="em-phone" required value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-email">Email</Label>
              <Input id="em-email" type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-age">Age</Label>
              <Input id="em-age" type="number" min={10} max={110} value={editAge} onChange={(e) => setEditAge(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-gender">Gender</Label>
              <Select id="em-gender" value={editGender} onChange={(e) => setEditGender(e.target.value as Gender | "")}>
                <option value="">Not specified</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
                <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="em-addr">Address</Label>
            <Input id="em-addr" value={editAddress} onChange={(e) => setEditAddress(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="em-notes">Internal Notes</Label>
            <Textarea id="em-notes" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving..." : "Save Changes"}</Button>
          </div>
        </form>
      </Modal>

      {/* Assign or Renew Membership Modal */}
      <Modal
        open={assignOpen || renewTarget !== null}
        onClose={() => {
          setAssignOpen(false);
          setRenewTarget(null);
        }}
        title={renewTarget ? "Renew Membership" : "Assign Membership Plan"}
        description={
          renewTarget
            ? "Creates a new membership cycle while preserving previous history."
            : "Select a plan and optional verified initial fee payment."
        }
      >
        <form
          onSubmit={renewTarget ? handleRenewMembership : handleAssignMembership}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="am-plan">Membership Plan *</Label>
            <Select
              id="am-plan"
              required
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.duration} {p.durationUnit.toLowerCase()}) — {formatINR(p.price)}
                  {p.joiningFee > 0 ? ` + ${formatINR(p.joiningFee)} joining` : ""}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="am-start">Start Date (IST)</Label>
              <Input
                id="am-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="am-discount">Discount (INR)</Label>
              <Input
                id="am-discount"
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </div>
          </div>

          {chosenPlan && (
            <div className="rounded-md border border-border bg-secondary/50 px-4 py-2.5 text-sm">
              Final Payable: <strong className="wg-tabular">{formatINR(payablePreview)}</strong>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="am-paid">Initial Verified Payment (INR)</Label>
              <Input
                id="am-paid"
                type="number"
                min={0}
                max={payablePreview || undefined}
                value={initialPaid}
                onChange={(e) => setInitialPaid(e.target.value)}
                placeholder="0 for unpaid / pay later"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="am-method">Payment Method</Label>
              <Select
                id="am-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="am-tx">Transaction Reference (Optional)</Label>
            <Input
              id="am-tx"
              value={txRef}
              onChange={(e) => setTxRef(e.target.value)}
              placeholder="UPI ref / bank ref"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="am-notes">Notes</Label>
            <Input id="am-notes" value={msNotes} onChange={(e) => setMsNotes(e.target.value)} />
          </div>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setAssignOpen(false);
                setRenewTarget(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy || plans.length === 0}>
              {busy ? "Processing..." : renewTarget ? "Confirm Renewal" : "Assign Membership"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        title="Record Manual Payment"
        description="Verify physical cash or UPI transfer before recording."
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rp-ms">Apply to Membership (Optional)</Label>
            <Select
              id="rp-ms"
              value={paymentMembershipId}
              onChange={(e) => setPaymentMembershipId(e.target.value)}
            >
              <option value="">General fee / standalone payment</option>
              {memberships
                .filter((m) => m.status !== "CANCELLED")
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.plan.name} ({m.startDateKey}) — Due {formatINR(m.balanceDue)}
                  </option>
                ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rp-amt">Paid Amount (INR) *</Label>
              <Input
                id="rp-amt"
                type="number"
                min={1}
                step="0.01"
                required
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rp-method">Payment Method</Label>
              <Select
                id="rp-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rp-tx">Transaction Reference</Label>
            <Input
              id="rp-tx"
              value={paymentTxRef}
              onChange={(e) => setPaymentTxRef(e.target.value)}
              placeholder="Optional UPI / receipt ref"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rp-notes">Notes</Label>
            <Input id="rp-notes" value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setPaymentOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>{busy ? "Recording..." : "Save Payment"}</Button>
          </div>
        </form>
      </Modal>

      {/* Suspend Modal */}
      <Modal
        open={suspendOpen}
        onClose={() => setSuspendOpen(false)}
        title="Suspend Member"
        description="Suspended members cannot be checked in until reactivated."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSuspend} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="sp-reason">Reason for Suspension *</Label>
            <Textarea
              id="sp-reason"
              required
              minLength={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setSuspendOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>Confirm Suspension</Button>
          </div>
        </form>
      </Modal>

      {/* Extend Modal */}
      <Modal
        open={extendTarget !== null}
        onClose={() => setExtendTarget(null)}
        title="Extend Membership"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleExtend} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ext-days">Extra Days *</Label>
            <Input
              id="ext-days"
              type="number"
              min={1}
              max={365}
              required
              value={extraDays}
              onChange={(e) => setExtraDays(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ext-notes">Reason / Notes</Label>
            <Input id="ext-notes" value={extendNotes} onChange={(e) => setExtendNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setExtendTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>Extend End Date</Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Membership Modal */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="Cancel Membership"
        description="Payment history will be preserved cleanly for audit purposes."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCancelMembership} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cm-reason">Cancellation Reason *</Label>
            <Textarea
              id="cm-reason"
              required
              minLength={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setCancelTarget(null)}>Close</Button>
            <Button type="submit" variant="primary" disabled={busy}>Confirm Cancellation</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmReactivate}
        onClose={() => setConfirmReactivate(false)}
        onConfirm={handleReactivate}
        title="Reactivate Member"
        message={`Restore active gym access status for ${member?.fullName ?? "this member"}?`}
        confirmLabel="Reactivate"
        busy={busy}
      />

      <ConfirmDialog
        open={confirmArchive}
        onClose={() => setConfirmArchive(false)}
        onConfirm={handleArchive}
        title="Archive Member"
        message={`Archive ${member?.fullName ?? "this member"}? They will be hidden from the active directory, while all historical memberships, payments, and attendance logs remain preserved.`}
        confirmLabel="Archive Member"
        busy={busy}
      />

      <Modal
        open={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        title={member?.hasKioskPin ? "Reset Member Kiosk PIN" : "Set Member Kiosk PIN"}
        description="Assign an individual 4–6 digit PIN for the offline attendance tablet. Share it privately with the member; only a salted PBKDF2 hash is stored."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveKioskPin} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="mk-pin">Kiosk PIN (4–6 Numeric Digits) *</Label>
            <div className="flex gap-2">
              <Input
                id="mk-pin"
                required
                pattern="\d{4,6}"
                inputMode="numeric"
                maxLength={6}
                value={kioskPinInput}
                onChange={(e) => setKioskPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="e.g. 482910"
                className="font-mono tracking-widest"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  const arr = new Uint32Array(1);
                  crypto.getRandomValues(arr);
                  setKioskPinInput(String(100000 + (arr[0] % 900000)));
                }}
              >
                Generate 6-Digit
              </Button>
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setPinModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy || kioskPinInput.length < 4}>
              {busy ? "Saving PIN..." : "Save Kiosk PIN"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
