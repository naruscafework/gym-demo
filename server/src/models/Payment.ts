import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_RECORD_TYPES = ["PAYMENT", "CORRECTION", "REFUND"] as const;
export type PaymentRecordType = (typeof PAYMENT_RECORD_TYPES)[number];

export const PAYMENT_RECORD_STATUSES = ["COMPLETED", "CORRECTED", "REFUNDED"] as const;

const paymentSchema = new Schema(
  {
    receiptNumber: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: 40,
      default: undefined,
    },
    member: {
      type: Schema.Types.ObjectId,
      ref: "Member",
      required: true,
    },
    membership: {
      type: Schema.Types.ObjectId,
      ref: "Membership",
      default: undefined,
    },
    recordType: {
      type: String,
      enum: PAYMENT_RECORD_TYPES,
      required: true,
      default: "PAYMENT",
    },
    status: {
      type: String,
      enum: PAYMENT_RECORD_STATUSES,
      required: true,
      default: "COMPLETED",
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    // Positive for PAYMENT / positive correction; negative for REFUND / downward correction.
    signedDelta: {
      type: Number,
      required: true,
    },
    totalAmountSnapshot: {
      type: Number,
      min: 0,
      default: undefined,
    },
    balanceAfter: {
      type: Number,
      min: 0,
      default: undefined,
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
    },
    paymentDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    dateKey: {
      type: String,
      required: true,
    },
    transactionReference: {
      type: String,
      trim: true,
      maxlength: 120,
      default: undefined,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
    },
    relatedPayment: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
      default: undefined,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: undefined,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    toJSON: { virtuals: true },
  },
);

paymentSchema.index({ member: 1, paymentDate: -1 }, { name: "payment_member_date" });
paymentSchema.index({ dateKey: -1, recordType: 1 }, { name: "payment_datekey_type" });
paymentSchema.index({ membership: 1, createdAt: -1 }, { name: "payment_membership_date" });
paymentSchema.index({ recordedBy: 1, createdAt: -1 }, { name: "payment_recorded_by" });
paymentSchema.index(
  { idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
    name: "unique_payment_idempotency",
  },
);
paymentSchema.index(
  { receiptNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { receiptNumber: { $type: "string" } },
    name: "unique_payment_receipt",
  },
);

export type PaymentDocument = InferSchemaType<typeof paymentSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Payment = mongoose.model("Payment", paymentSchema);
