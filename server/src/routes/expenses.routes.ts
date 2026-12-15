import type { Request, Response } from "express";
import { Router } from "express";
import mongoose from "mongoose";
import {
  authenticate,
  requireAnyPermission,
  requirePermission,
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { validateRequest } from "../middleware/validate.js";
import { Expense, type ExpenseCategory } from "../models/Expense.js";
import type { PaymentMethod } from "../models/Payment.js";
import { recordAuditLog } from "../services/audit.service.js";
import {
  getKolkataDateKey,
  getKolkataMonthKey,
  getMonthDateKeyRange,
  isValidDateKey,
  kolkataStartOfDay,
} from "../utils/date.js";
import { escapeRegex } from "../utils/idGenerator.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";
import {
  createExpenseSchema,
  updateExpenseSchema,
} from "../validators/gym.validators.js";

const expensesRouter = Router();

expensesRouter.use(authenticate);

expensesRouter.get(
  "/",
  requireAnyPermission("VIEW_EXPENSES", "VIEW_REPORTS"),
  async (req: Request, res: Response) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const category =
      typeof req.query.category === "string"
        ? req.query.category.trim().toUpperCase()
        : "ALL";
    const from =
      typeof req.query.from === "string" && isValidDateKey(req.query.from)
        ? req.query.from
        : undefined;
    const to =
      typeof req.query.to === "string" && isValidDateKey(req.query.to)
        ? req.query.to
        : undefined;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const filter: Record<string, unknown> = {};
    if (category && category !== "ALL") filter.category = category;
    if (from || to) {
      filter.dateKey = {
        ...(from ? { $gte: from } : {}),
        ...(to ? { $lte: to } : {}),
      };
    }
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ title: regex }, { description: regex }];
    }

    const todayKey = getKolkataDateKey();
    const monthRange = getMonthDateKeyRange(getKolkataMonthKey());

    const [items, total, filteredAgg, todayAgg, monthAgg] = await Promise.all([
      Expense.find(filter)
        .populate("recordedBy", "name role")
        .populate("editedBy", "name role")
        .sort({ dateKey: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Expense.countDocuments(filter),
      Expense.aggregate([
        { $match: filter },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Expense.aggregate([
        { $match: { dateKey: todayKey } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Expense.aggregate([
        { $match: { dateKey: { $gte: monthRange.startKey, $lte: monthRange.endKey } } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);

    res.status(200).json({
      status: "ok",
      data: {
        items: items.map((e) => ({
          id: e._id.toString(),
          title: e.title,
          category: e.category,
          amount: e.amount,
          dateKey: e.dateKey,
          expenseDate: e.expenseDate,
          paymentMethod: e.paymentMethod,
          description: e.description,
          receiptAttachment: e.receiptAttachment,
          recordedBy: e.recordedBy,
          editedBy: e.editedBy,
          editedAt: e.editedAt,
          createdAt: e.createdAt,
        })),
        summary: {
          filteredTotal: (filteredAgg[0]?.total as number | undefined) ?? 0,
          todayExpenses: (todayAgg[0]?.total as number | undefined) ?? 0,
          monthlyExpenses: (monthAgg[0]?.total as number | undefined) ?? 0,
        },
        pagination: buildPaginationMeta(page, limit, total),
      },
    });
  },
);

expensesRouter.get(
  "/report",
  requireAnyPermission("VIEW_EXPENSES", "VIEW_REPORTS"),
  async (req: Request, res: Response) => {
    const from =
      typeof req.query.from === "string" && isValidDateKey(req.query.from)
        ? req.query.from
        : undefined;
    const to =
      typeof req.query.to === "string" && isValidDateKey(req.query.to)
        ? req.query.to
        : undefined;

    const match: Record<string, unknown> = {};
    if (from || to) {
      match.dateKey = {
        ...(from ? { $gte: from } : {}),
        ...(to ? { $lte: to } : {}),
      };
    }

    const [byCategory, byDay] = await Promise.all([
      Expense.aggregate([
        { $match: match },
        {
          $group: {
            _id: "$category",
            totalAmount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
        { $sort: { totalAmount: -1 } },
      ]),
      Expense.aggregate([
        { $match: match },
        {
          $group: {
            _id: "$dateKey",
            totalAmount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 60 },
      ]),
    ]);

    res.status(200).json({
      status: "ok",
      data: {
        byCategory: byCategory.map((c) => ({
          category: c._id as string,
          totalAmount: c.totalAmount as number,
          count: c.count as number,
        })),
        byDay: byDay.map((d) => ({
          dateKey: d._id as string,
          totalAmount: d.totalAmount as number,
          count: d.count as number,
        })),
      },
    });
  },
);

expensesRouter.post(
  "/",
  requirePermission("RECORD_EXPENSES"),
  validateRequest({ body: createExpenseSchema }),
  async (req: Request, res: Response) => {
    const body = req.body as {
      title: string;
      category: ExpenseCategory;
      amount: number;
      date?: string;
      paymentMethod: PaymentMethod;
      description?: string;
      receiptAttachment?: { fileName?: string; reference?: string };
    };

    const dateKey = body.date ?? getKolkataDateKey();
    const expense = await Expense.create({
      title: body.title,
      category: body.category,
      amount: Number(body.amount.toFixed(2)),
      dateKey,
      expenseDate: kolkataStartOfDay(dateKey),
      paymentMethod: body.paymentMethod,
      description: body.description ?? "",
      ...(body.receiptAttachment ? { receiptAttachment: body.receiptAttachment } : {}),
      recordedBy: new mongoose.Types.ObjectId(req.auth!.userId),
    });

    await recordAuditLog({
      userId: req.auth!.userId,
      action: "EXPENSE_CREATED",
      entityType: "Expense",
      entityId: expense._id.toString(),
      metadata: { title: expense.title, category: expense.category, amount: expense.amount, dateKey },
      ipAddress: req.ip,
    });

    res.status(201).json({
      status: "ok",
      message: "Expense recorded.",
      data: {
        expense: {
          id: expense._id.toString(),
          title: expense.title,
          category: expense.category,
          amount: expense.amount,
          dateKey: expense.dateKey,
          paymentMethod: expense.paymentMethod,
          description: expense.description,
        },
      },
    });
  },
);

expensesRouter.patch(
  "/:id",
  requirePermission("RECORD_EXPENSES"),
  validateRequest({ body: updateExpenseSchema }),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid expense identifier.", 400, "INVALID_IDENTIFIER");
    }

    const existing = await Expense.findById(id);
    if (!existing) {
      throw new AppError("Expense not found.", 404, "EXPENSE_NOT_FOUND");
    }

    const body = req.body as Record<string, unknown>;
    const previousSnapshot = {
      title: existing.title,
      category: existing.category,
      amount: existing.amount,
      dateKey: existing.dateKey,
    };

    if (typeof body.title === "string") existing.title = body.title;
    if (typeof body.category === "string") existing.category = body.category as typeof existing.category;
    if (typeof body.amount === "number") existing.amount = Number(body.amount.toFixed(2));
    if (typeof body.date === "string") {
      existing.dateKey = body.date;
      existing.expenseDate = kolkataStartOfDay(body.date);
    }
    if (typeof body.paymentMethod === "string") {
      existing.paymentMethod = body.paymentMethod as typeof existing.paymentMethod;
    }
    if (typeof body.description === "string") existing.description = body.description;
    if (body.receiptAttachment !== undefined) {
      existing.receiptAttachment = body.receiptAttachment as typeof existing.receiptAttachment;
    }

    existing.editedBy = new mongoose.Types.ObjectId(req.auth!.userId);
    existing.editedAt = new Date();
    await existing.save();

    await recordAuditLog({
      userId: req.auth!.userId,
      action: "EXPENSE_UPDATED",
      entityType: "Expense",
      entityId: existing._id.toString(),
      metadata: {
        before: previousSnapshot,
        after: {
          title: existing.title,
          category: existing.category,
          amount: existing.amount,
          dateKey: existing.dateKey,
        },
      },
      ipAddress: req.ip,
    });

    res.status(200).json({
      status: "ok",
      message: "Expense updated.",
      data: {
        expense: {
          id: existing._id.toString(),
          title: existing.title,
          category: existing.category,
          amount: existing.amount,
          dateKey: existing.dateKey,
          paymentMethod: existing.paymentMethod,
          description: existing.description,
          editedAt: existing.editedAt,
        },
      },
    });
  },
);

export { expensesRouter };
