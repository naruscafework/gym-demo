import type { Request, Response } from "express";
import { Router } from "express";
import {
  authenticate,
  authorize,
  requireAnyPermission,
  requirePermission,
} from "../middleware/auth.js";
import { validateRequest } from "../middleware/validate.js";
import {
  checkInMember,
  checkOutMember,
  getAttendanceReport,
  getMemberAttendanceHistory,
  getTodayAttendance,
  listAttendanceHistory,
  searchMembersForAttendance,
  syncOfflineAttendanceQueue,
} from "../services/attendance.service.js";
import { correctAttendanceRecord } from "../services/kiosk.service.js";
import {
  checkInSchema,
  checkOutSchema,
  offlineAttendanceSyncSchema,
} from "../validators/gym.validators.js";
import { correctAttendanceSchema } from "../validators/kiosk.validators.js";

const attendanceRouter = Router();

attendanceRouter.use(authenticate);

attendanceRouter.get(
  "/today",
  requireAnyPermission("MARK_ATTENDANCE", "VIEW_MEMBERS"),
  async (_req: Request, res: Response) => {
    const data = await getTodayAttendance();
    res.status(200).json({ status: "ok", data });
  },
);

attendanceRouter.get(
  "/search",
  requirePermission("MARK_ATTENDANCE"),
  async (req: Request, res: Response) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const items = await searchMembersForAttendance(q);
    res.status(200).json({ status: "ok", data: { items } });
  },
);

attendanceRouter.get(
  "/report",
  requireAnyPermission("MARK_ATTENDANCE", "VIEW_REPORTS"),
  async (req: Request, res: Response) => {
    const from = typeof req.query.from === "string" ? req.query.from : undefined;
    const to = typeof req.query.to === "string" ? req.query.to : undefined;
    const daily = await getAttendanceReport(from, to);
    res.status(200).json({ status: "ok", data: { daily } });
  },
);

attendanceRouter.get(
  "/",
  requireAnyPermission("MARK_ATTENDANCE", "VIEW_REPORTS"),
  async (req: Request, res: Response) => {
    const data = await listAttendanceHistory(req.query as Record<string, unknown>);
    res.status(200).json({ status: "ok", data });
  },
);

attendanceRouter.get(
  "/member/:memberId",
  requireAnyPermission("MARK_ATTENDANCE", "VIEW_MEMBERS"),
  async (req: Request, res: Response) => {
    const items = await getMemberAttendanceHistory(String(req.params.memberId));
    res.status(200).json({ status: "ok", data: { items } });
  },
);

attendanceRouter.post(
  "/check-in",
  requirePermission("MARK_ATTENDANCE"),
  validateRequest({ body: checkInSchema }),
  async (req: Request, res: Response) => {
    const { memberId, notes } = req.body as { memberId: string; notes?: string };
    const record = await checkInMember(memberId, notes, req.auth!.userId, req.ip);
    res.status(201).json({
      status: "ok",
      message: "Member checked in.",
      data: { attendance: record },
    });
  },
);

attendanceRouter.post(
  "/check-out",
  requirePermission("MARK_ATTENDANCE"),
  validateRequest({ body: checkOutSchema }),
  async (req: Request, res: Response) => {
    const record = await checkOutMember(req.body, req.auth!.userId, req.ip);
    res.status(200).json({
      status: "ok",
      message: "Member checked out.",
      data: { attendance: record },
    });
  },
);

attendanceRouter.post(
  "/sync-offline",
  requirePermission("MARK_ATTENDANCE"),
  validateRequest({ body: offlineAttendanceSyncSchema }),
  async (req: Request, res: Response) => {
    const { items } = req.body as {
      items: Array<{
        memberId: string;
        dateKey: string;
        checkInAt: Date;
        clientQueueId: string;
        notes?: string;
      }>;
    };
    const result = await syncOfflineAttendanceQueue(items, req.auth!.userId, req.ip);
    res.status(200).json({
      status: "ok",
      message: `Synchronized ${result.syncedCount} queued check-in(s).`,
      data: result,
    });
  },
);

attendanceRouter.patch(
  "/:id/correct",
  authorize("OWNER"),
  validateRequest({ body: correctAttendanceSchema }),
  async (req: Request, res: Response) => {
    const attendance = await correctAttendanceRecord(
      String(req.params.id),
      req.body,
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Attendance record corrected with audit log.",
      data: { attendance },
    });
  },
);

export { attendanceRouter };
