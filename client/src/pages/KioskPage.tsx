import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CloudOff,
  Delete,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  Tablet,
  Wifi,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/shared/States";
import { formatDateTimeIST, formatTimeIST, todayDateKeyIST } from "@/lib/format";
import { kioskDb, type KioskAttendanceEventRecord, type KioskCachedMember, type KioskDeviceConfig } from "@/lib/kioskDb";
import {
  activateKioskTablet,
  flushKioskSyncQueue,
  getKioskDeviceConfig,
  getKioskSyncSummary,
  recordLocalAttendanceEvent,
  refreshKioskDirectory,
  registerKioskServiceWorker,
  searchKioskDirectory,
  unpairKioskTabletLocally,
  verifyKioskMemberPin,
  verifyMaintenancePinOnServer,
  type KioskSyncStateLabel,
} from "@/lib/kioskService";

type KioskStep = "loading" | "activate" | "search" | "pin" | "action" | "success" | "maintenance";

const INACTIVITY_RESET_MS = 25_000;
const POST_ACTION_RESET_MS = 4_000;

export function KioskPage() {
  const [step, setStep] = useState<KioskStep>("loading");
  const [deviceConfig, setDeviceConfig] = useState<KioskDeviceConfig | null>(null);
  const [syncSummary, setSyncSummary] = useState<{
    state: KioskSyncStateLabel;
    pendingCount: number;
    conflictCount: number;
    lastSyncAt?: string;
    directoryUpdatedAt?: string;
    revoked: boolean;
  }>({ state: "SYNCED", pendingCount: 0, conflictCount: 0, revoked: false });

  // Tablet activation inputs
  const [actDeviceCode, setActDeviceCode] = useState("");
  const [actCode, setActCode] = useState("");
  const [actBusy, setActBusy] = useState(false);
  const [actError, setActError] = useState<string | null>(null);

  // Member search state
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<KioskCachedMember[]>([]);
  const [selectedMember, setSelectedMember] = useState<KioskCachedMember | null>(null);

  // Member PIN state
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);

  // Action & success state
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    event: KioskAttendanceEventRecord;
    onlineAtSubmit: boolean;
  } | null>(null);

  // Owner-PIN protected maintenance modal state
  const [maintPromptOpen, setMaintPromptOpen] = useState(false);
  const [maintPin, setMaintPin] = useState("");
  const [maintError, setMaintError] = useState<string | null>(null);
  const [maintBusy, setMaintBusy] = useState(false);
  const [maintEvents, setMaintEvents] = useState<KioskAttendanceEventRecord[]>([]);
  const [confirmUnpair, setConfirmUnpair] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const holdTimerRef = useRef<number | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);

  const reloadStatusAndDirectory = useCallback(async () => {
    const [cfg, summary] = await Promise.all([
      getKioskDeviceConfig(),
      getKioskSyncSummary(),
    ]);
    setDeviceConfig(cfg ?? null);
    setSyncSummary(summary);
    return cfg;
  }, []);

  const returnToSearchHome = useCallback(async () => {
    setSelectedMember(null);
    setPinInput("");
    setPinError(null);
    setActionError(null);
    setSuccessInfo(null);
    setQuery("");
    setStep("search");
    const items = await searchKioskDirectory("");
    setResults(items);
    await reloadStatusAndDirectory();
    window.setTimeout(() => searchInputRef.current?.focus(), 60);
  }, [reloadStatusAndDirectory]);

  const runSyncCycle = useCallback(async () => {
    const cfg = await getKioskDeviceConfig();
    if (!cfg?.deviceCredential) return;
    try {
      if (navigator.onLine) {
        await flushKioskSyncQueue();
        await refreshKioskDirectory();
      }
    } catch {
      // Offline / transient network errors are reflected safely via getKioskSyncSummary.
    } finally {
      await reloadStatusAndDirectory();
      if (step === "search") {
        const refreshedList = await searchKioskDirectory(query);
        setResults(refreshedList);
      }
    }
  }, [query, reloadStatusAndDirectory, step]);

  // Initial mount: register safe PWA service worker, read IndexedDB config, trigger sync.
  useEffect(() => {
    void registerKioskServiceWorker();

    let active = true;
    void (async () => {
      const cfg = await reloadStatusAndDirectory();
      if (!active) return;
      if (!cfg?.deviceCredential) {
        setStep("activate");
        return;
      }
      const cached = await searchKioskDirectory("");
      if (!active) return;
      setResults(cached);
      setStep("search");
      void runSyncCycle();
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Multi-trigger synchronization: online, focus, visibilitychange, 45s interval, SW messages.
  useEffect(() => {
    const onOnline = () => void runSyncCycle();
    const onOffline = () => void reloadStatusAndDirectory();
    const onFocus = () => void runSyncCycle();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void runSyncCycle();
      }
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "WARRIOR_KIOSK_BG_SYNC") {
        void runSyncCycle();
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    navigator.serviceWorker?.addEventListener("message", onSwMessage);

    const intervalId = window.setInterval(() => {
      void runSyncCycle();
    }, 45_000);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
      window.clearInterval(intervalId);
    };
  }, [runSyncCycle, reloadStatusAndDirectory]);

  // Search cached Dexie directory offline/online cleanly.
  useEffect(() => {
    if (step !== "search") return;
    let cancelled = false;
    void searchKioskDirectory(query).then((list) => {
      if (!cancelled) setResults(list);
    });
    return () => {
      cancelled = true;
    };
  }, [query, step]);

  // Inactivity-safe auto reset on member PIN & action screens, plus rapid reset after success.
  useEffect(() => {
    if (inactivityTimerRef.current) {
      window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }

    if (step === "pin" || step === "action") {
      inactivityTimerRef.current = window.setTimeout(() => {
        void returnToSearchHome();
      }, INACTIVITY_RESET_MS);
    } else if (step === "success") {
      inactivityTimerRef.current = window.setTimeout(() => {
        void returnToSearchHome();
      }, POST_ACTION_RESET_MS);
    }

    return () => {
      if (inactivityTimerRef.current) {
        window.clearTimeout(inactivityTimerRef.current);
      }
    };
  }, [step, pinInput, returnToSearchHome]);

  async function handleActivate(e: FormEvent) {
    e.preventDefault();
    setActError(null);
    setActBusy(true);
    try {
      await activateKioskTablet(actDeviceCode, actCode);
      setActDeviceCode("");
      setActCode("");
      await returnToSearchHome();
    } catch (err: unknown) {
      setActError(err instanceof Error ? err.message : "Failed to activate kiosk tablet.");
    } finally {
      setActBusy(false);
    }
  }

  function selectMember(member: KioskCachedMember) {
    setSelectedMember(member);
    setPinInput("");
    setPinError(null);
    setActionError(null);
    setStep("pin");
  }

  function appendDigit(digit: string) {
    setPinError(null);
    setPinInput((prev) => (prev.length < 6 ? `${prev}${digit}` : prev));
  }

  async function handleVerifyPin() {
    if (!selectedMember) return;
    if (!selectedMember.hasPin) {
      setPinError("Attendance PIN is not set for this profile. Ask the gym owner to set it.");
      return;
    }
    if (pinInput.length < 4) {
      setPinError("Enter your 4 to 6 digit attendance PIN.");
      return;
    }

    setPinBusy(true);
    setPinError(null);
    try {
      await verifyKioskMemberPin(selectedMember, pinInput);
      const latestMember = (await kioskDb.members.get(selectedMember.id)) ?? selectedMember;
      setSelectedMember(latestMember);
      setPinInput("");
      setStep("action");
    } catch (err: unknown) {
      setPinInput("");
      setPinError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setPinBusy(false);
    }
  }

  async function handleRecordAttendance(type: "CHECK_IN" | "CHECK_OUT") {
    if (!selectedMember) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const event = await recordLocalAttendanceEvent(selectedMember, type);
      setSuccessInfo({ event, onlineAtSubmit: navigator.onLine });
      setStep("success");
      await reloadStatusAndDirectory();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Unable to record attendance.");
    } finally {
      setActionBusy(false);
    }
  }

  function startMaintenanceHold() {
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      setMaintPin("");
      setMaintError(null);
      setMaintPromptOpen(true);
    }, 3000);
  }

  function cancelMaintenanceHold() {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }

  async function handleUnlockMaintenance(e: FormEvent) {
    e.preventDefault();
    setMaintBusy(true);
    setMaintError(null);
    try {
      await verifyMaintenancePinOnServer(maintPin.trim());
      const events = await kioskDb.events.orderBy("deviceTimestamp").reverse().limit(40).toArray();
      setMaintEvents(events);
      setMaintPromptOpen(false);
      setMaintPin("");
      setStep("maintenance");
    } catch (err: unknown) {
      setMaintError(
        err instanceof Error
          ? err.message
          : "Online owner verification is required for tablet maintenance.",
      );
    } finally {
      setMaintBusy(false);
    }
  }

  const todayKey = todayDateKeyIST();
  const syncBadge = (() => {
    switch (syncSummary.state) {
      case "OFFLINE":
        return {
          text: `Offline — ${syncSummary.pendingCount} record(s) saved on this tablet`,
          className: "border-amber-500/40 bg-amber-500/10 text-amber-300",
          icon: CloudOff,
        };
      case "SYNCING":
        return {
          text: `Syncing — uploading ${syncSummary.pendingCount} attendance record(s)`,
          className: "border-sky-500/40 bg-sky-500/10 text-sky-300",
          icon: RefreshCw,
        };
      case "SYNC_ISSUE":
        return {
          text: syncSummary.revoked
            ? "Sync issue — tablet authorization revoked"
            : `Sync issue — ${syncSummary.conflictCount} record(s) need attention`,
          className: "border-destructive/50 bg-destructive/15 text-destructive",
          icon: AlertTriangle,
        };
      default:
        return {
          text: "Synced — all records uploaded",
          className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
          icon: Wifi,
        };
    }
  })();
  const SyncIcon = syncBadge.icon;

  const isStaleDirectory =
    deviceConfig?.directoryUpdatedAt &&
    Date.now() - new Date(deviceConfig.directoryUpdatedAt).getTime() > 24 * 60 * 60 * 1000;

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground select-none">
      {/* Kiosk Header — NO dashboard sidebar, NO login/admin navigation links */}
      <header className="border-b border-border bg-card/80 px-4 py-3.5 sm:px-8">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-block h-3.5 w-3.5 rounded-xs bg-primary" aria-hidden="true" />
            <div>
              <h1 className="text-base font-semibold tracking-tight sm:text-lg">
                {deviceConfig?.gymName || "Warrior Gym"} · Attendance Kiosk
              </h1>
              {deviceConfig?.location && (
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  {deviceConfig.location} • {todayKey} IST
                </p>
              )}
            </div>
          </div>

          {step !== "activate" && step !== "loading" && (
            <div
              role="status"
              className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs ${syncBadge.className}`}
            >
              <SyncIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{syncBadge.text}</span>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-6 sm:px-8">
        {step === "loading" && (
          <div className="text-center font-mono text-sm text-muted-foreground">
            Initializing kiosk database...
          </div>
        )}

        {/* 1. First-Time Owner Device Activation */}
        {step === "activate" && (
          <Card className="mx-auto w-full max-w-md">
            <CardHeader>
              <div className="flex items-center gap-2 text-primary">
                <Tablet className="h-5 w-5" />
                <span className="font-mono text-xs uppercase tracking-[0.14em]">
                  Tablet Provisioning
                </span>
              </div>
              <CardTitle className="mt-2 text-2xl">Activate Attendance Kiosk</CardTitle>
              <p className="text-sm text-muted-foreground">
                Pair this dedicated Android tablet using the device code and one-time activation code
                generated from the Owner Dashboard.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleActivate} className="space-y-4">
                {actError && (
                  <div
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  >
                    {actError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="ksk-dev-code">Device Code *</Label>
                  <Input
                    id="ksk-dev-code"
                    required
                    placeholder="e.g. KSK-A1B2C3"
                    className="min-h-12 font-mono uppercase"
                    value={actDeviceCode}
                    onChange={(e) => setActDeviceCode(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ksk-act-code">One-Time Activation Code *</Label>
                  <Input
                    id="ksk-act-code"
                    required
                    placeholder="e.g. ABCD-EFGH"
                    className="min-h-12 font-mono uppercase"
                    value={actCode}
                    onChange={(e) => setActCode(e.target.value)}
                  />
                </div>

                <Button type="submit" variant="primary" className="min-h-12 w-full text-base" disabled={actBusy}>
                  {actBusy ? "Pairing Tablet..." : "Activate Kiosk Tablet"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {/* 2. Member Search Home Screen */}
        {step === "search" && (
          <div className="space-y-5">
            {isStaleDirectory && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                Offline member cache has not refreshed from the server in over 24 hours. Recent
                suspensions or renewals will update automatically once online.
              </div>
            )}

            <Card>
              <CardContent className="space-y-4 pt-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-semibold sm:text-2xl">
                      Member Check-In & Check-Out
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Search your name, Member ID, full phone number, or last 4 phone digits.
                    </p>
                  </div>
                </div>

                <div className="relative">
                  <Label htmlFor="kiosk-search-input" className="sr-only">
                    Search member profile
                  </Label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    ref={searchInputRef}
                    id="kiosk-search-input"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Type name, WG ID, or phone / last 4 digits..."
                    className="min-h-14 pr-12 pl-12 text-lg"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                      className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  )}
                </div>
              </CardContent>
            </Card>

            {results.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-card/50 p-10 text-center">
                <p className="text-base font-medium text-foreground">No matching member found</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Check spelling or ask the gym owner to add your profile and attendance PIN.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {results.map((member) => {
                  const att =
                    member.todayAttendance?.dateKey === todayKey ? member.todayAttendance : null;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => selectMember(member)}
                      className="flex min-h-24 cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-card px-5 py-4 text-left transition-colors hover:border-primary/60 hover:bg-secondary/60 active:scale-[0.99]"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-lg font-semibold text-foreground">
                          {member.fullName}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {member.memberId} • {member.phoneMasked}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <StatusBadge status={member.membershipStatus} />
                          {att && <StatusBadge status={att.status} />}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md bg-secondary px-3 py-2 font-mono text-xs font-medium text-foreground">
                        Select →
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 3. Individual Member Attendance PIN Screen */}
        {step === "pin" && selectedMember && (
          <Card className="mx-auto w-full max-w-md">
            <CardHeader className="space-y-3">
              <Button
                variant="ghost"
                size="sm"
                className="w-fit"
                onClick={() => void returnToSearchHome()}
              >
                <ArrowLeft className="h-4 w-4" /> Back to Search
              </Button>
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-muted-foreground">
                  {selectedMember.memberId} • {selectedMember.phoneMasked}
                </p>
                <CardTitle className="mt-1 text-2xl">{selectedMember.fullName}</CardTitle>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedMember.membershipStatus} />
                {selectedMember.todayAttendance?.dateKey === todayKey && (
                  <StatusBadge status={selectedMember.todayAttendance.status} />
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {!selectedMember.hasPin ? (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
                  Your kiosk attendance PIN has not been set yet. Ask the gym owner to configure your
                  individual 4–6 digit PIN.
                </div>
              ) : (
                <>
                  <div className="space-y-2 text-center">
                    <Label htmlFor="ksk-pin-display" className="font-mono text-xs uppercase text-muted-foreground">
                      Enter Personal Attendance PIN
                    </Label>
                    <div
                      id="ksk-pin-display"
                      className="flex min-h-14 items-center justify-center gap-3 rounded-md border border-input bg-secondary/40 px-4 font-mono text-2xl tracking-[0.45em]"
                    >
                      {pinInput.length > 0 ? "•".repeat(pinInput.length) : <span className="text-sm tracking-normal text-muted-foreground">4 to 6 digits</span>}
                    </div>
                  </div>

                  {pinError && (
                    <div
                      role="alert"
                      className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-center text-sm text-destructive"
                    >
                      {pinError}
                    </div>
                  )}

                  {/* Touchscreen PIN Keypad */}
                  <div className="grid grid-cols-3 gap-2.5">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        disabled={pinBusy}
                        onClick={() => appendDigit(digit)}
                        className="flex min-h-14 cursor-pointer items-center justify-center rounded-md border border-border bg-secondary text-xl font-semibold text-foreground hover:bg-secondary/70 active:bg-primary active:text-primary-foreground"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={pinBusy}
                      onClick={() => {
                        setPinInput("");
                        setPinError(null);
                      }}
                      className="flex min-h-14 cursor-pointer items-center justify-center rounded-md border border-border bg-secondary/50 text-xs font-mono uppercase text-muted-foreground hover:text-foreground"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      disabled={pinBusy}
                      onClick={() => appendDigit("0")}
                      className="flex min-h-14 cursor-pointer items-center justify-center rounded-md border border-border bg-secondary text-xl font-semibold text-foreground hover:bg-secondary/70 active:bg-primary active:text-primary-foreground"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      disabled={pinBusy}
                      onClick={() => setPinInput((prev) => prev.slice(0, -1))}
                      aria-label="Backspace"
                      className="flex min-h-14 cursor-pointer items-center justify-center rounded-md border border-border bg-secondary/50 text-foreground hover:bg-secondary/70"
                    >
                      <Delete className="h-5 w-5" />
                    </button>
                  </div>

                  <Button
                    type="button"
                    variant="primary"
                    disabled={pinBusy || pinInput.length < 4}
                    onClick={() => void handleVerifyPin()}
                    className="min-h-14 w-full text-base"
                  >
                    <KeyRound className="h-5 w-5" />
                    <span>{pinBusy ? "Verifying PIN..." : "Continue"}</span>
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* 4. Check-In / Check-Out Screen */}
        {step === "action" && selectedMember && (
          <Card className="mx-auto w-full max-w-lg">
            <CardHeader className="space-y-3">
              <Button
                variant="ghost"
                size="sm"
                className="w-fit"
                onClick={() => void returnToSearchHome()}
              >
                <ArrowLeft className="h-4 w-4" /> Cancel
              </Button>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-xs text-muted-foreground">
                    {selectedMember.memberId}
                  </p>
                  <CardTitle className="mt-1 text-3xl">{selectedMember.fullName}</CardTitle>
                </div>
                <StatusBadge status={selectedMember.membershipStatus} />
              </div>
              {selectedMember.currentMembershipEndDateKey && (
                <p className="font-mono text-xs text-muted-foreground">
                  Plan validity: ends {selectedMember.currentMembershipEndDateKey}
                </p>
              )}
            </CardHeader>

            <CardContent className="space-y-5">
              {actionError && (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                >
                  {actionError}
                </div>
              )}

              {selectedMember.membershipStatus === "EXPIRED" && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                  Your membership appears expired. Please renew with the gym owner soon.
                </div>
              )}

              {selectedMember.membershipStatus === "SUSPENDED" ? (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-4 text-base text-destructive">
                  Your profile is currently suspended. Attendance cannot be marked — please contact
                  the gym owner.
                </div>
              ) : (
                (() => {
                  const att =
                    selectedMember.todayAttendance?.dateKey === todayKey
                      ? selectedMember.todayAttendance
                      : null;

                  if (!att) {
                    return (
                      <Button
                        type="button"
                        variant="primary"
                        disabled={actionBusy}
                        onClick={() => void handleRecordAttendance("CHECK_IN")}
                        className="min-h-24 w-full text-2xl font-semibold"
                      >
                        <LogIn className="h-7 w-7" />
                        <span>{actionBusy ? "Saving Check-In..." : "CHECK IN"}</span>
                      </Button>
                    );
                  }

                  if (att.status === "PRESENT") {
                    return (
                      <div className="space-y-4">
                        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 font-mono text-sm text-emerald-300">
                          Checked in today at {formatTimeIST(att.checkInAt)}
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={actionBusy}
                          onClick={() => void handleRecordAttendance("CHECK_OUT")}
                          className="min-h-24 w-full border-2 border-primary text-2xl font-semibold"
                        >
                          <LogOut className="h-7 w-7" />
                          <span>{actionBusy ? "Saving Check-Out..." : "CHECK OUT"}</span>
                        </Button>
                      </div>
                    );
                  }

                  return (
                    <div className="rounded-md border border-border bg-secondary/50 p-5 text-center text-sm text-muted-foreground">
                      Today&apos;s session already completed ({formatTimeIST(att.checkInAt)} →{" "}
                      {formatTimeIST(att.checkOutAt)}).
                    </div>
                  );
                })()
              )}
            </CardContent>
          </Card>
        )}

        {/* 5. Instant Confirmation & Auto-Reset */}
        {step === "success" && successInfo && (
          <Card className="mx-auto w-full max-w-md border-emerald-500/40 text-center">
            <CardContent className="space-y-5 pt-8 pb-8">
              <CheckCircle2 className="mx-auto h-16 w-16 text-emerald-400" aria-hidden="true" />
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-emerald-400">
                  {successInfo.event.eventType === "CHECK_IN"
                    ? "Check-In Recorded"
                    : "Check-Out Recorded"}
                </p>
                <h2 className="mt-1 text-2xl font-semibold text-foreground">
                  {successInfo.event.fullName}
                </h2>
                <p className="mt-2 font-mono text-sm text-muted-foreground">
                  Time: {formatTimeIST(successInfo.event.deviceTimestamp)} IST
                </p>
              </div>

              <div className="rounded-md border border-border bg-secondary/40 px-4 py-2.5 text-xs text-muted-foreground">
                {successInfo.onlineAtSubmit
                  ? "Saved on tablet & synchronizing with server."
                  : "Offline mode — saved securely on this tablet and queued for automatic sync."}
              </div>

              <Button
                type="button"
                variant="primary"
                className="min-h-12 w-full"
                onClick={() => void returnToSearchHome()}
              >
                Done (Returning Automatically)
              </Button>
            </CardContent>
          </Card>
        )}

        {/* 6. Owner-PIN Protected Maintenance Diagnostics View (No Dashboard Routes) */}
        {step === "maintenance" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">Kiosk Maintenance Panel</h2>
                <p className="font-mono text-xs text-muted-foreground">
                  Device {deviceConfig?.deviceCode} • Last Sync:{" "}
                  {deviceConfig?.lastSyncAt
                    ? formatDateTimeIST(deviceConfig.lastSyncAt)
                    : "Not synced yet"}
                </p>
              </div>
              <Button variant="primary" onClick={() => void returnToSearchHome()}>
                Return to Member Kiosk
              </Button>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => void runSyncCycle()}>
                <RefreshCw className="h-4 w-4" /> Sync Queue & Directory Now
              </Button>
              <Button variant="ghost" onClick={() => setConfirmUnpair(true)}>
                Unpair This Tablet
              </Button>
            </div>

            {confirmUnpair && (
              <Card className="border-destructive/50">
                <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
                  <p className="text-sm text-foreground">
                    Clear tablet provisioning credentials? Unsynced attendance events stay in local
                    database until repaired or inspected.
                  </p>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setConfirmUnpair(false)}>
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        await unpairKioskTabletLocally();
                        setConfirmUnpair(false);
                        setDeviceConfig(null);
                        setStep("activate");
                      }}
                    >
                      Confirm Unpair
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Local Tablet Event Queue (Latest 40)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {maintEvents.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No kiosk events recorded locally.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead className="border-b border-border font-mono uppercase text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-3">Member</th>
                          <th className="py-2 pr-3">Event</th>
                          <th className="py-2 pr-3">Device Time (IST)</th>
                          <th className="py-2 pr-3">Sync Status</th>
                          <th className="py-2">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {maintEvents.map((evt) => (
                          <tr key={evt.eventId}>
                            <td className="py-2 pr-3 font-medium">
                              {evt.fullName} ({evt.memberCode})
                            </td>
                            <td className="py-2 pr-3 font-mono">{evt.eventType}</td>
                            <td className="py-2 pr-3 font-mono text-muted-foreground">
                              {formatDateTimeIST(evt.deviceTimestamp)}
                            </td>
                            <td className="py-2 pr-3">
                              <StatusBadge status={evt.syncStatus} />
                            </td>
                            <td className="py-2 text-muted-foreground">
                              {evt.conflictReason || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </main>

      {/* Subtle footer with unadvertised long-press hold for maintenance unlock (no visible admin link) */}
      <footer className="border-t border-border px-4 py-2.5 text-center font-mono text-[11px] text-muted-foreground">
        <span
          onPointerDown={startMaintenanceHold}
          onPointerUp={cancelMaintenanceHold}
          onPointerLeave={cancelMaintenanceHold}
          onPointerCancel={cancelMaintenanceHold}
          className="cursor-default"
        >
          {deviceConfig?.deviceCode
            ? `Device ${deviceConfig.deviceCode} · Offline-First Attendance Terminal`
            : "Warrior Gym Dedicated Kiosk"}
        </span>
      </footer>

      {/* Owner-controlled server-verified Maintenance PIN dialog */}
      {maintPromptOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Kiosk Maintenance Unlock"
        >
          <Card className="w-full max-w-sm">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Lock className="h-4 w-4 text-primary" /> Tablet Maintenance
                </CardTitle>
                <button
                  type="button"
                  onClick={() => setMaintPromptOpen(false)}
                  aria-label="Close"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Verified online against Owner maintenance PIN.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUnlockMaintenance} className="space-y-4">
                {maintError && (
                  <p className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {maintError}
                  </p>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="maint-pin-input">Owner Maintenance PIN</Label>
                  <Input
                    id="maint-pin-input"
                    type="password"
                    inputMode="numeric"
                    required
                    value={maintPin}
                    onChange={(e) => setMaintPin(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setMaintPromptOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm" disabled={maintBusy}>
                    {maintBusy ? "Verifying..." : "Unlock"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
