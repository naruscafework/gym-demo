import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "OTHER"] as const;

const paymentSchema = new Schema(
  {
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
    amount: {
      type: Number,
      required: true,
      min: 0.01,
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
    transactionReference: {
      type: String,
      trim: true,
      maxlength: 120,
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
  },
);

paymentSchema.index({ member: 1, paymentDate: -1 }, { name: "payment_member_date" });
paymentSchema.index({ recordedBy: 1, createdAt: -1 }, { name: "payment_recorded_by" });

export type PaymentDocument = InferSchemaType<typeof paymentSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Payment = mongoose.model("Payment", paymentSchema);
