import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const KIOSK_EVENT_TYPES = ["CHECK_IN", "CHECK_OUT"] as const;
export const KIOSK_EVENT_OUTCOMES = ["SYNCED", "CONFLICT", "REJECTED"] as const;
export const KIOSK_EVENT_SOURCES = ["KIOSK_ONLINE", "KIOSK_OFFLINE"] as const;

const kioskSyncEventSchema = new Schema(
  {
    eventId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    device: {
      type: Schema.Types.ObjectId,
      ref: "KioskDevice",
      required: true,
    },
    deviceCode: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    member: {
      type: Schema.Types.ObjectId,
      ref: "Member",
      default: undefined,
    },
    memberCode: {
      type: String,
      trim: true,
      maxlength: 32,
      default: undefined,
    },
    eventType: {
      type: String,
      enum: KIOSK_EVENT_TYPES,
      required: true,
    },
    dateKey: {
      type: String,
      required: true,
      trim: true,
    },
    deviceTimestamp: {
      type: Date,
      required: true,
    },
    serverReceivedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    timezone: {
      type: String,
      required: true,
      default: "Asia/Kolkata",
    },
    source: {
      type: String,
      enum: KIOSK_EVENT_SOURCES,
      required: true,
      default: "KIOSK_OFFLINE",
    },
    outcome: {
      type: String,
      enum: KIOSK_EVENT_OUTCOMES,
      required: true,
    },
    conflictReason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
    attendanceRecord: {
      type: Schema.Types.ObjectId,
      ref: "Attendance",
      default: undefined,
    },
    resolved: {
      type: Boolean,
      required: true,
      default: false,
    },
    resolvedAt: {
      type: Date,
      default: undefined,
    },
    resolvedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },
    resolutionNote: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    toJSON: { virtuals: true },
  },
);

kioskSyncEventSchema.index({ eventId: 1 }, { unique: true, name: "unique_kiosk_event_id" });
kioskSyncEventSchema.index({ device: 1, serverReceivedAt: -1 }, { name: "kiosk_event_device_date" });
kioskSyncEventSchema.index(
  { outcome: 1, resolved: 1, serverReceivedAt: -1 },
  { name: "kiosk_event_outcome_resolved" },
);
kioskSyncEventSchema.index(
  { member: 1, dateKey: 1, deviceTimestamp: 1 },
  { name: "kiosk_event_member_date" },
);

export type KioskSyncEventDocument = InferSchemaType<typeof kioskSyncEventSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const KioskSyncEvent = mongoose.model("KioskSyncEvent", kioskSyncEventSchema);
