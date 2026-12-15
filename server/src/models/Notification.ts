import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const NOTIFICATION_TYPES = [
  "EXPIRING_SOON",
  "EXPIRED",
  "OUTSTANDING_FEE",
  "NEW_MEMBER",
  "PAYMENT_RECORDED",
  "SYSTEM_ACTIVITY",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

const notificationSchema = new Schema(
  {
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    recipientRole: {
      type: String,
      enum: ["OWNER", "STAFF", "ALL"],
      required: true,
      default: "OWNER",
    },
    entityType: {
      type: String,
      trim: true,
      maxlength: 60,
      default: undefined,
    },
    entityId: {
      type: String,
      trim: true,
      maxlength: 64,
      default: undefined,
    },
    dedupeKey: {
      type: String,
      trim: true,
      maxlength: 160,
      default: undefined,
    },
    isRead: {
      type: Boolean,
      required: true,
      default: false,
    },
    readAt: {
      type: Date,
      default: undefined,
    },
    readBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

notificationSchema.index({ isRead: 1, createdAt: -1 }, { name: "notification_read_date" });
notificationSchema.index(
  { dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: "string" } },
    name: "unique_notification_dedupe",
  },
);

export type NotificationDocument = InferSchemaType<typeof notificationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Notification = mongoose.model("Notification", notificationSchema);
