import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const KIOSK_DEVICE_STATUSES = [
  "PENDING_ACTIVATION",
  "ACTIVE",
  "REVOKED",
] as const;

const kioskDeviceSchema = new Schema(
  {
    deviceCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    location: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "Main Gym Entrance",
    },
    status: {
      type: String,
      enum: KIOSK_DEVICE_STATUSES,
      required: true,
      default: "PENDING_ACTIVATION",
    },
    activationCodeHash: {
      type: String,
      select: false,
      default: undefined,
    },
    activationCodeExpiresAt: {
      type: Date,
      default: undefined,
    },
    deviceTokenHash: {
      type: String,
      select: false,
      default: undefined,
    },
    activatedAt: {
      type: Date,
      default: undefined,
    },
    revokedAt: {
      type: Date,
      default: undefined,
    },
    lastSeenAt: {
      type: Date,
      default: undefined,
    },
    lastSyncAt: {
      type: Date,
      default: undefined,
    },
    directoryRefreshedAt: {
      type: Date,
      default: undefined,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
    registeredBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    revokedBy: {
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

kioskDeviceSchema.index({ deviceCode: 1 }, { unique: true, name: "unique_kiosk_device_code" });
kioskDeviceSchema.index({ status: 1, createdAt: -1 }, { name: "kiosk_status_created" });
kioskDeviceSchema.index(
  { deviceTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { deviceTokenHash: { $type: "string" } },
    name: "unique_kiosk_token_hash",
  },
);

export type KioskDeviceDocument = InferSchemaType<typeof kioskDeviceSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const KioskDevice = mongoose.model("KioskDevice", kioskDeviceSchema);
