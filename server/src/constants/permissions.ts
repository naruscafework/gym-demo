export const STAFF_PERMISSIONS = [
  "VIEW_MEMBERS",
  "ADD_MEMBERS",
  "EDIT_MEMBERS",
  "MARK_ATTENDANCE",
  "VIEW_PAYMENTS",
  "RECORD_PAYMENTS",
  "MANAGE_MEMBERSHIPS",
  "VIEW_EXPENSES",
  "RECORD_EXPENSES",
  "VIEW_REPORTS",
  "VIEW_NOTIFICATIONS",
] as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export const DEFAULT_STAFF_PERMISSIONS: StaffPermission[] = [
  "VIEW_MEMBERS",
  "MARK_ATTENDANCE",
];

export const PERMISSION_LABELS: Record<StaffPermission, string> = {
  VIEW_MEMBERS: "View members & profiles",
  ADD_MEMBERS: "Register new members",
  EDIT_MEMBERS: "Edit / suspend members",
  MARK_ATTENDANCE: "Mark daily attendance",
  VIEW_PAYMENTS: "View payments & balances",
  RECORD_PAYMENTS: "Record manual payments",
  MANAGE_MEMBERSHIPS: "Assign, renew & extend memberships",
  VIEW_EXPENSES: "View gym expenses",
  RECORD_EXPENSES: "Record & edit expenses",
  VIEW_REPORTS: "View reports & CSV export",
  VIEW_NOTIFICATIONS: "View reminders & alerts",
};
