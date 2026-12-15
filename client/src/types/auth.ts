export type UserRole = "OWNER" | "STAFF" | "MEMBER";

export const STAFF_PERMISSIONS = [
  "VIEW_MEMBERS",
  "ADD_MEMBERS",
  "EDIT_MEMBERS",
  "MARK_ATTENDANCE",
  "VIEW_PAYMENTS",
  "RECORD_PAYMENTS",
  "MANAGE_MEMBERSHIPS",
  "VIEW_EXPENSES",
  "RECORD_EXPENSES",
  "VIEW_REPORTS",
  "VIEW_NOTIFICATIONS",
] as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<StaffPermission, string> = {
  VIEW_MEMBERS: "View members & profiles",
  ADD_MEMBERS: "Register new members",
  EDIT_MEMBERS: "Edit / suspend members",
  MARK_ATTENDANCE: "Mark daily attendance",
  VIEW_PAYMENTS: "View payments & balances",
  RECORD_PAYMENTS: "Record manual payments",
  MANAGE_MEMBERSHIPS: "Assign, renew & extend memberships",
  VIEW_EXPENSES: "View gym expenses",
  RECORD_EXPENSES: "Record & edit expenses",
  VIEW_REPORTS: "View reports & CSV export",
  VIEW_NOTIFICATIONS: "View reminders & alerts",
};

export interface AuthUser {
  id: string;
  name: string;
  email?: string;
  phone: string;
  role: UserRole;
  permissions?: StaffPermission[];
  isActive: boolean;
  isVerified: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberSummary {
  id: string;
  memberId: string;
  fullName: string;
  phone: string;
  email?: string;
  membershipStatus: string;
  joinedAt: string;
}

export interface StaffSummary {
  id: string;
  staffId: string;
  name: string;
  phone: string;
  designation: string;
  permissions?: StaffPermission[];
  joiningDate: string;
  isActive: boolean;
}

export type AuthProfile = MemberSummary | StaffSummary | null;

export interface ApiSuccessEnvelope<T> {
  status: "ok";
  message?: string;
  data: T;
}

export interface AuthSessionData {
  accessToken: string;
  user: AuthUser;
  member?: MemberSummary;
}

export interface CurrentUserData {
  user: AuthUser;
  profile: AuthProfile;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface MemberRegisterPayload {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}
