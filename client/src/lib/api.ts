import { clientEnv } from "@/config/env";

export interface ApiErrorPayload {
  status: "error";
  message: string;
  code?: string;
  details?: unknown;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(message: string, statusCode: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

interface ApiAuthHandlers {
  getAccessToken: () => string | null;
  refreshAccessToken: () => Promise<string | null>;
  onAuthInvalidated: () => void;
}

let authHandlers: ApiAuthHandlers | null = null;

export function configureApiAuth(handlers: ApiAuthHandlers | null): void {
  authHandlers = handlers;
}

export interface ApiRequestOptions extends RequestInit {
  skipAuth?: boolean;
  skipRefreshRetry?: boolean;
}

const AUTH_NO_RETRY_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/member/login",
  "/api/auth/member/register",
  "/api/auth/refresh",
  "/api/auth/logout",
  "/api/auth/setup-owner",
]);

async function executeFetch(
  url: string,
  init: ApiRequestOptions,
  accessToken: string | null,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!init.skipAuth && accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  return fetch(url, {
    ...init,
    headers,
    credentials: "include",
  });
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${clientEnv.apiBaseUrl}${normalizedPath}`;
  const currentToken = options.skipAuth ? null : (authHandlers?.getAccessToken() ?? null);

  let response = await executeFetch(url, options, currentToken);

  if (
    response.status === 401 &&
    !options.skipAuth &&
    !options.skipRefreshRetry &&
    !AUTH_NO_RETRY_PATHS.has(normalizedPath) &&
    authHandlers
  ) {
    const refreshedToken = await authHandlers.refreshAccessToken();
    if (refreshedToken) {
      response = await executeFetch(url, options, refreshedToken);
    } else {
      authHandlers.onAuthInvalidated();
    }
  }

  const isJson = response.headers.get("content-type")?.includes("application/json");
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    const errPayload = payload as ApiErrorPayload | null;
    throw new ApiClientError(
      errPayload?.message || `Request failed with status ${response.status}`,
      response.status,
      errPayload?.code,
      errPayload?.details,
    );
  }

  return payload as T;
}

export interface HealthCheckResponse {
  status: "ok" | "degraded";
  service: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  database: {
    configured: boolean;
    state: string;
    stateCode: number;
  };
}

export function fetchBackendHealth(signal?: AbortSignal): Promise<HealthCheckResponse> {
  return apiRequest<HealthCheckResponse>("/api/health", {
    method: "GET",
    signal,
    skipAuth: true,
    skipRefreshRetry: true,
  });
}
