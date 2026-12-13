const rawApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();

if (import.meta.env.PROD && !rawApiBaseUrl) {
  throw new Error(
    "Missing required VITE_API_BASE_URL environment variable for production build.",
  );
}

export const clientEnv = {
  appName: import.meta.env.VITE_APP_NAME?.trim() || "Warrior Gym",
  apiBaseUrl: (rawApiBaseUrl || "http://localhost:5000").replace(/\/+$/, ""),
  isProd: import.meta.env.PROD,
} as const;
