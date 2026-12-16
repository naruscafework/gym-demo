import type { StaffPermission, UserRole } from "@/types/auth";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type MemberStatus =
  | "PENDING"
  | "ACTIVE"
  | "EXPIRED"
  | "INACTIVE"
  | "SUSPENDED"
  | "FROZEN"
  | "CANCELLED";

export type Gender = "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY";
export type DurationUnit = "DAYS" | "WEEKS" | "MONTHS" | "YEARS";
export type PlanType = "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY" | "CUSTOM";
export type PaymentMethod = "CASH" | "UPI" | "BANK_TRANSFER" | "OTHER";
export type ExpenseCategory =
  | "RENT"
  | "ELECTRICITY"
  | "EQUIPMENT"
  | "MAINTENANCE"
  | "STAFF_SALARY"
  | "CLEANING"
  | "OTHER";

export interface GymMember {
  id: string;
  memberId: string;
  fullName: string;
  phone: string;
  email?: string;
  age?: number;
  dateOfBirth?: string;
  gender?: Gender;
  address?: string;
  emergencyContact?: {
    name?: string;
    phone?: string;
    relation?: string;
  };
  profileImage?: string;
  joinedAt: string;
  membershipStatus: MemberStatus;
  isArchived: boolean;
  hasKioskPin?: boolean;
  kioskPinUpdatedAt?: string;
  archivedAt?: string;
  suspendedReason?: string;
  suspendedAt?: string;
  notes?: string;
  currentMembership?: {
    id: string;
    planName: string;
    startDateKey: string;
    endDateKey: string;
    status: string;
    balanceDue: number;
    paymentStatus: string;
  } | null;
}

export interface MembershipPlan {
  id: string;
  name: string;
  planType: PlanType;
  duration: number;
  durationUnit: DurationUnit;
  price: number;
  joiningFee: number;
  description: string;
  isActive: boolean;
}

export interface GymMembership {
  id: string;
  member: {
    _id?: string;
    id?: string;
    memberId: string;
    fullName: string;
    phone: string;
    membershipStatus?: string;
  };
  plan: {
    _id?: string;
    id?: string;
    name: string;
    planType?: string;
    duration: number;
    durationUnit: DurationUnit;
    price?: number;
    joiningFee?: number;
  };
  startDateKey: string;
  endDateKey: string;
  amount: number;
  joiningFee: number;
  discount: number;
  finalAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: "PENDING" | "PARTIAL" | "PAID" | "REFUNDED";
  status: "UPCOMING" | "ACTIVE" | "EXPIRED" | "CANCELLED";
  extensionDays: number;
  cancellationReason?: string;
  renewedFrom?: string;
  notes?: string;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  dateKey: string;
  checkInAt: string;
  checkOutAt?: string;
  status: "PRESENT" | "CHECKED_OUT";
  source: "MANUAL" | "OFFLINE_SYNC" | "KIOSK_ONLINE" | "KIOSK_OFFLINE";
  notes?: string;
  member: {
    _id?: string;
    memberId: string;
    fullName: string;
    phone: string;
    membershipStatus: MemberStatus;
  };
  markedBy?: { name: string; role: UserRole };
  kioskDevice?: { deviceCode: string; name: string };
}

export interface KioskDeviceRecord {
  id: string;
  deviceCode: string;
  name: string;
  location?: string;
  status: "PENDING_ACTIVATION" | "ACTIVE" | "REVOKED";
  activatedAt?: string;
  revokedAt?: string;
  lastSeenAt?: string;
  lastSyncAt?: string;
  directoryRefreshedAt?: string;
  userAgent?: string;
  registeredBy?: { name: string };
  revokedBy?: { name: string };
  createdAt: string;
}

export interface KioskSyncEventRecord {
  id: string;
  eventId: string;
  device?: { deviceCode: string; name: string; location?: string };
  deviceCode: string;
  member?: { _id?: string; memberId: string; fullName: string; phone: string; membershipStatus: MemberStatus };
  memberCode?: string;
  eventType: "CHECK_IN" | "CHECK_OUT";
  dateKey: string;
  deviceTimestamp: string;
  serverReceivedAt: string;
  source: "KIOSK_ONLINE" | "KIOSK_OFFLINE";
  outcome: "SYNCED" | "CONFLICT" | "REJECTED";
  conflictReason?: string;
  resolved: boolean;
  resolvedAt?: string;
  resolvedBy?: { name: string };
  resolutionNote?: string;
}

export interface AttendanceSearchMember {
  id: string;
  memberId: string;
  fullName: string;
  phone: string;
  membershipStatus: MemberStatus;
  todayAttendance: {
    id: string;
    status: "PRESENT" | "CHECKED_OUT";
    checkInAt: string;
    checkOutAt?: string;
  } | null;
}

export interface PaymentRecord {
  id: string;
  receiptNumber?: string;
  recordType: "PAYMENT" | "CORRECTION" | "REFUND";
  status: "COMPLETED" | "CORRECTED" | "REFUNDED";
  amount: number;
  signedDelta: number;
  totalAmountSnapshot?: number;
  balanceAfter?: number;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  dateKey: string;
  transactionReference?: string;
  reason?: string;
  notes?: string;
  member: {
    _id?: string;
    memberId: string;
    fullName: string;
    phone: string;
  };
  membership?: {
    _id?: string;
    startDateKey: string;
    endDateKey: string;
    finalAmount: number;
    amountPaid: number;
    balanceDue: number;
    paymentStatus: string;
    plan?: { name: string; duration: number; durationUnit: DurationUnit };
  };
  recordedBy?: { name: string; role: UserRole };
}

export interface ExpenseRecord {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  dateKey: string;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  description: string;
  receiptAttachment?: { fileName?: string; reference?: string };
  recordedBy?: { name: string; role: UserRole };
  editedBy?: { name: string; role: UserRole };
  editedAt?: string;
}

export interface StaffAccount {
  id: string;
  userId: string;
  staffId: string;
  name: string;
  phone: string;
  email?: string;
  designation: string;
  permissions: StaffPermission[];
  joiningDate: string;
  salary?: number;
  notes?: string;
  isActive: boolean;
  deactivatedAt?: string;
  todayAttendance?: {
    id: string;
    status: "PRESENT" | "CHECKED_OUT";
    checkInAt: string;
    checkOutAt?: string;
  } | null;
}

export interface NotificationItem {
  id: string;
  type:
    | "EXPIRING_SOON"
    | "EXPIRED"
    | "OUTSTANDING_FEE"
    | "NEW_MEMBER"
    | "PAYMENT_RECORDED"
    | "SYSTEM_ACTIVITY";
  title: string;
  message: string;
  recipientRole: "OWNER" | "STAFF" | "ALL";
  entityType?: string;
  entityId?: string;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface GymSettingsData {
  gymName: string;
  contactPhone: string;
  contactEmail?: string;
  address: string;
  currency: string;
  timezone: string;
  expiryReminderDays: number;
  enableExpiringSoonAlerts?: boolean;
  enableExpiredAlerts?: boolean;
  enableOutstandingFeeAlerts?: boolean;
  receiptPrefix: string;
  receiptFooterNote: string;
  defaultStaffPermissions?: StaffPermission[];
  updatedAt?: string;
}

export interface DashboardSummary {
  dateKey: string;
  timezone: string;
  currency: string;
  cards: {
    totalMembers: number | null;
    activeMembers: number | null;
    expiredMemberships: number | null;
    newMembersThisMonth: number | null;
    todayAttendance: number | null;
    currentlyPresentMembers: number | null;
    todayCollection: number | null;
    monthlyCollection: number | null;
    outstandingFees: number | null;
    monthlyExpenses: number | null;
    unreadNotifications: number | null;
  };
  sections: {
    todayAttendanceActivity: Array<{
      id: string;
      checkInAt: string;
      checkOutAt?: string;
      status: string;
      member: { memberId: string; fullName: string; membershipStatus: MemberStatus };
    }>;
    recentPayments: Array<{
      id: string;
      receiptNumber?: string;
      recordType: string;
      amount: number;
      signedDelta: number;
      paymentMethod: string;
      paymentDate: string;
      member: { memberId: string; fullName: string };
    }>;
    upcomingExpiries: Array<{
      id: string;
      endDateKey: string;
      balanceDue: number;
      member: { memberId: string; fullName: string; phone: string };
      plan: { name: string };
    }>;
    recentlyRegisteredMembers: Array<{
      id: string;
      memberId: string;
      fullName: string;
      phone: string;
      membershipStatus: MemberStatus;
      joinedAt: string;
    }>;
  };
}

export interface DashboardAnalytics {
  months: Array<{
    month: string;
    revenue: number | null;
    expenses: number | null;
  }>;
}

export interface ReportsOverview {
  range: { from: string; to: string };
  members: {
    totalMembers: number;
    activeMembers: number;
    expiredMembers: number;
    suspendedMembers: number;
    newRegistrations: number;
  };
  attendance: {
    totalCheckIns: number;
    daily: Array<{ dateKey: string; count: number }>;
  };
  payments: {
    netCollection: number;
    grossPayments: number;
    totalRefunds: number;
    transactionCount: number;
    outstandingFees: number;
    byMethod: Array<{ method: string; netTotal: number; count: number }>;
    daily: Array<{ dateKey: string; netTotal: number; count: number }>;
  };
  expenses: {
    totalExpenses: number;
    netSurplus: number;
    byCategory: Array<{ category: string; total: number; count: number }>;
    daily: Array<{ dateKey: string; total: number }>;
  };
}
