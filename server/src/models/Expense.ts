import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { PAYMENT_METHODS } from "./Payment.js";

export const EXPENSE_CATEGORIES = [
  "RENT",
  "ELECTRICITY",
  "EQUIPMENT",
  "MAINTENANCE",
  "STAFF_SALARY",
  "CLEANING",
  "OTHER",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

const receiptAttachmentSchema = new Schema(
  {
    fileName: { type: String, trim: true, maxlength: 160, default: undefined },
    reference: { type: String, trim: true, maxlength: 200, default: undefined },
  },
  { _id: false },
);

const expenseSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    expenseDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    dateKey: {
      type: String,
      required: true,
      trim: true,
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    receiptAttachment: {
      type: receiptAttachmentSchema,
      default: undefined,
    },
    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    editedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },
    editedAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: { virtuals: true },
  },
);

expenseSchema.index({ dateKey: -1, category: 1 }, { name: "expense_date_category" });
expenseSchema.index({ category: 1, expenseDate: -1 }, { name: "expense_category_date" });
expenseSchema.index({ recordedBy: 1, createdAt: -1 }, { name: "expense_recorded_by" });

export type ExpenseDocument = InferSchemaType<typeof expenseSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Expense = mongoose.model("Expense", expenseSchema);
