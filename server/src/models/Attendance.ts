import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const ATTENDANCE_STATUSES = ["PRESENT", "CHECKED_OUT"] as const;
export const ATTENDANCE_SOURCES = [
  "MANUAL",
  "OFFLINE_SYNC",
  "KIOSK_ONLINE",
  "KIOSK_OFFLINE",
] as const;

const attendanceSchema = new Schema(
  {
    member: {
      type: Schema.Types.ObjectId,
      ref: "Member",
      required: true,
    },
    dateKey: {
      type: String,
      required: true,
      trim: true,
    },
    checkInAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    checkOutAt: {
      type: Date,
      default: undefined,
    },
    status: {
      type: String,
      enum: ATTENDANCE_STATUSES,
      required: true,
      default: "PRESENT",
    },
    source: {
      type: String,
      enum: ATTENDANCE_SOURCES,
      required: true,
      default: "MANUAL",
    },
    clientQueueId: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
    },
    kioskEventId: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
    },
    kioskDevice: {
      type: Schema.Types.ObjectId,
      ref: "KioskDevice",
      default: undefined,
    },
    serverReceivedAt: {
      type: Date,
      default: undefined,
    },
    markedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: { virtuals: true },
  },
);

attendanceSchema.index({ member: 1, dateKey: 1 }, { unique: true, name: "unique_member_daily_attendance" });
attendanceSchema.index({ dateKey: -1, status: 1, checkInAt: -1 }, { name: "attendance_date_status" });
attendanceSchema.index({ member: 1, checkInAt: -1 }, { name: "attendance_member_history" });
attendanceSchema.index(
  { clientQueueId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientQueueId: { $type: "string" } },
    name: "unique_attendance_offline_queue",
  },
);

export type AttendanceDocument = InferSchemaType<typeof attendanceSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Attendance = mongoose.model("Attendance", attendanceSchema);
