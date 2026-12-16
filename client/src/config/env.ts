const rawApiBaseUrl =
  typeof import.meta.env !== "undefined" ? import.meta.env.VITE_API_BASE_URL?.trim() : undefined;
const isProdEnv = typeof import.meta.env !== "undefined" ? Boolean(import.meta.env.PROD) : false;
const isDevEnv = typeof import.meta.env !== "undefined" ? Boolean(import.meta.env.DEV) : true;
const rawAppName =
  typeof import.meta.env !== "undefined" ? import.meta.env.VITE_APP_NAME?.trim() : undefined;

if (isProdEnv && !rawApiBaseUrl) {
  throw new Error(
    "Missing required VITE_API_BASE_URL environment variable for production build.",
  );
}

export const clientEnv = {
  appName: rawAppName || "Warrior Gym",
  apiBaseUrl: (
    isDevEnv
      ? rawApiBaseUrl || "http://localhost:5000"
      : rawApiBaseUrl ?? ""
  ).replace(/\/+$/, ""),
  isProd: isProdEnv,
} as const;
