import mongoose, { Schema, type InferSchemaType } from "mongoose";

const refreshSessionSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
    },
    familyId: {
      type: String,
      required: true,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 256,
      default: undefined,
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
      default: undefined,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      trim: true,
      maxlength: 64,
      default: undefined,
    },
    replacedByHash: {
      type: String,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

refreshSessionSchema.index({ tokenHash: 1 }, { unique: true, name: "unique_refresh_token_hash" });
refreshSessionSchema.index({ user: 1, revokedAt: 1 }, { name: "refresh_user_active" });
refreshSessionSchema.index({ familyId: 1 }, { name: "refresh_family" });
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "refresh_ttl" });

export type RefreshSessionDocument = InferSchemaType<typeof refreshSessionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const RefreshSession = mongoose.model("RefreshSession", refreshSessionSchema);
