import { z } from "zod";
import { GENDERS, MEMBER_STATUSES } from "../models/Member.js";
import { DURATION_UNITS, PLAN_CATEGORIES } from "../models/MembershipPlan.js";
import { PAYMENT_METHODS } from "../models/Payment.js";
import { EXPENSE_CATEGORIES } from "../models/Expense.js";
import { STAFF_PERMISSIONS } from "../constants/permissions.js";
import { isValidDateKey } from "../utils/date.js";
import { normalizePhone, strongPasswordSchema } from "./auth.validators.js";

const dateKeySchema = z
  .string()
  .trim()
  .refine(isValidDateKey, { message: "Date must be in YYYY-MM-DD format." });

const phoneRequiredSchema = z
  .string()
  .trim()
  .transform(normalizePhone)
  .refine((val) => /^\+?\d{10,15}$/.test(val), {
    message: "Phone number must contain 10 to 15 digits (optional leading +).",
  });

const optionalPhoneSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  phoneRequiredSchema.optional(),
);

const optionalEmailSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().toLowerCase().email("Invalid email address.").max(254).optional(),
);

const optionalDateSchema = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  z.coerce.date().optional(),
);

export const emergencyContactSchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    phone: optionalPhoneSchema,
    relation: z.string().trim().max(60).optional(),
  })
  .strict();

export const createMemberSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name is required.").max(120),
    phone: phoneRequiredSchema,
    email: optionalEmailSchema,
    age: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
      z.number().int().min(10).max(120).optional(),
    ),
    dateOfBirth: optionalDateSchema,
    gender: z.preprocess(
      (v) => (v === "" || v === null ? undefined : v),
      z.enum(GENDERS).optional(),
    ),
    address: z.string().trim().max(300).optional(),
    emergencyContact: emergencyContactSchema.optional(),
    joinedAt: optionalDateSchema,
    profileImage: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const updateMemberSchema = createMemberSchema
  .partial()
  .extend({
    membershipStatus: z.enum(MEMBER_STATUSES).optional(),
  })
  .strict();

export const suspendMemberSchema = z
  .object({
    reason: z.string().trim().min(3, "Suspension reason is required.").max(300),
  })
  .strict();

export const createPlanSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    planType: z.enum(PLAN_CATEGORIES).default("MONTHLY"),
    duration: z.coerce.number().int().min(1).max(3650),
    durationUnit: z.enum(DURATION_UNITS),
    price: z.coerce.number().min(0).max(1_000_000),
    joiningFee: z.coerce.number().min(0).max(100_000).default(0),
    description: z.string().trim().max(500).default(""),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updatePlanSchema = createPlanSchema.partial().strict();

export const updatePlanStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const assignMembershipSchema = z
  .object({
    memberId: z.string().trim().min(1),
    planId: z.string().trim().min(1),
    startDate: dateKeySchema.optional(),
    discount: z.coerce.number().min(0).max(1_000_000).default(0),
    initialPaidAmount: z.coerce.number().min(0).max(1_000_000).default(0),
    paymentMethod: z.enum(PAYMENT_METHODS).default("CASH"),
    transactionReference: z.string().trim().max(120).optional(),
    idempotencyKey: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const renewMembershipSchema = z
  .object({
    planId: z.string().trim().min(1).optional(),
    startDate: dateKeySchema.optional(),
    discount: z.coerce.number().min(0).max(1_000_000).default(0),
    initialPaidAmount: z.coerce.number().min(0).max(1_000_000).default(0),
    paymentMethod: z.enum(PAYMENT_METHODS).default("CASH"),
    transactionReference: z.string().trim().max(120).optional(),
    idempotencyKey: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const extendMembershipSchema = z
  .object({
    extraDays: z.coerce.number().int().min(1).max(365),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

export const cancelMembershipSchema = z
  .object({
    reason: z.string().trim().min(3, "Cancellation reason is required.").max(300),
  })
  .strict();

export const checkInSchema = z
  .object({
    memberId: z.string().trim().min(1),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

export const checkOutSchema = z
  .object({
    attendanceId: z.string().trim().min(1).optional(),
    memberId: z.string().trim().min(1).optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.attendanceId || v.memberId), {
    message: "Provide attendanceId or memberId to check out.",
  });

export const offlineAttendanceSyncSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            memberId: z.string().trim().min(1),
            dateKey: dateKeySchema,
            checkInAt: z.coerce.date(),
            clientQueueId: z.string().trim().min(6).max(100),
            notes: z.string().trim().max(300).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export const recordPaymentSchema = z
  .object({
    memberId: z.string().trim().min(1),
    membershipId: z.string().trim().min(1).optional(),
    amount: z.coerce.number().min(0.01).max(1_000_000),
    paymentMethod: z.enum(PAYMENT_METHODS),
    paymentDate: optionalDateSchema,
    transactionReference: z.string().trim().max(120).optional(),
    idempotencyKey: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const correctPaymentSchema = z
  .object({
    correctedAmount: z.coerce.number().min(0).max(1_000_000),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    reason: z.string().trim().min(3, "Correction reason is required.").max(300),
  })
  .strict();

export const refundPaymentSchema = z
  .object({
    amount: z.coerce.number().min(0.01).max(1_000_000),
    paymentMethod: z.enum(PAYMENT_METHODS).default("CASH"),
    reason: z.string().trim().min(3, "Refund reason is required.").max(300),
    transactionReference: z.string().trim().max(120).optional(),
  })
  .strict();

export const createStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    phone: phoneRequiredSchema,
    email: optionalEmailSchema,
    password: strongPasswordSchema,
    designation: z.string().trim().min(2).max(80),
    permissions: z.array(z.enum(STAFF_PERMISSIONS)).default([]),
    joiningDate: optionalDateSchema,
    salary: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
      z.number().min(0).max(10_000_000).optional(),
    ),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: phoneRequiredSchema.optional(),
    email: optionalEmailSchema,
    designation: z.string().trim().min(2).max(80).optional(),
    salary: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
      z.number().min(0).max(10_000_000).optional(),
    ),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const updateStaffPermissionsSchema = z
  .object({
    permissions: z.array(z.enum(STAFF_PERMISSIONS)),
  })
  .strict();

export const updateStaffStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const createExpenseSchema = z
  .object({
    title: z.string().trim().min(2).max(140),
    category: z.enum(EXPENSE_CATEGORIES),
    amount: z.coerce.number().min(0.01).max(10_000_000),
    date: dateKeySchema.optional(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    description: z.string().trim().max(500).default(""),
    receiptAttachment: z
      .object({
        fileName: z.string().trim().max(160).optional(),
        reference: z.string().trim().max(200).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const updateExpenseSchema = createExpenseSchema.partial().strict();

export const updateSettingsSchema = z
  .object({
    gymName: z.string().trim().min(2).max(120).optional(),
    contactPhone: z.string().trim().max(24).optional(),
    contactEmail: z.string().trim().max(254).optional(),
    address: z.string().trim().max(300).optional(),
    currency: z.string().trim().min(3).max(10).optional(),
    timezone: z.string().trim().min(3).max(64).optional(),
    expiryReminderDays: z.coerce.number().int().min(1).max(60).optional(),
    enableExpiringSoonAlerts: z.boolean().optional(),
    enableExpiredAlerts: z.boolean().optional(),
    enableOutstandingFeeAlerts: z.boolean().optional(),
    receiptPrefix: z.string().trim().min(2).max(16).optional(),
    receiptFooterNote: z.string().trim().max(300).optional(),
    defaultStaffPermissions: z.array(z.enum(STAFF_PERMISSIONS)).optional(),
  })
  .strict();
