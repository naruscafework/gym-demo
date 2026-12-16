import { Router } from "express";
import { attendanceRouter } from "./attendance.routes.js";
import { authRouter } from "./auth.routes.js";
import { dashboardRouter } from "./dashboard.routes.js";
import { expensesRouter } from "./expenses.routes.js";
import { healthRouter } from "./health.routes.js";
import { kioskRouter } from "./kiosk.routes.js";
import { memberPortalRouter } from "./memberPortal.routes.js";
import { membersRouter } from "./members.routes.js";
import { membershipsRouter } from "./memberships.routes.js";
import { notificationsRouter } from "./notifications.routes.js";
import { paymentsRouter } from "./payments.routes.js";
import { plansRouter } from "./plans.routes.js";
import { reportsRouter } from "./reports.routes.js";
import { auditLogsRouter, settingsRouter } from "./settings.routes.js";
import { staffRouter } from "./staff.routes.js";

const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/members", membersRouter);
apiRouter.use("/plans", plansRouter);
apiRouter.use("/memberships", membershipsRouter);
apiRouter.use("/attendance", attendanceRouter);
apiRouter.use("/payments", paymentsRouter);
apiRouter.use("/staff", staffRouter);
apiRouter.use("/expenses", expensesRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/reports", reportsRouter);
apiRouter.use("/notifications", notificationsRouter);
apiRouter.use("/settings", settingsRouter);
apiRouter.use("/audit-logs", auditLogsRouter);
apiRouter.use("/member-portal", memberPortalRouter);
apiRouter.use("/kiosk", kioskRouter);

export { apiRouter };
