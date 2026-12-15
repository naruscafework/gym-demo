import mongoose, { Schema, type InferSchemaType } from "mongoose";

const staffAttendanceSchema = new Schema(
  {
    staff: {
      type: Schema.Types.ObjectId,
      ref: "Staff",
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
      enum: ["PRESENT", "CHECKED_OUT"],
      required: true,
      default: "PRESENT",
    },
    markedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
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
  },
);

staffAttendanceSchema.index({ staff: 1, dateKey: 1 }, { unique: true, name: "unique_staff_daily_attendance" });
staffAttendanceSchema.index({ dateKey: -1, checkInAt: -1 }, { name: "staff_attendance_date" });

export type StaffAttendanceDocument = InferSchemaType<typeof staffAttendanceSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const StaffAttendance = mongoose.model("StaffAttendance", staffAttendanceSchema);
