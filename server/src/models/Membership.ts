import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const MEMBERSHIP_PAYMENT_STATUSES = [
  "PENDING",
  "PARTIAL",
  "PAID",
  "REFUNDED",
] as const;

export const MEMBERSHIP_STATUSES = [
  "UPCOMING",
  "ACTIVE",
  "EXPIRED",
  "CANCELLED",
] as const;

const membershipSchema = new Schema(
  {
    member: {
      type: Schema.Types.ObjectId,
      ref: "Member",
      required: true,
    },
    plan: {
      type: Schema.Types.ObjectId,
      ref: "MembershipPlan",
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    startDateKey: {
      type: String,
      required: true,
    },
    endDateKey: {
      type: String,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    joiningFee: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    discount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    finalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    amountPaid: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    balanceDue: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    paymentStatus: {
      type: String,
      enum: MEMBERSHIP_PAYMENT_STATUSES,
      required: true,
      default: "PENDING",
    },
    status: {
      type: String,
      enum: MEMBERSHIP_STATUSES,
      required: true,
      default: "ACTIVE",
    },
    extensionDays: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    renewedFrom: {
      type: Schema.Types.ObjectId,
      ref: "Membership",
      default: undefined,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
    cancelledAt: {
      type: Date,
      default: undefined,
    },
    cancelledBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: undefined,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: { virtuals: true },
  },
);

membershipSchema.index({ member: 1, status: 1 }, { name: "membership_member_status" });
membershipSchema.index({ endDate: 1 }, { name: "membership_end_date" });
membershipSchema.index({ endDateKey: 1, status: 1 }, { name: "membership_endkey_status" });
membershipSchema.index({ balanceDue: 1, status: 1 }, { name: "membership_balance_status" });

export type MembershipDocument = InferSchemaType<typeof membershipSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Membership = mongoose.model("Membership", membershipSchema);
