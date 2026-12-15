import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Plus, Printer, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { useDebounce } from "@/hooks/useDebounce";
import { ApiClientError } from "@/lib/api";
import { formatDateTimeIST, formatINR } from "@/lib/format";
import {
  correctPaymentApi,
  fetchMembers,
  fetchMemberships,
  fetchOutstandingBalancesApi,
  fetchPaymentReceiptApi,
  fetchPaymentsApi,
  recordPaymentApi,
  refundPaymentApi,
} from "@/lib/gymApi";
import type {
  GymMember,
  GymMembership,
  GymSettingsData,
  PaginationMeta,
  PaymentMethod,
  PaymentRecord,
} from "@/types/gym";

type PayTab = "ledger" | "outstanding";

function makeIdempotencyKey() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function PaymentsPage() {
  const { user, hasPermission } = useAuth();
  const { pushToast } = useToast();

  const isOwner = user?.role === "OWNER";
  const canRecord = hasPermission("RECORD_PAYMENTS");

  const [tab, setTab] = useState<PayTab>("ledger");

  // Ledger state
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [methodFilter, setMethodFilter] = useState("");
  const [recordTypeFilter, setRecordTypeFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [summary, setSummary] = useState({
    filteredNetTotal: 0,
    todayCollection: 0,
    monthlyCollection: 0,
  });
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  // Outstanding balances state
  const [outPage, setOutPage] = useState(1);
  const [totalOutstanding, setTotalOutstanding] = useState(0);
  const [outstandingItems, setOutstandingItems] = useState<GymMembership[]>([]);
  const [outPagination, setOutPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Record payment modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [memberOptions, setMemberOptions] = useState<GymMember[]>([]);
  const [memberMemberships, setMemberMemberships] = useState<GymMembership[]>([]);
  const [payMemberId, setPayMemberId] = useState("");
  const [payMembershipId, setPayMembershipId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [payTxRef, setPayTxRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);

  // Receipt modal
  const [receiptData, setReceiptData] = useState<{
    receipt: PaymentRecord;
    gym: GymSettingsData;
  } | null>(null);

  // Correction modal (Owner)
  const [correctTarget, setCorrectTarget] = useState<PaymentRecord | null>(null);
  const [correctedAmount, setCorrectedAmount] = useState("");
  const [correctedMethod, setCorrectedMethod] = useState<PaymentMethod>("CASH");
  const [correctionReason, setCorrectionReason] = useState("");

  // Refund modal (Owner)
  const [refundTarget, setRefundTarget] = useState<PaymentRecord | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>("CASH");
  const [refundReason, setRefundReason] = useState("");
  const [refundTxRef, setRefundTxRef] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === "ledger") {
        const res = await fetchPaymentsApi({
          search: debouncedSearch.trim() || undefined,
          method: methodFilter || undefined,
          recordType: recordTypeFilter || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          page,
          limit: 20,
        });
        setPayments(res.items);
        setSummary(res.summary);
        setPagination(res.pagination);
      } else {
        const res = await fetchOutstandingBalancesApi(outPage, 20);
        setTotalOutstanding(res.totalOutstanding);
        setOutstandingItems(res.items);
        setOutPagination(res.pagination);
      }
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load payments.");
    } finally {
      setLoading(false);
    }
  }, [tab, debouncedSearch, methodFilter, recordTypeFilter, fromDate, toDate, page, outPage]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, methodFilter, recordTypeFilter, fromDate, toDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function loadMemberPlansForPayment(memberId: string, presetMembershipId?: string) {
    if (!memberId) {
      setMemberMemberships([]);
      return;
    }
    try {
      const res = await fetchMemberships({ memberId, limit: 25 });
      const activeOrOpen = res.items.filter((m) => m.status !== "CANCELLED");
      setMemberMemberships(activeOrOpen);
      if (presetMembershipId) {
        setPayMembershipId(presetMembershipId);
      } else {
        const withDue = activeOrOpen.find((m) => m.balanceDue > 0);
        setPayMembershipId(withDue?.id ?? "");
      }
    } catch {
      setMemberMemberships([]);
    }
  }

  async function openRecordPayment(preset?: {
    memberId: string;
    membershipId?: string;
    amount?: number;
  }) {
    setBusy(true);
    try {
      const mRes = await fetchMembers({ archived: "false", limit: 100 });
      setMemberOptions(mRes.items);
      const targetMemberId = preset?.memberId || mRes.items[0]?.id || "";
      setPayMemberId(targetMemberId);
      setPayAmount(preset?.amount ? String(preset.amount) : "");
      setPayMethod("CASH");
      setPayTxRef("");
      setPayNotes("");
      setIdempotencyKey(makeIdempotencyKey());
      await loadMemberPlansForPayment(targetMemberId, preset?.membershipId);
      setRecordOpen(true);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to prepare form.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payment = await recordPaymentApi({
        memberId: payMemberId,
        ...(payMembershipId ? { membershipId: payMembershipId } : {}),
        amount: Number(payAmount),
        paymentMethod: payMethod,
        ...(payTxRef.trim() ? { transactionReference: payTxRef.trim() } : {}),
        idempotencyKey,
        ...(payNotes.trim() ? { notes: payNotes.trim() } : {}),
      });
      pushToast(
        `Recorded ${formatINR(payment.amount)} (${payment.receiptNumber ?? "Receipt ready"})`,
        "success",
      );
      setRecordOpen(false);
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Payment failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleViewReceipt(id: string) {
    setBusy(true);
    try {
      const res = await fetchPaymentReceiptApi(id);
      setReceiptData(res);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Could not load receipt.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleCorrectPayment(e: FormEvent) {
    e.preventDefault();
    if (!correctTarget) return;
    setBusy(true);
    try {
      await correctPaymentApi(correctTarget.id, {
        correctedAmount: Number(correctedAmount),
        paymentMethod: correctedMethod,
        reason: correctionReason.trim(),
      });
      pushToast("Payment ledger correction recorded with audit log.", "success");
      setCorrectTarget(null);
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Correction failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleRefundPayment(e: FormEvent) {
    e.preventDefault();
    if (!refundTarget) return;
    setBusy(true);
    try {
      await refundPaymentApi(refundTarget.id, {
        amount: Number(refundAmount),
        paymentMethod: refundMethod,
        reason: refundReason.trim(),
        ...(refundTxRef.trim() ? { transactionReference: refundTxRef.trim() } : {}),
      });
      pushToast("Refund entry logged cleanly.", "success");
      setRefundTarget(null);
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Refund failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Manual Fee Verification & Ledger
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Payments & Fees
          </h1>
        </div>
        {canRecord && (
          <Button variant="primary" onClick={() => openRecordPayment()} disabled={busy}>
            <Plus className="h-4 w-4" /> Record Payment
          </Button>
        )}
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <p className="font-mono text-xs uppercase text-muted-foreground">Today Collection</p>
            <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
              {formatINR(summary.todayCollection)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="font-mono text-xs uppercase text-muted-foreground">Monthly Collection</p>
            <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
              {formatINR(summary.monthlyCollection)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="font-mono text-xs uppercase text-muted-foreground">
              {tab === "outstanding" ? "Total Outstanding Due" : "Filtered Net Total"}
            </p>
            <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
              {tab === "outstanding"
                ? formatINR(totalOutstanding)
                : formatINR(summary.filteredNetTotal)}
            </p>
          </CardContent>
        </Card>
      </section>

      <div className="flex gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => setTab("ledger")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "ledger"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Payment Ledger
        </button>
        <button
          type="button"
          onClick={() => setTab("outstanding")}
          className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-medium ${
            tab === "outstanding"
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Outstanding Fees
        </button>
      </div>

      {tab === "ledger" && (
        <Card>
          <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <Label htmlFor="p-search" className="text-xs">Search</Label>
              <Input
                id="p-search"
                placeholder="Receipt #, name, phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="p-method" className="text-xs">Method</Label>
              <Select
                id="p-method"
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
              >
                <option value="">All methods</option>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="p-type" className="text-xs">Entry Type</Label>
              <Select
                id="p-type"
                value={recordTypeFilter}
                onChange={(e) => setRecordTypeFilter(e.target.value)}
              >
                <option value="">All types</option>
                <option value="PAYMENT">Payments</option>
                <option value="CORRECTION">Corrections</option>
                <option value="REFUND">Refunds</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="p-from" className="text-xs">From (IST)</Label>
              <Input
                id="p-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="p-to" className="text-xs">To (IST)</Label>
              <Input
                id="p-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : tab === "ledger" ? (
        payments.length === 0 ? (
          <EmptyState
            title="No payment transactions found"
            description="Record verified Cash, UPI, or Bank Transfer payments manually."
          />
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-border bg-secondary/50 font-mono text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Receipt / Type</th>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Date (IST)</th>
                    <th className="px-4 py-3">Method & Ref</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {payments.map((p) => {
                    const memberIdLink = p.member._id ?? "";
                    return (
                      <tr key={p.id} className="hover:bg-secondary/30">
                        <td className="px-4 py-3">
                          <p className="font-mono text-xs font-medium text-foreground">
                            {p.receiptNumber ?? "LEDGER"}
                          </p>
                          <div className="mt-1 flex gap-1.5">
                            <StatusBadge status={p.recordType} />
                            {p.status !== "COMPLETED" && <StatusBadge status={p.status} />}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            to={`/members/${memberIdLink}`}
                            className="font-medium text-foreground hover:underline"
                          >
                            {p.member.fullName}
                          </Link>
                          <div className="font-mono text-xs text-muted-foreground">
                            {p.member.memberId}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {formatDateTimeIST(p.paymentDate)}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          <span className="font-mono text-foreground">{p.paymentMethod}</span>
                          {p.transactionReference ? ` • ${p.transactionReference}` : ""}
                          {p.reason ? <div>Reason: {p.reason}</div> : null}
                        </td>
                        <td className="wg-tabular px-4 py-3 text-right font-mono font-semibold text-foreground">
                          {formatINR(p.signedDelta)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleViewReceipt(p.id)}
                            >
                              <Printer className="h-3.5 w-3.5" /> Receipt
                            </Button>
                            {isOwner && p.recordType === "PAYMENT" && p.status !== "REFUNDED" && (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    setCorrectedAmount(String(p.amount));
                                    setCorrectedMethod(p.paymentMethod);
                                    setCorrectionReason("");
                                    setCorrectTarget(p);
                                  }}
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" /> Correct
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setRefundAmount(String(p.amount));
                                    setRefundMethod(p.paymentMethod);
                                    setRefundReason("");
                                    setRefundTxRef("");
                                    setRefundTarget(p);
                                  }}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" /> Refund
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={pagination} onPageChange={setPage} />
          </div>
        )
      ) : outstandingItems.length === 0 ? (
        <EmptyState
          title="All membership balances cleared"
          description="No unpaid or partial balances currently remain."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-border bg-secondary/50 font-mono text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Plan & Validity</th>
                  <th className="px-4 py-3 text-right">Final Payable</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {outstandingItems.map((ms) => {
                  const mId = ms.member.id ?? ms.member._id ?? "";
                  return (
                    <tr key={ms.id} className="hover:bg-secondary/30">
                      <td className="px-4 py-3">
                        <Link
                          to={`/members/${mId}`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {ms.member.fullName}
                        </Link>
                        <div className="font-mono text-xs text-muted-foreground">
                          {ms.member.memberId} • {ms.member.phone}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-foreground">{ms.plan.name}</p>
                        <p className="font-mono text-muted-foreground">
                          {ms.startDateKey} → {ms.endDateKey}
                        </p>
                      </td>
                      <td className="wg-tabular px-4 py-3 text-right font-mono text-xs">
                        {formatINR(ms.finalAmount)}
                      </td>
                      <td className="wg-tabular px-4 py-3 text-right font-mono text-xs">
                        {formatINR(ms.amountPaid)}
                      </td>
                      <td className="wg-tabular px-4 py-3 text-right font-mono text-xs font-semibold text-destructive">
                        {formatINR(ms.balanceDue)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canRecord && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              openRecordPayment({
                                memberId: mId,
                                membershipId: ms.id,
                                amount: ms.balanceDue,
                              })
                            }
                          >
                            Collect Balance
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar pagination={outPagination} onPageChange={setOutPage} />
        </div>
      )}

      {/* Record Payment Modal */}
      <Modal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        title="Record Manual Payment"
        description="Confirm Cash, UPI, or Bank Transfer verification before saving."
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rec-member">Member *</Label>
            <Select
              id="rec-member"
              required
              value={payMemberId}
              onChange={(e) => {
                setPayMemberId(e.target.value);
                void loadMemberPlansForPayment(e.target.value);
              }}
            >
              {memberOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberId} • {m.phone})
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rec-ms">Apply to Membership</Label>
            <Select
              id="rec-ms"
              value={payMembershipId}
              onChange={(e) => {
                setPayMembershipId(e.target.value);
                const found = memberMemberships.find((m) => m.id === e.target.value);
                if (found && found.balanceDue > 0) {
                  setPayAmount(String(found.balanceDue));
                }
              }}
            >
              <option value="">Standalone / general payment</option>
              {memberMemberships.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.plan.name} ({m.startDateKey}) — Due {formatINR(m.balanceDue)}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rec-amt">Amount (INR) *</Label>
              <Input
                id="rec-amt"
                type="number"
                min={1}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rec-method">Method</Label>
              <Select
                id="rec-method"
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
            <Label htmlFor="rec-tx">Transaction Reference</Label>
            <Input
              id="rec-tx"
              value={payTxRef}
              onChange={(e) => setPayTxRef(e.target.value)}
              placeholder="Optional UPI / bank reference"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rec-notes">Notes</Label>
            <Input
              id="rec-notes"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setRecordOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Recording..." : "Save Verified Payment"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Printable Receipt Modal */}
      <Modal
        open={receiptData !== null}
        onClose={() => setReceiptData(null)}
        title="Payment Receipt"
      >
        {receiptData && (
          <div className="space-y-5">
            <div className="print-receipt rounded-md border border-border bg-secondary/30 p-5 text-sm">
              <div className="flex items-start justify-between border-b border-border pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">
                    {receiptData.gym.gymName}
                  </h2>
                  <p className="text-xs text-muted-foreground">{receiptData.gym.address}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {receiptData.gym.contactPhone}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-xs uppercase text-muted-foreground">Receipt</p>
                  <p className="font-mono font-semibold text-foreground">
                    {receiptData.receipt.receiptNumber ?? "LEDGER"}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {formatDateTimeIST(receiptData.receipt.paymentDate)}
                  </p>
                </div>
              </div>

              <div className="my-4 grid gap-2 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground">Member</p>
                  <p className="font-medium text-foreground">
                    {receiptData.receipt.member.fullName} ({receiptData.receipt.member.memberId})
                  </p>
                  <p className="font-mono text-muted-foreground">
                    {receiptData.receipt.member.phone}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Payment Info</p>
                  <p className="font-mono font-medium text-foreground">
                    {receiptData.receipt.paymentMethod} • {receiptData.receipt.recordType}
                  </p>
                  {receiptData.receipt.transactionReference && (
                    <p className="font-mono text-muted-foreground">
                      Ref: {receiptData.receipt.transactionReference}
                    </p>
                  )}
                </div>
              </div>

              {receiptData.receipt.membership && (
                <div className="mb-4 rounded border border-border px-3 py-2 text-xs">
                  Plan:{" "}
                  <strong>{receiptData.receipt.membership.plan?.name ?? "Membership"}</strong> (
                  {receiptData.receipt.membership.startDateKey} →{" "}
                  {receiptData.receipt.membership.endDateKey})
                </div>
              )}

              <div className="space-y-1 border-t border-border pt-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount Recorded</span>
                  <strong className="wg-tabular font-mono">
                    {formatINR(receiptData.receipt.signedDelta)}
                  </strong>
                </div>
                {receiptData.receipt.balanceAfter !== undefined && (
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Balance After Entry</span>
                    <span className="wg-tabular font-mono">
                      {formatINR(receiptData.receipt.balanceAfter)}
                    </span>
                  </div>
                )}
              </div>

              <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
                {receiptData.gym.receiptFooterNote} • Recorded by{" "}
                {receiptData.receipt.recordedBy?.name ?? "Staff"}
              </p>
            </div>

            <div className="no-print flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setReceiptData(null)}>
                Close
              </Button>
              <Button variant="primary" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print Receipt
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Owner Correction Modal */}
      <Modal
        open={correctTarget !== null}
        onClose={() => setCorrectTarget(null)}
        title="Correct Payment Entry"
        description="Original transaction stays immutable; an audited adjustment entry will be recorded."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCorrectPayment} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cor-amt">Corrected Verified Amount (INR) *</Label>
            <Input
              id="cor-amt"
              type="number"
              min={0}
              step="0.01"
              required
              value={correctedAmount}
              onChange={(e) => setCorrectedAmount(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cor-method">Payment Method</Label>
            <Select
              id="cor-method"
              value={correctedMethod}
              onChange={(e) => setCorrectedMethod(e.target.value as PaymentMethod)}
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="OTHER">Other</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cor-reason">Correction Reason (Audited) *</Label>
            <Textarea
              id="cor-reason"
              required
              minLength={3}
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setCorrectTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              Save Correction
            </Button>
          </div>
        </form>
      </Modal>

      {/* Owner Refund Modal */}
      <Modal
        open={refundTarget !== null}
        onClose={() => setRefundTarget(null)}
        title="Record Refund"
        description="Refunds append a negative ledger entry with mandatory audit trail."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRefundPayment} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ref-amt">Refund Amount (INR) *</Label>
            <Input
              id="ref-amt"
              type="number"
              min={1}
              max={refundTarget?.amount}
              step="0.01"
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ref-method">Refund Method</Label>
            <Select
              id="ref-method"
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="OTHER">Other</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ref-tx">Transaction Reference</Label>
            <Input
              id="ref-tx"
              value={refundTxRef}
              onChange={(e) => setRefundTxRef(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ref-reason">Refund Reason (Audited) *</Label>
            <Textarea
              id="ref-reason"
              required
              minLength={3}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              Confirm Refund
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
