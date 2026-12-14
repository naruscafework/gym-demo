export type UserRole = "OWNER" | "STAFF" | "MEMBER";

export interface AuthUser {
  id: string;
  name: string;
  email?: string;
  phone: string;
  role: UserRole;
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
