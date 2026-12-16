import { clientEnv } from "@/config/env";
import { apiRequest } from "@/lib/api";
import type { ApiSuccessEnvelope, StaffPermission } from "@/types/auth";
import type {
  AttendanceRecord,
  AttendanceSearchMember,
  DashboardAnalytics,
  DashboardSummary,
  ExpenseCategory,
  ExpenseRecord,
  Gender,
  GymMember,
  GymMembership,
  GymSettingsData,
  KioskDeviceRecord,
  KioskSyncEventRecord,
  MemberStatus,
  MembershipPlan,
  NotificationItem,
  PaginationMeta,
  PaymentMethod,
  PaymentRecord,
  PlanType,
  ReportsOverview,
  StaffAccount,
} from "@/types/gym";

function qs(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}

// ---------------------------------------------------------------------------
// Dashboard & Reports
// ---------------------------------------------------------------------------
export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  const res = await apiRequest<ApiSuccessEnvelope<DashboardSummary>>("/api/dashboard/summary");
  return res.data;
}

export async function fetchDashboardAnalytics(): Promise<DashboardAnalytics> {
  const res = await apiRequest<ApiSuccessEnvelope<DashboardAnalytics>>("/api/dashboard/analytics");
  return res.data;
}

export async function fetchReportsOverview(from?: string, to?: string): Promise<ReportsOverview> {
  const res = await apiRequest<ApiSuccessEnvelope<ReportsOverview>>(
    `/api/reports/overview${qs({ from, to })}`,
  );
  return res.data;
}

export async function downloadReportCsv(
  type: "members" | "attendance" | "payments" | "expenses",
  from: string,
  to: string,
  getAccessToken: () => string | null,
): Promise<void> {
  const token = getAccessToken();
  const url = `${clientEnv.apiBaseUrl}/api/reports/export${qs({ type, from, to })}`;
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(`Export failed with status ${response.status}`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = `warrior-gym-${type}-${from}-to-${to}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------
export async function fetchMembers(params: {
  search?: string;
  status?: string;
  archived?: "true" | "false" | "all";
  page?: number;
  limit?: number;
}) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{ items: GymMember[]; pagination: PaginationMeta }>
  >(`/api/members${qs(params)}`);
  return res.data;
}

export async function fetchMemberDetail(id: string) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      member: GymMember;
      memberships: GymMembership[];
      payments: PaymentRecord[];
      attendance: AttendanceRecord[];
    }>
  >(`/api/members/${id}`);
  return res.data;
}

export async function createMemberApi(payload: {
  fullName: string;
  phone: string;
  email?: string;
  age?: number;
  dateOfBirth?: string;
  gender?: Gender;
  address?: string;
  emergencyContact?: { name?: string; phone?: string; relation?: string };
  joinedAt?: string;
  notes?: string;
}) {
  const res = await apiRequest<ApiSuccessEnvelope<{ member: GymMember }>>("/api/members", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.data.member;
}

export async function updateMemberApi(
  id: string,
  payload: Partial<{
    fullName: string;
    phone: string;
    email?: string;
    age?: number;
    dateOfBirth?: string;
    gender?: Gender;
    address?: string;
    emergencyContact?: { name?: string; phone?: string; relation?: string };
    notes?: string;
    membershipStatus?: MemberStatus;
  }>,
) {
  const res = await apiRequest<ApiSuccessEnvelope<{ member: GymMember }>>(
    `/api/members/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
  return res.data.member;
}

export async function suspendMemberApi(id: string, reason: string) {
  const res = await apiRequest<ApiSuccessEnvelope<{ member: GymMember }>>(
    `/api/members/${id}/suspend`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
  return res.data.member;
}

export async function reactivateMemberApi(id: string) {
  const res = await apiRequest<ApiSuccessEnvelope<{ member: GymMember }>>(
    `/api/members/${id}/reactivate`,
    { method: "POST" },
  );
  return res.data.member;
}

export async function archiveMemberApi(id: string) {
  const res = await apiRequest<ApiSuccessEnvelope<{ member: GymMember }>>(
    `/api/members/${id}/archive`,
    { method: "POST" },
  );
  return res.data.member;
}

// ---------------------------------------------------------------------------
// Plans & Memberships
// ---------------------------------------------------------------------------
export async function fetchPlans(activeOnly = false) {
  const res = await apiRequest<ApiSuccessEnvelope<{ items: MembershipPlan[] }>>(
    `/api/plans${qs({ activeOnly: activeOnly ? "true" : undefined })}`,
  );
  return res.data.items;
}

export async function createPlanApi(payload: {
  name: string;
  planType: PlanType;
  duration: number;
  durationUnit: "DAYS" | "WEEKS" | "MONTHS" | "YEARS";
  price: number;
  joiningFee?: number;
  description?: string;
  isActive?: boolean;
}) {
  const res = await apiRequest<ApiSuccessEnvelope<{ plan: MembershipPlan }>>("/api/plans", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.data.plan;
}

export async function updatePlanApi(id: string, payload: Partial<MembershipPlan>) {
  const res = await apiRequest<ApiSuccessEnvelope<{ plan: MembershipPlan }>>(
    `/api/plans/${id}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  return res.data.plan;
}

export async function updatePlanStatusApi(id: string, isActive: boolean) {
  const res = await apiRequest<ApiSuccessEnvelope<{ plan: MembershipPlan }>>(
    `/api/plans/${id}/status`,
    { method: "PATCH", body: JSON.stringify({ isActive }) },
  );
  return res.data.plan;
}

export async function fetchMemberships(params: {
  status?: string;
  memberId?: string;
  balanceDueOnly?: boolean;
  page?: number;
  limit?: number;
}) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{ items: GymMembership[]; pagination: PaginationMeta }>
  >(`/api/memberships${qs(params)}`);
  return res.data;
}

export async function assignMembershipApi(payload: {
  memberId: string;
  planId: string;
  startDate?: string;
  discount?: number;
  initialPaidAmount?: number;
  paymentMethod?: PaymentMethod;
  transactionReference?: string;
  idempotencyKey?: string;
  notes?: string;
}) {
  const res = await apiRequest<ApiSuccessEnvelope<{ membership: GymMembership }>>(
    "/api/memberships",
    { method: "POST", body: JSON.stringify(payload) },
  );
  return res.data.membership;
}

export async function renewMembershipApi(
  membershipId: string,
  payload: {
    planId?: string;
    startDate?: string;
    discount?: number;
    initialPaidAmount?: number;
    paymentMethod?: PaymentMethod;
    transactionReference?: string;
    idempotencyKey?: string;
    notes?: string;
  },
) {
  const res = await apiRequest<ApiSuccessEnvelope<{ membership: GymMembership }>>(
    `/api/memberships/${membershipId}/renew`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  return res.data.membership;
}

export async function extendMembershipApi(
  membershipId: string,
  extraDays: number,
  notes?: string,
) {
  const res = await apiRequest<ApiSuccessEnvelope<{ membership: GymMembership }>>(
    `/api/memberships/${membershipId}/extend`,
    { method: "POST", body: JSON.stringify({ extraDays, notes }) },
  );
  return res.data.membership;
}

export async function cancelMembershipApi(membershipId: string, reason: string) {
  const res = await apiRequest<ApiSuccessEnvelope<{ membership: GymMembership }>>(
    `/api/memberships/${membershipId}/cancel`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
  return res.data.membership;
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------
export async function searchAttendanceMembersApi(q: string) {
  const res = await apiRequest<ApiSuccessEnvelope<{ items: AttendanceSearchMember[] }>>(
    `/api/attendance/search${qs({ q })}`,
  );
  return res.data.items;
}

export async function fetchTodayAttendanceApi() {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      dateKey: string;
      totalToday: number;
      presentCount: number;
      items: AttendanceRecord[];
    }>
  >("/api/attendance/today");
  return res.data;
}

export async function fetchAttendanceHistoryApi(params: {
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{ items: AttendanceRecord[]; pagination: PaginationMeta }>
  >(`/api/attendance${qs(params)}`);
  return res.data;
}

export async function checkInMemberApi(memberId: string, notes?: string) {
  const res = await apiRequest<ApiSuccessEnvelope<{ attendance: AttendanceRecord }>>(
    "/api/attendance/check-in",
    { method: "POST", body: JSON.stringify({ memberId, ...(notes ? { notes } : {}) }) },
  );
  return res.data.attendance;
}

export async function checkOutMemberApi(payload: {
  attendanceId?: string;
  memberId?: string;
}) {
  const res = await apiRequest<ApiSuccessEnvelope<{ attendance: AttendanceRecord }>>(
    "/api/attendance/check-out",
    { method: "POST", body: JSON.stringify(payload) },
  );
  return res.data.attendance;
}

export async function syncOfflineAttendanceApi(
  items: Array<{
    memberId: string;
    dateKey: string;
    checkInAt: string;
    clientQueueId: string;
    notes?: string;
  }>,
) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      syncedCount: number;
      skippedDuplicates: number;
      errors: Array<{ clientQueueId: string; message: string }>;
    }>
  >("/api/attendance/sync-offline", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
  return res.data;
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------
export async function fetchPaymentsApi(params: {
  method?: string;
  recordType?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      items: PaymentRecord[];
      summary: {
        filteredNetTotal: number;
        todayCollection: number;
        monthlyCollection: number;
      };
      pagination: PaginationMeta;
    }>
  >(`/api/payments${qs(params)}`);
  return res.data;
}

export async function fetchOutstandingBalancesApi(page = 1, limit = 20) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      totalOutstanding: number;
      items: GymMembership[];
      pagination: PaginationMeta;
    }>
  >(`/api/payments/outstanding${qs({ page, limit })}`);
  return res.data;
}

export async function recordPaymentApi(payload: {
  memberId: string;
  membershipId?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string;
  idempotencyKey?: string;
  notes?: string;
}) {
  const res = await apiRequest<ApiSuccessEnvelope<{ payment: PaymentRecord }>>(
    "/api/payments",
    { method: "POST", body: JSON.stringify(payload) },
  );
  return res.data.payment;
}

export async function fetchPaymentReceiptApi(id: string) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{ receipt: PaymentRecord; gym: GymSettingsData }>
  >(`/api/payments/${id}/receipt`);
  return res.data;
}

export async function correctPaymentApi(
  id: string,
  payload: { correctedAmount: number; paymentMethod?: PaymentMethod; reason: string },
) {
  const res = await apiRequest<ApiSuccessEnvelope<unknown>>(`/api/payments/${id}/correct`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function refundPaymentApi(
  id: string,
  payload: {
    amount: number;
    paymentMethod: PaymentMethod;
    reason: string;
    transactionReference?: string;
  },
) {
  const res = await apiRequest<ApiSuccessEnvelope<unknown>>(`/api/payments/${id}/refund`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.data;
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------
export async function fetchExpensesApi(params: {
  category?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      items: ExpenseRecord[];
      summary: {
        filteredTotal: number;
        todayExpenses: number;
        monthlyExpenses: number;
      };
      pagination: PaginationMeta;
    }>
  >(`/api/expenses${qs(params)}`);
  return res.data;
}

export async function createExpenseApi(payload: {
  title: string;
  category: ExpenseCategory;
  amount: number;
  date?: string;
  paymentMethod: PaymentMethod;
  description?: string;
  receiptAttachment?: { fileName?: string; reference?: string };
}) {
  const res = await apiRequest<ApiSuccessEnvelope<{ expense: ExpenseRecord }>>(
    "/api/expenses",
    { method: "POST", body: JSON.stringify(payload) },
  );
  return res.data.expense;
}

export async function updateExpenseApi(
  id: string,
  payload: Partial<{
    title: string;
    category: ExpenseCategory;
    amount: number;
    date: string;
    paymentMethod: PaymentMethod;
    description: string;
  }>,
) {
  const res = await apiRequest<ApiSuccessEnvelope<{ expense: ExpenseRecord }>>(
    `/api/expenses/${id}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  return res.data.expense;
}

// ---------------------------------------------------------------------------
// Staff Management (Owner Only)
// ---------------------------------------------------------------------------
export async function fetchStaffListApi() {
  const res = await apiRequest<ApiSuccessEnvelope<{ items: StaffAccount[] }>>("/api/staff");
  return res.data.items;
}

export async function fetchStaffDetailApi(id: string) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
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
        entityId?: string;
        metadata?: Record<string, unknown>;
        createdAt: string;
      }>;
    }>
  >(`/api/staff/${id}`);
  return res.data;
}

export async function createStaffApi(payload: {
  name: string;
  phone: string;
  email?: string;
  password: string;
  designation: string;
  permissions: StaffPermission[];
  salary?: number;
  notes?: string;
}) {
  const res = await apiRequest<ApiSuccessEnvelope<{ staff: StaffAccount }>>("/api/staff", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.data.staff;
}

export async function updateStaffApi(
  id: string,
  payload: Partial<{
    name: string;
    phone: string;
    email?: string;
    designation: string;
    salary?: number;
    notes?: string;
  }>,
) {
  const res = await apiRequest<ApiSuccessEnvelope<{ staff: StaffAccount }>>(
    `/api/staff/${id}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  return res.data.staff;
}

export async function updateStaffPermissionsApi(
  id: string,
  permissions: StaffPermission[],
) {
  const res = await apiRequest<ApiSuccessEnvelope<{ staff: StaffAccount }>>(
    `/api/staff/${id}/permissions`,
    { method: "PATCH", body: JSON.stringify({ permissions }) },
  );
  return res.data.staff;
}

export async function updateStaffStatusApi(id: string, isActive: boolean) {
  const res = await apiRequest<ApiSuccessEnvelope<{ staff: StaffAccount }>>(
    `/api/staff/${id}/status`,
    { method: "PATCH", body: JSON.stringify({ isActive }) },
  );
  return res.data.staff;
}

export async function staffCheckInApi(id: string) {
  return apiRequest<ApiSuccessEnvelope<unknown>>(`/api/staff/${id}/attendance/check-in`, {
    method: "POST",
  });
}

export async function staffCheckOutApi(id: string) {
  return apiRequest<ApiSuccessEnvelope<unknown>>(`/api/staff/${id}/attendance/check-out`, {
    method: "POST",
  });
}

// ---------------------------------------------------------------------------
// Notifications, Settings, Audit Logs, Member Self-Portal
// ---------------------------------------------------------------------------
export async function fetchNotificationsApi(params: {
  unreadOnly?: boolean;
  page?: number;
  limit?: number;
}) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      unreadCount: number;
      items: NotificationItem[];
      pagination: PaginationMeta;
    }>
  >(`/api/notifications${qs(params)}`);
  return res.data;
}

export async function markNotificationReadApi(id: string) {
  return apiRequest<ApiSuccessEnvelope<{ id: string; isRead: boolean }>>(
    `/api/notifications/${id}/read`,
    { method: "PATCH" },
  );
}

export async function markAllNotificationsReadApi() {
  return apiRequest<ApiSuccessEnvelope<{ updatedCount: number }>>(
    "/api/notifications/read-all",
    { method: "POST" },
  );
}

export async function fetchSettingsApi() {
  const res = await apiRequest<ApiSuccessEnvelope<{ settings: GymSettingsData }>>(
    "/api/settings",
  );
  return res.data.settings;
}

export async function updateSettingsApi(payload: Partial<GymSettingsData>) {
  const res = await apiRequest<ApiSuccessEnvelope<{ settings: GymSettingsData }>>(
    "/api/settings",
    { method: "PUT", body: JSON.stringify(payload) },
  );
  return res.data.settings;
}

export async function fetchAuditLogsApi(params: {
  action?: string;
  page?: number;
  limit?: number;
}) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      items: Array<{
        id: string;
        user?: { name: string; role: string; phone: string };
        action: string;
        entityType: string;
        entityId?: string;
        metadata?: Record<string, unknown>;
        ipAddress?: string;
        createdAt: string;
      }>;
      pagination: PaginationMeta;
    }>
  >(`/api/audit-logs${qs(params)}`);
  return res.data;
}

export async function fetchMemberPortalOverviewApi() {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      member: GymMember | null;
      memberships: GymMembership[];
      payments: PaymentRecord[];
      attendance: AttendanceRecord[];
    }>
  >("/api/member-portal/overview");
  return res.data;
}

// ---------------------------------------------------------------------------
// Owner Kiosk Management & Attendance Corrections
// ---------------------------------------------------------------------------
export async function fetchKioskDevicesApi() {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      hasMaintenancePin: boolean;
      maintenancePinUpdatedAt: string | null;
      items: KioskDeviceRecord[];
    }>
  >("/api/kiosk/admin/devices");
  return res.data;
}

export async function registerKioskDeviceApi(payload: { name: string; location?: string }) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{ device: KioskDeviceRecord; activationCode: string }>
  >("/api/kiosk/admin/devices", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function regenerateKioskActivationApi(id: string) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{ device: KioskDeviceRecord; activationCode: string }>
  >(`/api/kiosk/admin/devices/${id}/regenerate-code`, {
    method: "POST",
  });
  return res.data;
}

export async function revokeKioskDeviceApi(id: string) {
  const res = await apiRequest<ApiSuccessEnvelope<{ device: KioskDeviceRecord }>>(
    `/api/kiosk/admin/devices/${id}/revoke`,
    { method: "POST" },
  );
  return res.data.device;
}

export async function fetchKioskSyncEventsApi(params: {
  outcome?: string;
  unresolvedOnly?: boolean;
  page?: number;
  limit?: number;
}) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      unresolvedConflicts: number;
      items: KioskSyncEventRecord[];
      pagination: PaginationMeta;
    }>
  >(`/api/kiosk/admin/sync-events${qs(params)}`);
  return res.data;
}

export async function resolveKioskSyncConflictApi(id: string, note: string) {
  return apiRequest<ApiSuccessEnvelope<unknown>>(`/api/kiosk/admin/sync-events/${id}/resolve`, {
    method: "POST",
    body: JSON.stringify({ note }),
  });
}

export async function setMemberKioskPinApi(memberId: string, pin: string) {
  const res = await apiRequest<
    ApiSuccessEnvelope<{
      memberId: string;
      memberCode: string;
      hasKioskPin: boolean;
      kioskPinUpdatedAt: string;
    }>
  >(`/api/kiosk/admin/members/${memberId}/pin`, {
    method: "POST",
    body: JSON.stringify({ pin }),
  });
  return res.data;
}

export async function setKioskMaintenancePinApi(pin: string) {
  return apiRequest<
    ApiSuccessEnvelope<{ hasMaintenancePin: boolean; maintenancePinUpdatedAt: string }>
  >("/api/kiosk/admin/maintenance-pin", {
    method: "POST",
    body: JSON.stringify({ pin }),
  });
}

export async function correctAttendanceRecordApi(
  attendanceId: string,
  payload: {
    status?: "PRESENT" | "CHECKED_OUT";
    checkInAt?: string;
    checkOutAt?: string | null;
    reason: string;
    notes?: string;
  },
) {
  return apiRequest<ApiSuccessEnvelope<{ attendance: AttendanceRecord }>>(
    `/api/attendance/${attendanceId}/correct`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}
