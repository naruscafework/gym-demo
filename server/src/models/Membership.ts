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
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    discount: {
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
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

membershipSchema.index({ member: 1, status: 1 }, { name: "membership_member_status" });
membershipSchema.index({ endDate: 1 }, { name: "membership_end_date" });

export type MembershipDocument = InferSchemaType<typeof membershipSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Membership = mongoose.model("Membership", membershipSchema);
