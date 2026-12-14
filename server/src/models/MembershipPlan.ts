import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const DURATION_UNITS = ["DAYS", "WEEKS", "MONTHS", "YEARS"] as const;

const membershipPlanSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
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
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

membershipPlanSchema.index({ name: 1 }, { unique: true, name: "unique_plan_name" });
membershipPlanSchema.index({ isActive: 1, price: 1 }, { name: "plan_active_price" });

export type MembershipPlanDocument = InferSchemaType<typeof membershipPlanSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const MembershipPlan = mongoose.model("MembershipPlan", membershipPlanSchema);
