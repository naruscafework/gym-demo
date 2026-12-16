import Dexie, { type Table } from "dexie";
import type { MemberStatus } from "@/types/gym";

export interface KioskDeviceConfig {
  key: "device" | "meta";
  deviceCode?: string;
  name?: string;
  location?: string;
  deviceCredential?: string;
  gymName?: string;
  revoked?: boolean;
  directoryUpdatedAt?: string;
  lastSyncAt?: string;
  lastSyncMessage?: string;
  apiBaseUrl?: string;
}

export interface KioskPinVerifier {
  saltHex: string;
  hashHex: string;
  iterations: number;
}

export interface KioskCachedMember {
  id: string;
  memberId: string;
  fullName: string;
  phoneHash: string;
  phoneLast4: string;
  phoneMasked: string;
  membershipStatus: MemberStatus;
  currentMembershipEndDateKey: string | null;
  hasPin: boolean;
  pinVerifier: KioskPinVerifier | null;
  todayAttendance: {
    id?: string;
    dateKey: string;
    status: "PRESENT" | "CHECKED_OUT";
    checkInAt: string;
    checkOutAt?: string;
  } | null;
}

export type KioskLocalEventType = "CHECK_IN" | "CHECK_OUT";
export type KioskLocalSyncStatus = "PENDING" | "SYNCED" | "CONFLICT" | "REJECTED";

export interface KioskAttendanceEventRecord {
  eventId: string;
  memberId: string;
  memberCode: string;
  fullName: string;
  eventType: KioskLocalEventType;
  deviceId: string;
  deviceTimestamp: string;
  dateKey: string;
  timezone: "Asia/Kolkata";
  source: "KIOSK_ONLINE" | "KIOSK_OFFLINE";
  syncStatus: KioskLocalSyncStatus;
  serverReceivedAt?: string;
  conflictReason?: string;
}

export interface KioskPinAttemptRecord {
  memberId: string;
  failedCount: number;
  lockedUntilMs: number;
}

class WarriorGymKioskDB extends Dexie {
  config!: Table<KioskDeviceConfig, string>;
  members!: Table<KioskCachedMember, string>;
  events!: Table<KioskAttendanceEventRecord, string>;
  pinAttempts!: Table<KioskPinAttemptRecord, string>;

  constructor() {
    super("warrior_gym_kiosk");
    this.version(1).stores({
      config: "&key",
      members: "&id, memberId, phoneLast4, membershipStatus",
      events: "&eventId, memberId, syncStatus, deviceTimestamp",
      pinAttempts: "&memberId",
    });
  }
}

export const kioskDb = new WarriorGymKioskDB();
