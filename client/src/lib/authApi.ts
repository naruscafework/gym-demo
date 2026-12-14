import { apiRequest } from "@/lib/api";
import type {
  ApiSuccessEnvelope,
  AuthSessionData,
  ChangePasswordPayload,
  CurrentUserData,
  LoginPayload,
  MemberRegisterPayload,
} from "@/types/auth";

let inflightRefresh: Promise<AuthSessionData | null> | null = null;

export async function loginStaffOrOwner(payload: LoginPayload): Promise<AuthSessionData> {
  const res = await apiRequest<ApiSuccessEnvelope<AuthSessionData>>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuth: true,
    skipRefreshRetry: true,
  });
  return res.data;
}

export async function loginMember(payload: LoginPayload): Promise<AuthSessionData> {
  const res = await apiRequest<ApiSuccessEnvelope<AuthSessionData>>("/api/auth/member/login", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuth: true,
    skipRefreshRetry: true,
  });
  return res.data;
}

export async function registerMember(payload: MemberRegisterPayload): Promise<AuthSessionData> {
  const res = await apiRequest<ApiSuccessEnvelope<AuthSessionData>>("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuth: true,
    skipRefreshRetry: true,
  });
  return res.data;
}

/**
 * Deduplicate concurrent refresh requests (e.g. React StrictMode double-mount
 * or parallel 401 retries) so refresh token rotation never triggers false reuse detection.
 */
export function refreshAuthSession(): Promise<AuthSessionData | null> {
  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = apiRequest<ApiSuccessEnvelope<AuthSessionData>>("/api/auth/refresh", {
    method: "POST",
    skipAuth: true,
    skipRefreshRetry: true,
  })
    .then((res) => res.data)
    .catch(() => null)
    .finally(() => {
      inflightRefresh = null;
    });

  return inflightRefresh;
}

export async function fetchCurrentUser(): Promise<CurrentUserData> {
  const res = await apiRequest<ApiSuccessEnvelope<CurrentUserData>>("/api/auth/me", {
    method: "GET",
  });
  return res.data;
}

export async function logoutSession(): Promise<void> {
  await apiRequest<ApiSuccessEnvelope<unknown>>("/api/auth/logout", {
    method: "POST",
    skipAuth: true,
    skipRefreshRetry: true,
  });
}

export async function logoutAllSessions(): Promise<void> {
  await apiRequest<ApiSuccessEnvelope<unknown>>("/api/auth/logout-all", {
    method: "POST",
    skipRefreshRetry: true,
  });
}

export async function changePasswordRequest(
  payload: ChangePasswordPayload,
): Promise<AuthSessionData> {
  const res = await apiRequest<ApiSuccessEnvelope<AuthSessionData>>(
    "/api/auth/change-password",
    {
      method: "POST",
      body: JSON.stringify(payload),
      skipRefreshRetry: true,
    },
  );
  return res.data;
}
