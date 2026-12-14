import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiClientError, configureApiAuth } from "@/lib/api";
import {
  fetchCurrentUser,
  loginMember,
  loginStaffOrOwner,
  logoutAllSessions,
  logoutSession,
  refreshAuthSession,
  registerMember as registerMemberApi,
} from "@/lib/authApi";
import type {
  AuthProfile,
  AuthUser,
  LoginPayload,
  MemberRegisterPayload,
} from "@/types/auth";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: AuthUser | null;
  profile: AuthProfile;
  status: AuthStatus;
  isAuthenticated: boolean;
  error: string | null;
  clearError: () => void;
  login: (payload: LoginPayload, portal?: "all" | "member") => Promise<AuthUser>;
  registerMember: (payload: MemberRegisterPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function extractErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    return err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return "Authentication request failed.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Access token lives strictly in memory (never localStorage or sessionStorage).
  const accessTokenRef = useRef<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<AuthProfile>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [error, setError] = useState<string | null>(null);

  const clearSessionState = useCallback(() => {
    accessTokenRef.current = null;
    setUser(null);
    setProfile(null);
    setStatus("unauthenticated");
  }, []);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    const refreshed = await refreshAuthSession();
    if (!refreshed) {
      accessTokenRef.current = null;
      return null;
    }
    accessTokenRef.current = refreshed.accessToken;
    setUser(refreshed.user);
    setStatus("authenticated");
    return refreshed.accessToken;
  }, []);

  useEffect(() => {
    configureApiAuth({
      getAccessToken: () => accessTokenRef.current,
      refreshAccessToken,
      onAuthInvalidated: clearSessionState,
    });
    return () => configureApiAuth(null);
  }, [clearSessionState, refreshAccessToken]);

  // Restore session on reload via HttpOnly refresh cookie.
  useEffect(() => {
    let active = true;

    async function restoreSession() {
      const refreshed = await refreshAuthSession();
      if (!active) return;

      if (!refreshed) {
        clearSessionState();
        return;
      }

      accessTokenRef.current = refreshed.accessToken;
      setUser(refreshed.user);
      setStatus("authenticated");

      try {
        const current = await fetchCurrentUser();
        if (!active) return;
        setUser(current.user);
        setProfile(current.profile);
      } catch {
        if (!active) return;
        clearSessionState();
      }
    }

    void restoreSession();
    return () => {
      active = false;
    };
  }, [clearSessionState]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const login = useCallback(
    async (payload: LoginPayload, portal: "all" | "member" = "all"): Promise<AuthUser> => {
      setError(null);
      try {
        const session =
          portal === "member"
            ? await loginMember(payload)
            : await loginStaffOrOwner(payload);
        accessTokenRef.current = session.accessToken;
        setUser(session.user);
        setProfile(session.member ?? null);
        setStatus("authenticated");
        return session.user;
      } catch (err: unknown) {
        const message = extractErrorMessage(err);
        setError(message);
        throw err;
      }
    },
    [],
  );

  const registerMember = useCallback(
    async (payload: MemberRegisterPayload): Promise<AuthUser> => {
      setError(null);
      try {
        const session = await registerMemberApi(payload);
        accessTokenRef.current = session.accessToken;
        setUser(session.user);
        setProfile(session.member ?? null);
        setStatus("authenticated");
        return session.user;
      } catch (err: unknown) {
        const message = extractErrorMessage(err);
        setError(message);
        throw err;
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    setError(null);
    try {
      await logoutSession();
    } finally {
      clearSessionState();
    }
  }, [clearSessionState]);

  const logoutAll = useCallback(async () => {
    setError(null);
    try {
      await logoutAllSessions();
    } finally {
      clearSessionState();
    }
  }, [clearSessionState]);

  const refreshUser = useCallback(async () => {
    const current = await fetchCurrentUser();
    setUser(current.user);
    setProfile(current.profile);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      status,
      isAuthenticated: status === "authenticated" && user !== null,
      error,
      clearError,
      login,
      registerMember,
      logout,
      logoutAll,
      refreshUser,
    }),
    [
      user,
      profile,
      status,
      error,
      clearError,
      login,
      registerMember,
      logout,
      logoutAll,
      refreshUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
