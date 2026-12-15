import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const DURATION_UNITS = ["DAYS", "WEEKS", "MONTHS", "YEARS"] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];

export const PLAN_CATEGORIES = [
  "MONTHLY",
  "QUARTERLY",
  "HALF_YEARLY",
  "YEARLY",
  "CUSTOM",
] as const;

const membershipPlanSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    planType: {
      type: String,
      enum: PLAN_CATEGORIES,
      required: true,
      default: "MONTHLY",
    },
    duration: {
      type: Number,
      required: true,
      min: 1,
    },
    durationUnit: {
      type: String,
      enum: DURATION_UNITS,
      required: true,
      default: "MONTHS",
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    joiningFee: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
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

membershipPlanSchema.index({ name: 1 }, { unique: true, name: "unique_plan_name" });
membershipPlanSchema.index({ isActive: 1, price: 1 }, { name: "plan_active_price" });

export type MembershipPlanDocument = InferSchemaType<typeof membershipPlanSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const MembershipPlan = mongoose.model("MembershipPlan", membershipPlanSchema);
