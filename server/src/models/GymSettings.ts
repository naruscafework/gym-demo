import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import {
  DEFAULT_STAFF_PERMISSIONS,
  STAFF_PERMISSIONS,
} from "../constants/permissions.js";

const gymSettingsSchema = new Schema(
  {
    key: {
      type: String,
      required: true,
      default: "DEFAULT",
    },
    gymName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      default: "Warrior Gym",
    },
    contactPhone: {
      type: String,
      trim: true,
      maxlength: 24,
      default: "",
    },
    contactEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: "",
    },
    address: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 10,
      default: "INR",
    },
    timezone: {
      type: String,
      required: true,
      trim: true,
      default: "Asia/Kolkata",
    },
    expiryReminderDays: {
      type: Number,
      required: true,
      min: 1,
      max: 60,
      default: 7,
    },
    enableExpiringSoonAlerts: {
      type: Boolean,
      required: true,
      default: true,
    },
    enableExpiredAlerts: {
      type: Boolean,
      required: true,
      default: true,
    },
    enableOutstandingFeeAlerts: {
      type: Boolean,
      required: true,
      default: true,
    },
    receiptPrefix: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 16,
      default: "WG-RCP",
    },
    receiptFooterNote: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "Thank you for training with Warrior Gym.",
    },
    defaultStaffPermissions: {
      type: [String],
      enum: STAFF_PERMISSIONS,
      required: true,
      default: () => [...DEFAULT_STAFF_PERMISSIONS],
    },
    kioskMaintenancePinHash: {
      type: String,
      select: false,
      default: undefined,
    },
    kioskMaintenancePinUpdatedAt: {
      type: Date,
      default: undefined,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

gymSettingsSchema.index({ key: 1 }, { unique: true, name: "unique_settings_key" });

export type GymSettingsDocument = HydratedDocument<
  InferSchemaType<typeof gymSettingsSchema>
> & {
  updatedAt?: Date;
};

export const GymSettings = mongoose.model("GymSettings", gymSettingsSchema);
