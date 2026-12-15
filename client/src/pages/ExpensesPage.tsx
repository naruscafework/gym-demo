import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Edit, Plus } from "lucide-react";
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
} from "@/components/shared/States";
import { useAuth } from "@/context/AuthContext";
import { useDebounce } from "@/hooks/useDebounce";
import { ApiClientError } from "@/lib/api";
import { formatINR, todayDateKeyIST } from "@/lib/format";
import { createExpenseApi, fetchExpensesApi, updateExpenseApi } from "@/lib/gymApi";
import type {
  ExpenseCategory,
  ExpenseRecord,
  PaginationMeta,
  PaymentMethod,
} from "@/types/gym";

const CATEGORIES: ExpenseCategory[] = [
  "RENT",
  "ELECTRICITY",
  "EQUIPMENT",
  "MAINTENANCE",
  "STAFF_SALARY",
  "CLEANING",
  "OTHER",
];

export function ExpensesPage() {
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();
  const canRecord = hasPermission("RECORD_EXPENSES");

  const [categoryFilter, setCategoryFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [page, setPage] = useState(1);

  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [summary, setSummary] = useState({
    filteredTotal: 0,
    todayExpenses: 0,
    monthlyExpenses: 0,
  });
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("MAINTENANCE");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayDateKeyIST());
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [description, setDescription] = useState("");
  const [receiptRef, setReceiptRef] = useState("");

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchExpensesApi({
        category: categoryFilter || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        search: debouncedSearch.trim() || undefined,
        page,
        limit: 20,
      });
      setExpenses(res.items);
      setSummary(res.summary);
      setPagination(res.pagination);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load expenses.");
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, fromDate, toDate, debouncedSearch, page]);

  useEffect(() => {
    setPage(1);
  }, [categoryFilter, fromDate, toDate, debouncedSearch]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  function openModal(existing?: ExpenseRecord) {
    if (existing) {
      setEditing(existing);
      setTitle(existing.title);
      setCategory(existing.category);
      setAmount(String(existing.amount));
      setDate(existing.dateKey);
      setMethod(existing.paymentMethod);
      setDescription(existing.description);
      setReceiptRef(existing.receiptAttachment?.reference ?? "");
    } else {
      setEditing(null);
      setTitle("");
      setCategory("MAINTENANCE");
      setAmount("");
      setDate(todayDateKeyIST());
      setMethod("CASH");
      setDescription("");
      setReceiptRef("");
    }
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (editing) {
        await updateExpenseApi(editing.id, {
          title: title.trim(),
          category,
          amount: Number(amount),
          date,
          paymentMethod: method,
          description: description.trim(),
        });
        pushToast("Expense updated with audit log.", "success");
      } else {
        await createExpenseApi({
          title: title.trim(),
          category,
          amount: Number(amount),
          date,
          paymentMethod: method,
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(receiptRef.trim() ? { receiptAttachment: { reference: receiptRef.trim() } } : {}),
        });
        pushToast("Expense recorded.", "success");
      }
      setModalOpen(false);
      await loadExpenses();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Failed to save expense.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Operating Costs & Bills
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Expenses
          </h1>
        </div>
        {canRecord && (
          <Button variant="primary" onClick={() => openModal()}>
            <Plus className="h-4 w-4" /> Add Expense
          </Button>
        )}
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <p className="font-mono text-xs uppercase text-muted-foreground">Today Expenses</p>
            <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
              {formatINR(summary.todayExpenses)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="font-mono text-xs uppercase text-muted-foreground">Monthly Expenses</p>
            <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
              {formatINR(summary.monthlyExpenses)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="font-mono text-xs uppercase text-muted-foreground">Filtered Total</p>
            <p className="wg-tabular mt-2 text-2xl font-semibold text-foreground">
              {formatINR(summary.filteredTotal)}
            </p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="ex-search" className="text-xs">Search</Label>
            <Input
              id="ex-search"
              placeholder="Title or notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="ex-cat" className="text-xs">Category</Label>
            <Select
              id="ex-cat"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="ex-from" className="text-xs">From (IST)</Label>
            <Input
              id="ex-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="ex-to" className="text-xs">To (IST)</Label>
            <Input
              id="ex-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadExpenses} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : expenses.length === 0 ? (
        <EmptyState
          title="No expense records found"
          description="Record gym rent, electricity, equipment upkeep, salaries, or cleaning costs."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-border bg-secondary/50 font-mono text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Date (IST)</th>
                  <th className="px-4 py-3">Expense Title</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Method & Ref</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-secondary/30">
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {exp.dateKey}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{exp.title}</p>
                      {exp.description && (
                        <p className="text-xs text-muted-foreground">{exp.description}</p>
                      )}
                      <p className="font-mono text-[11px] text-muted-foreground">
                        By {exp.recordedBy?.name ?? "Staff"}
                        {exp.editedBy ? ` • Edited by ${exp.editedBy.name}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-foreground">
                      {exp.category.replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {exp.paymentMethod}
                      {exp.receiptAttachment?.reference
                        ? ` (${exp.receiptAttachment.reference})`
                        : ""}
                    </td>
                    <td className="wg-tabular px-4 py-3 text-right font-mono font-semibold text-foreground">
                      {formatINR(exp.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canRecord && (
                        <Button variant="secondary" size="sm" onClick={() => openModal(exp)}>
                          <Edit className="h-3.5 w-3.5" /> Edit
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar pagination={pagination} onPageChange={setPage} />
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Expense" : "Record Expense"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="e-title">Expense Title *</Label>
            <Input
              id="e-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Monthly Electricity Bill"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="e-cat">Category *</Label>
              <Select
                id="e-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, " ")}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="e-amt">Amount (INR) *</Label>
              <Input
                id="e-amt"
                type="number"
                min={0.01}
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="e-date">Date (IST) *</Label>
              <Input
                id="e-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="e-method">Payment Method</Label>
              <Select
                id="e-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
          </div>

          {!editing && (
            <div className="space-y-1.5">
              <Label htmlFor="e-ref">Bill / Receipt Reference (Optional)</Label>
              <Input
                id="e-ref"
                value={receiptRef}
                onChange={(e) => setReceiptRef(e.target.value)}
                placeholder="Invoice # or UPI ref"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="e-desc">Description / Notes</Label>
            <Textarea
              id="e-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Saving..." : editing ? "Save Changes" : "Record Expense"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
