import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Edit, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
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
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/api";
import { formatINR, todayDateKeyIST } from "@/lib/format";
import {
  assignMembershipApi,
  cancelMembershipApi,
  createPlanApi,
  extendMembershipApi,
  fetchMembers,
  fetchMemberships,
  fetchPlans,
  renewMembershipApi,
  updatePlanApi,
  updatePlanStatusApi,
} from "@/lib/gymApi";
import type {
  DurationUnit,
  GymMember,
  GymMembership,
  MembershipPlan,
  PaginationMeta,
  PaymentMethod,
  PlanType,
} from "@/types/gym";

type TabView = "plans" | "subscriptions";

function makeIdempotencyKey() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `ms-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function PlansPage() {
  const { user, hasPermission } = useAuth();
  const { pushToast } = useToast();

  const isOwner = user?.role === "OWNER";
  const canManageSubscriptions = hasPermission("MANAGE_MEMBERSHIPS");

  const [tab, setTab] = useState<TabView>("plans");
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [memberships, setMemberships] = useState<GymMembership[]>([]);
  const [memberOptions, setMemberOptions] = useState<GymMember[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });

  const [msStatusFilter, setMsStatusFilter] = useState("");
  const [balanceDueOnly, setBalanceDueOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Plan modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<MembershipPlan | null>(null);
  const [planName, setPlanName] = useState("");
  const [planType, setPlanType] = useState<PlanType>("MONTHLY");
  const [duration, setDuration] = useState("1");
  const [durationUnit, setDurationUnit] = useState<DurationUnit>("MONTHS");
  const [price, setPrice] = useState("");
  const [joiningFee, setJoiningFee] = useState("0");
  const [description, setDescription] = useState("");

  // Subscription modals
  const [assignOpen, setAssignOpen] = useState(false);
  const [renewTarget, setRenewTarget] = useState<GymMembership | null>(null);
  const [extendTarget, setExtendTarget] = useState<GymMembership | null>(null);
  const [cancelTarget, setCancelTarget] = useState<GymMembership | null>(null);

  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [startDate, setStartDate] = useState(todayDateKeyIST());
  const [discount, setDiscount] = useState("0");
  const [initialPaid, setInitialPaid] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [txRef, setTxRef] = useState("");
  const [msNotes, setMsNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);

  const [extraDays, setExtraDays] = useState("7");
  const [extendNotes, setExtendNotes] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planItems, msRes] = await Promise.all([
        fetchPlans(false),
        fetchMemberships({
          status: msStatusFilter || undefined,
          balanceDueOnly: balanceDueOnly || undefined,
          page,
          limit: 15,
        }),
      ]);
      setPlans(planItems);
      setMemberships(msRes.items);
      setPagination(msRes.pagination);
    } catch (err: unknown) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load plans & memberships.",
      );
    } finally {
      setLoading(false);
    }
  }, [msStatusFilter, balanceDueOnly, page]);

  useEffect(() => {
    setPage(1);
  }, [msStatusFilter, balanceDueOnly]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function openAssignModal() {
    setBusy(true);
    try {
      const mRes = await fetchMembers({ archived: "false", limit: 100 });
      setMemberOptions(mRes.items);
      const activePlan = plans.find((p) => p.isActive);
      setSelectedMemberId(mRes.items[0]?.id ?? "");
      setSelectedPlanId(activePlan?.id ?? "");
      setStartDate(todayDateKeyIST());
      setDiscount("0");
      setInitialPaid("");
      setTxRef("");
      setMsNotes("");
      setIdempotencyKey(makeIdempotencyKey());
      setAssignOpen(true);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Could not load members.", "error");
    } finally {
      setBusy(false);
    }
  }

  function openPlanModal(existing?: MembershipPlan) {
    if (existing) {
      setEditingPlan(existing);
      setPlanName(existing.name);
      setPlanType(existing.planType);
      setDuration(String(existing.duration));
      setDurationUnit(existing.durationUnit);
      setPrice(String(existing.price));
      setJoiningFee(String(existing.joiningFee));
      setDescription(existing.description);
    } else {
      setEditingPlan(null);
      setPlanName("");
      setPlanType("MONTHLY");
      setDuration("1");
      setDurationUnit("MONTHS");
      setPrice("");
      setJoiningFee("0");
      setDescription("");
    }
    setPlanModalOpen(true);
  }

  async function handleSavePlan(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: planName.trim(),
        planType,
        duration: Number(duration),
        durationUnit,
        price: Number(price),
        joiningFee: Number(joiningFee) || 0,
        description: description.trim(),
      };
      if (editingPlan) {
        await updatePlanApi(editingPlan.id, payload);
        pushToast("Membership plan updated.", "success");
      } else {
        await createPlanApi(payload);
        pushToast("Membership plan created.", "success");
      }
      setPlanModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to save plan.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePlanStatus(plan: MembershipPlan) {
    setBusy(true);
    try {
      await updatePlanStatusApi(plan.id, !plan.isActive);
      pushToast(`${plan.name} ${plan.isActive ? "deactivated" : "activated"}.`, "success");
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to update status.", "error");
    } finally {
      setBusy(false);
    }
  }

  const activePlans = plans.filter((p) => p.isActive);
  const chosenPlan = plans.find((p) => p.id === selectedPlanId);
  const payablePreview = chosenPlan
    ? Math.max(0, chosenPlan.price + chosenPlan.joiningFee - (Number(discount) || 0))
    : 0;

  async function handleAssignOrRenew(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const paymentFields =
        initialPaid !== "" && Number(initialPaid) > 0
          ? {
              initialPaidAmount: Number(initialPaid),
              paymentMethod: payMethod,
              ...(txRef.trim() ? { transactionReference: txRef.trim() } : {}),
            }
          : {};

      if (renewTarget) {
        await renewMembershipApi(renewTarget.id, {
          ...(selectedPlanId ? { planId: selectedPlanId } : {}),
          ...(startDate ? { startDate } : {}),
          discount: Number(discount) || 0,
          ...paymentFields,
          idempotencyKey,
          ...(msNotes.trim() ? { notes: msNotes.trim() } : {}),
        });
        pushToast("Membership renewed; old cycle preserved.", "success");
        setRenewTarget(null);
      } else {
        await assignMembershipApi({
          memberId: selectedMemberId,
          planId: selectedPlanId,
          startDate,
          discount: Number(discount) || 0,
          ...paymentFields,
          idempotencyKey,
          ...(msNotes.trim() ? { notes: msNotes.trim() } : {}),
        });
        pushToast("Membership assigned.", "success");
        setAssignOpen(false);
      }
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Action failed.", "error");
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
      pushToast("Membership extended.", "success");
      setExtendTarget(null);
      await loadData();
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
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Cancellation failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Plans & Subscriptions
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Membership Plans
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {canManageSubscriptions && (
            <Button variant="secondary" onClick={openAssignModal} disabled={busy}>
              <Plus className="h-4 w-4" /> Assign Membership
            </Button>
          )}
          {isOwner && (
            <Button variant="primary" onClick={() => openPlanModal()}>
              <Plus className="h-4 w-4" /> Create Plan
            </Button>
          )}
        </div>
      </div>

      <div className="flex gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => setTab("plans")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "plans"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Plans Catalog ({plans.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("subscriptions")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "subscriptions"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Subscriptions & Expiries ({pagination.total})
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : tab === "plans" ? (
        plans.length === 0 ? (
          <EmptyState
            title="No membership plans configured"
            description="Owners can create Monthly, Quarterly, Half-Yearly, Yearly, or Custom duration plans."
            action={
              isOwner ? (
                <Button variant="primary" onClick={() => openPlanModal()}>
                  Create First Plan
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => (
              <Card key={plan.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                      {plan.planType.replace(/_/g, " ")}
                    </p>
                    <CardTitle className="mt-1 text-lg">{plan.name}</CardTitle>
                  </div>
                  <StatusBadge status={plan.isActive ? "ACTIVE" : "INACTIVE"} />
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-baseline justify-between border-y border-border py-3">
                    <span className="wg-tabular text-2xl font-semibold text-foreground">
                      {formatINR(plan.price)}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {plan.duration} {plan.durationUnit.toLowerCase()}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Joining Fee:{" "}
                    <span className="font-mono text-foreground">
                      {formatINR(plan.joiningFee)}
                    </span>
                  </p>
                  {plan.description && (
                    <p className="text-sm text-muted-foreground">{plan.description}</p>
                  )}
                  {isOwner && (
                    <div className="flex gap-2 pt-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openPlanModal(plan)}
                      >
                        <Edit className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleTogglePlanStatus(plan)}
                      >
                        {plan.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select
              aria-label="Filter membership status"
              className="w-56"
              value={msStatusFilter}
              onChange={(e) => setMsStatusFilter(e.target.value)}
            >
              <option value="">All subscriptions</option>
              <option value="ACTIVE">Active</option>
              <option value="EXPIRING_SOON">Expiring Soon</option>
              <option value="EXPIRED">Expired</option>
              <option value="UPCOMING">Upcoming</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>

            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-sm text-foreground">
              <input
                type="checkbox"
                checked={balanceDueOnly}
                onChange={(e) => setBalanceDueOnly(e.target.checked)}
              />
              <span>Outstanding Balance Only</span>
            </label>
          </div>

          {memberships.length === 0 ? (
            <EmptyState
              title="No subscriptions found"
              description="Try changing your filters or assign a plan to a member."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-border bg-secondary/50 font-mono text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Start → End (IST)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Paid / Final</th>
                    <th className="px-4 py-3 text-right">Due</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {memberships.map((ms) => {
                    const memberLink = ms.member.id ?? ms.member._id ?? "";
                    return (
                      <tr key={ms.id} className="hover:bg-secondary/30">
                        <td className="px-4 py-3">
                          <Link
                            to={`/members/${memberLink}`}
                            className="font-medium text-foreground hover:underline"
                          >
                            {ms.member.fullName}
                          </Link>
                          <div className="font-mono text-xs text-muted-foreground">
                            {ms.member.memberId} • {ms.member.phone}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">{ms.plan.name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {ms.startDateKey} → {ms.endDateKey}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={ms.status} />
                        </td>
                        <td className="wg-tabular px-4 py-3 text-right font-mono text-xs">
                          {formatINR(ms.amountPaid)} / {formatINR(ms.finalAmount)}
                        </td>
                        <td className="wg-tabular px-4 py-3 text-right font-mono text-xs">
                          {ms.balanceDue > 0 ? (
                            <span className="text-destructive">{formatINR(ms.balanceDue)}</span>
                          ) : (
                            "₹0.00"
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canManageSubscriptions && (
                            <div className="flex justify-end gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setSelectedPlanId(ms.plan.id ?? ms.plan._id ?? activePlans[0]?.id ?? "");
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <PaginationBar pagination={pagination} onPageChange={setPage} />
        </div>
      )}

      {/* Create / Edit Plan Modal (Owner) */}
      <Modal
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={editingPlan ? "Edit Membership Plan" : "Create Membership Plan"}
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pl-name">Plan Name *</Label>
              <Input
                id="pl-name"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="e.g. Warrior Quarterly"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pl-type">Plan Type *</Label>
              <Select
                id="pl-type"
                value={planType}
                onChange={(e) => setPlanType(e.target.value as PlanType)}
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="HALF_YEARLY">Half-Yearly</option>
                <option value="YEARLY">Yearly</option>
                <option value="CUSTOM">Custom Duration</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pl-dur">Duration Value *</Label>
              <Input
                id="pl-dur"
                type="number"
                min={1}
                required
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pl-unit">Duration Unit *</Label>
              <Select
                id="pl-unit"
                value={durationUnit}
                onChange={(e) => setDurationUnit(e.target.value as DurationUnit)}
              >
                <option value="DAYS">Days</option>
                <option value="WEEKS">Weeks</option>
                <option value="MONTHS">Months</option>
                <option value="YEARS">Years</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pl-price">Plan Price (INR) *</Label>
              <Input
                id="pl-price"
                type="number"
                min={0}
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pl-jfee">Optional Joining Fee (INR)</Label>
              <Input
                id="pl-jfee"
                type="number"
                min={0}
                value={joiningFee}
                onChange={(e) => setJoiningFee(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pl-desc">Description</Label>
            <Textarea
              id="pl-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Included gym access, personal check-in notes..."
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setPlanModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Saving..." : editingPlan ? "Save Plan" : "Create Plan"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assign / Renew Modal */}
      <Modal
        open={assignOpen || renewTarget !== null}
        onClose={() => {
          setAssignOpen(false);
          setRenewTarget(null);
        }}
        title={renewTarget ? "Renew Membership" : "Assign Membership"}
      >
        <form onSubmit={handleAssignOrRenew} className="space-y-4">
          {!renewTarget && (
            <div className="space-y-1.5">
              <Label htmlFor="as-member">Member *</Label>
              <Select
                id="as-member"
                required
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
              >
                {memberOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberId} • {m.phone})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="as-plan">Membership Plan *</Label>
            <Select
              id="as-plan"
              required
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
            >
              {activePlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatINR(p.price)}
                  {p.joiningFee > 0 ? ` + ${formatINR(p.joiningFee)} joining` : ""}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="as-start">Start Date (IST)</Label>
              <Input
                id="as-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="as-disc">Discount (INR)</Label>
              <Input
                id="as-disc"
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </div>
          </div>

          {chosenPlan && (
            <div className="rounded-md border border-border bg-secondary/50 px-4 py-2 text-sm">
              Final Payable: <strong className="wg-tabular">{formatINR(payablePreview)}</strong>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="as-paid">Initial Payment (INR)</Label>
              <Input
                id="as-paid"
                type="number"
                min={0}
                max={payablePreview || undefined}
                value={initialPaid}
                onChange={(e) => setInitialPaid(e.target.value)}
                placeholder="0 for pay later"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="as-method">Payment Method</Label>
              <Select
                id="as-method"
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
            <Label htmlFor="as-tx">Transaction Reference</Label>
            <Input id="as-tx" value={txRef} onChange={(e) => setTxRef(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="as-notes">Notes</Label>
            <Input id="as-notes" value={msNotes} onChange={(e) => setMsNotes(e.target.value)} />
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
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Processing..." : renewTarget ? "Confirm Renewal" : "Assign Plan"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={extendTarget !== null}
        onClose={() => setExtendTarget(null)}
        title="Extend Membership"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleExtend} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="p-ext-days">Extra Days *</Label>
            <Input
              id="p-ext-days"
              type="number"
              min={1}
              max={365}
              required
              value={extraDays}
              onChange={(e) => setExtraDays(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-ext-notes">Notes</Label>
            <Input
              id="p-ext-notes"
              value={extendNotes}
              onChange={(e) => setExtendNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setExtendTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>Confirm Extension</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="Cancel Membership"
        description="Financial ledger records remain untouched."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCancelMembership} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="p-cancel-reason">Cancellation Reason *</Label>
            <Textarea
              id="p-cancel-reason"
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
    </div>
  );
}
