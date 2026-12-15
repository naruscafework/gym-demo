import { todayDateKeyIST } from "@/lib/format";

const QUEUE_STORAGE_KEY = "warrior_gym_offline_attendance_queue";

export interface QueuedCheckInItem {
  clientQueueId: string;
  memberId: string;
  memberCode: string;
  fullName: string;
  dateKey: string;
  checkInAt: string;
  notes?: string;
}

export function getQueuedCheckIns(): QueuedCheckInItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as QueuedCheckInItem[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineCheckIn(params: {
  memberId: string;
  memberCode: string;
  fullName: string;
  notes?: string;
}): QueuedCheckInItem {
  const current = getQueuedCheckIns();
  const dateKey = todayDateKeyIST();

  const existing = current.find(
    (item) => item.memberId === params.memberId && item.dateKey === dateKey,
  );
  if (existing) {
    return existing;
  }

  const nextItem: QueuedCheckInItem = {
    clientQueueId:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `offline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    memberId: params.memberId,
    memberCode: params.memberCode,
    fullName: params.fullName,
    dateKey,
    checkInAt: new Date().toISOString(),
    ...(params.notes ? { notes: params.notes } : {}),
  };

  localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify([...current, nextItem]));
  return nextItem;
}

export function removeQueuedCheckIns(queueIds: string[]): void {
  const removeSet = new Set(queueIds);
  const remaining = getQueuedCheckIns().filter((item) => !removeSet.has(item.clientQueueId));
  localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(remaining));
}
