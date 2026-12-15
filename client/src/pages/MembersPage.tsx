import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Plus, Search } from "lucide-react";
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
import { formatINR } from "@/lib/format";
import { createMemberApi, fetchMembers } from "@/lib/gymApi";
import type { Gender, GymMember, PaginationMeta } from "@/types/gym";

export function MembersPage() {
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();

  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebounce(searchInput, 300);
  const [statusFilter, setStatusFilter] = useState("");
  const [archivedFilter, setArchivedFilter] = useState<"false" | "true" | "all">("false");
  const [page, setPage] = useState(1);

  const [members, setMembers] = useState<GymMember[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [age, setAge] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState<Gender | "">("");
  const [address, setAddress] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [emergencyRelation, setEmergencyRelation] = useState("");
  const [notes, setNotes] = useState("");

  const canAdd = hasPermission("ADD_MEMBERS");

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMembers({
        search: debouncedSearch.trim() || undefined,
        status: statusFilter || undefined,
        archived: archivedFilter,
        page,
        limit: 15,
      });
      setMembers(data.items);
      setPagination(data.pagination);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load members.");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, archivedFilter, page]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, archivedFilter]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  function resetForm() {
    setFullName("");
    setPhone("");
    setEmail("");
    setAge("");
    setDateOfBirth("");
    setGender("");
    setAddress("");
    setEmergencyName("");
    setEmergencyPhone("");
    setEmergencyRelation("");
    setNotes("");
    setFormError(null);
  }

  async function handleCreateMember(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const hasEmergency =
        emergencyName.trim() || emergencyPhone.trim() || emergencyRelation.trim();
      const created = await createMemberApi({
        fullName: fullName.trim(),
        phone: phone.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(age.trim() ? { age: Number(age) } : {}),
        ...(dateOfBirth ? { dateOfBirth } : {}),
        ...(gender ? { gender } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
        ...(hasEmergency
          ? {
              emergencyContact: {
                ...(emergencyName.trim() ? { name: emergencyName.trim() } : {}),
                ...(emergencyPhone.trim() ? { phone: emergencyPhone.trim() } : {}),
                ...(emergencyRelation.trim() ? { relation: emergencyRelation.trim() } : {}),
              },
            }
          : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      pushToast(`Registered ${created.fullName} (${created.memberId})`, "success");
      setModalOpen(false);
      resetForm();
      await loadMembers();
    } catch (err: unknown) {
      setFormError(
        err instanceof ApiClientError ? err.message : "Unable to register member.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Member Directory
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Members
          </h1>
        </div>
        {canAdd && (
          <Button
            variant="primary"
            onClick={() => {
              resetForm();
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Register Member</span>
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Label htmlFor="member-search" className="sr-only">
              Search members
            </Label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="member-search"
              placeholder="Search by full name, phone, or WG ID..."
              className="pl-10"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="member-status-filter" className="sr-only">
              Membership status
            </Label>
            <Select
              id="member-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="EXPIRED">Expired</option>
              <option value="PENDING">Pending Plan</option>
              <option value="INACTIVE">Inactive</option>
              <option value="SUSPENDED">Suspended</option>
            </Select>
          </div>

          <div>
            <Label htmlFor="member-archive-filter" className="sr-only">
              Archive filter
            </Label>
            <Select
              id="member-archive-filter"
              value={archivedFilter}
              onChange={(e) => setArchivedFilter(e.target.value as "false" | "true" | "all")}
            >
              <option value="false">Active Directory</option>
              <option value="true">Archived Only</option>
              <option value="all">Include Archived</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadMembers} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : members.length === 0 ? (
        <EmptyState
          title="No matching members"
          description="Try clearing your search or status filter, or register a new gym member."
          action={
            canAdd ? (
              <Button variant="primary" onClick={() => setModalOpen(true)}>
                Register Member
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-border bg-secondary/50 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Current Plan</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {members.map((member) => (
                  <tr key={member.id} className="hover:bg-secondary/30">
                    <td className="px-4 py-3">
                      <Link
                        to={`/members/${member.id}`}
                        className="font-medium text-foreground hover:underline"
                      >
                        {member.fullName}
                      </Link>
                      <div className="font-mono text-xs text-muted-foreground">
                        {member.memberId}
                        {member.isArchived ? " • ARCHIVED" : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-foreground">
                      {member.phone}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={member.membershipStatus} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {member.currentMembership ? (
                        <div>
                          <span className="font-medium text-foreground">
                            {member.currentMembership.planName}
                          </span>
                          <div className="font-mono">
                            Ends {member.currentMembership.endDateKey}
                          </div>
                        </div>
                      ) : (
                        "No active plan"
                      )}
                    </td>
                    <td className="wg-tabular px-4 py-3 text-right font-mono text-xs font-medium">
                      {member.currentMembership && member.currentMembership.balanceDue > 0 ? (
                        <span className="text-destructive">
                          {formatINR(member.currentMembership.balanceDue)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">₹0.00</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/members/${member.id}`}>
                        <Button variant="secondary" size="sm">
                          Open Profile
                        </Button>
                      </Link>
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
        title="Register New Member"
        description="Member ID is generated automatically. Email and smartphone access are optional."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateMember} className="space-y-4">
          {formError && <ErrorBanner message={formError} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="m-fullName">Full Name *</Label>
              <Input
                id="m-fullName"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Rohan Verma"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-phone">Phone Number *</Label>
              <Input
                id="m-phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-email">Email (Optional)</Label>
              <Input
                id="m-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Optional"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-gender">Gender (Optional)</Label>
              <Select
                id="m-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender | "")}
              >
                <option value="">Not specified</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
                <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-age">Age (Optional)</Label>
              <Input
                id="m-age"
                type="number"
                min={10}
                max={110}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="Years"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-dob">Date of Birth (Optional)</Label>
              <Input
                id="m-dob"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-address">Address (Optional)</Label>
            <Input
              id="m-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street / locality"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="m-ec-name">Emergency Contact Name</Label>
              <Input
                id="m-ec-name"
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-ec-phone">Emergency Phone</Label>
              <Input
                id="m-ec-phone"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-ec-rel">Relation</Label>
              <Input
                id="m-ec-rel"
                value={emergencyRelation}
                onChange={(e) => setEmergencyRelation(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-notes">Staff / Owner Notes (Internal Only)</Label>
            <Textarea
              id="m-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Medical notes, training preferences, locker info..."
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? "Registering..." : "Create Member"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
