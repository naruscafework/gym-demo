import mongoose, { Schema, type InferSchemaType } from "mongoose";
import {
  DEFAULT_STAFF_PERMISSIONS,
  STAFF_PERMISSIONS,
} from "../constants/permissions.js";

const staffSchema = new Schema(
  {
    staffId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 24,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: undefined,
    },
    designation: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    permissions: {
      type: [String],
      enum: STAFF_PERMISSIONS,
      required: true,
      default: () => [...DEFAULT_STAFF_PERMISSIONS],
    },
    joiningDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    salary: {
      type: Number,
      min: 0,
      default: undefined,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: undefined,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    deactivatedAt: {
      type: Date,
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
  },
);

staffSchema.index({ staffId: 1 }, { unique: true, name: "unique_staff_id" });
staffSchema.index({ user: 1 }, { unique: true, name: "unique_staff_user" });
staffSchema.index({ phone: 1 }, { unique: true, name: "unique_staff_phone" });
staffSchema.index({ isActive: 1 }, { name: "staff_active" });

export type StaffDocument = InferSchemaType<typeof staffSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Staff = mongoose.model("Staff", staffSchema);
