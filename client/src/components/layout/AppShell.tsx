import { useEffect, useState, type ComponentType } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import {
  BarChart3,
  Bell,
  CalendarCheck,
  CreditCard,
  Dumbbell,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Settings,
  Shield,
  Sun,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { clientEnv } from "@/config/env";
import { useTheme } from "@/theme/ThemeProvider";
import type { StaffPermission } from "@/types/auth";

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
  permission?: StaffPermission;
  anyPermissions?: StaffPermission[];
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Overview Dashboard", icon: LayoutDashboard },
  { to: "/members", label: "Members", icon: Users, permission: "VIEW_MEMBERS" },
  {
    to: "/attendance",
    label: "Attendance",
    icon: CalendarCheck,
    anyPermissions: ["MARK_ATTENDANCE", "VIEW_MEMBERS"],
  },
  {
    to: "/plans",
    label: "Membership Plans",
    icon: Dumbbell,
    anyPermissions: ["MANAGE_MEMBERSHIPS", "VIEW_MEMBERS"],
  },
  { to: "/payments", label: "Payments & Fees", icon: CreditCard, permission: "VIEW_PAYMENTS" },
  { to: "/staff", label: "Staff Management", icon: UserCheck, ownerOnly: true },
  {
    to: "/expenses",
    label: "Expenses",
    icon: Receipt,
    anyPermissions: ["VIEW_EXPENSES", "RECORD_EXPENSES"],
  },
  { to: "/reports", label: "Reports & Analytics", icon: BarChart3, permission: "VIEW_REPORTS" },
  {
    to: "/notifications",
    label: "Notifications",
    icon: Bell,
    anyPermissions: ["VIEW_NOTIFICATIONS", "VIEW_MEMBERS", "VIEW_PAYMENTS"],
  },
  { to: "/settings", label: "Settings", icon: Settings, ownerOnly: true },
  { to: "/profile", label: "Owner Profile", icon: Shield },
];

export function AppShell() {
  const { user, hasPermission, hasAnyPermission, logout } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [online, setOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  if (!user) return null;

  const isOwner = user.role === "OWNER";
  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.ownerOnly) return isOwner;
    if (item.permission) return hasPermission(item.permission);
    if (item.anyPermissions) return hasAnyPermission(...item.anyPermissions);
    return true;
  }).map((item) =>
    item.to === "/profile" && user.role === "STAFF"
      ? { ...item, label: "My Profile" }
      : item,
  );

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-3 w-3 rounded-xs bg-primary" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold tracking-tight text-foreground">
                {clientEnv.appName}
              </p>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                {user.role} CONSOLE
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="space-y-1 p-3">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-border p-4">
        <div className="rounded-md border border-border bg-secondary/60 px-3 py-2.5">
          <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
          <p className="font-mono text-xs text-muted-foreground">{user.phone}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            aria-label="Toggle color theme"
            className="flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            {resolvedTheme === "dark" ? (
              <>
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-card lg:block">
        <div className="sticky top-0 h-dvh overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 border-r border-border bg-card">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-foreground lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
              Asia/Kolkata · INR
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 font-mono text-[11px] uppercase ${
                online
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400"
              }`}
            >
              {online ? (
                <Wifi className="h-3 w-3" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{online ? "Online" : "Offline"}</span>
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
