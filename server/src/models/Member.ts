import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const GENDERS = ["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"] as const;
export const MEMBER_STATUSES = [
  "PENDING",
  "ACTIVE",
  "EXPIRED",
  "FROZEN",
  "CANCELLED",
] as const;

const memberSchema = new Schema(
  {
    memberId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },
    fullName: {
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
    gender: {
      type: String,
      enum: GENDERS,
      default: undefined,
    },
    dateOfBirth: {
      type: Date,
      default: undefined,
    },
    address: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
    profileImage: {
      type: String,
      trim: true,
      maxlength: 500,
      default: undefined,
    },
    joinedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    membershipStatus: {
      type: String,
      enum: MEMBER_STATUSES,
      required: true,
      default: "PENDING",
    },
    // Private operational notes visible to OWNER and STAFF only.
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      select: false,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

memberSchema.index({ memberId: 1 }, { unique: true, name: "unique_member_id" });
memberSchema.index({ phone: 1 }, { unique: true, name: "unique_member_phone" });
memberSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: "string" } },
    name: "unique_member_email",
  },
);
memberSchema.index(
  { user: 1 },
  {
    unique: true,
    partialFilterExpression: { user: { $type: "objectId" } },
    name: "unique_member_user",
  },
);
memberSchema.index({ membershipStatus: 1, joinedAt: -1 }, { name: "member_status_joined" });

export type MemberDocument = InferSchemaType<typeof memberSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Member = mongoose.model("Member", memberSchema);
