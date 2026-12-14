import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const USER_ROLES = ["OWNER", "STAFF", "MEMBER"] as const;
export type UserRole = (typeof USER_ROLES)[number];

const userSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: undefined,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 24,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      required: true,
      default: "MEMBER",
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    isVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    lastLoginAt: {
      type: Date,
      default: undefined,
    },
    tokenVersion: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

userSchema.index({ phone: 1 }, { unique: true, name: "unique_user_phone" });
userSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: "string" } },
    name: "unique_user_email",
  },
);
// Prevent race conditions from creating multiple initial OWNER accounts.
userSchema.index(
  { role: 1 },
  {
    unique: true,
    partialFilterExpression: { role: "OWNER" },
    name: "unique_owner_role",
  },
);
userSchema.index({ role: 1, isActive: 1 }, { name: "user_role_active" });

export type UserDocument = InferSchemaType<typeof userSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const User = mongoose.model("User", userSchema);
