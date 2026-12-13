export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const BREAKPOINTS = {
  xs: 390,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  "2xl": 1440,
} as const;

export const THEME_COLORS = {
  light: {
    bg: "#f7f6f2",
    surface: "#efece6",
    surfaceElevated: "#ffffff",
    ink: "#141311",
    muted: "#5d5952",
    accent: "#b91c1c",
  },
  dark: {
    bg: "#0d0c0b",
    surface: "#161412",
    surfaceElevated: "#1c1917",
    ink: "#f3f1ec",
    muted: "#a19a90",
    accent: "#dc2626",
  },
} as const;
