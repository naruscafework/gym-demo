import { z } from "zod";
import { GENDERS } from "../models/Member.js";

export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-().]/g, "");
  return cleaned;
}

const phoneSchema = z
  .string()
  .trim()
  .transform(normalizePhone)
  .refine((val) => /^\+?\d{10,15}$/.test(val), {
    message: "Phone number must contain 10 to 15 digits (optional leading +).",
  });

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email address.")
  .max(254);

const optionalEmailSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  emailSchema.optional(),
);

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long.")
  .max(128, "Password must not exceed 128 characters.")
  .refine((val) => /[A-Z]/.test(val), {
    message: "Password must include at least one uppercase letter.",
  })
  .refine((val) => /[a-z]/.test(val), {
    message: "Password must include at least one lowercase letter.",
  })
  .refine((val) => /\d/.test(val), {
    message: "Password must include at least one number.",
  })
  .refine((val) => /[^A-Za-z0-9]/.test(val), {
    message: "Password must include at least one special character.",
  });

export const setupOwnerSchema = z
  .object({
    setupSecret: z.string().min(1, "Setup secret is required.").max(256),
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(120),
    phone: phoneSchema,
    email: optionalEmailSchema,
    password: strongPasswordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).max(254).optional(),
    phone: z.string().trim().min(1).max(32).optional(),
    email: z.string().trim().min(1).max(254).optional(),
    password: z.string().min(1, "Password is required.").max(128),
  })
  .strict()
  .refine((val) => Boolean(val.identifier || val.phone || val.email), {
    message: "Provide an identifier, phone number, or email address.",
    path: ["identifier"],
  });

export const memberRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(120),
    phone: phoneSchema,
    email: optionalEmailSchema,
    password: strongPasswordSchema,
    gender: z.enum(GENDERS).optional(),
    dateOfBirth: z.coerce.date().optional(),
    address: z.string().trim().max(300).optional(),
  })
  .strict()
  .refine((val) => !val.dateOfBirth || val.dateOfBirth < new Date(), {
    message: "Date of birth must be in the past.",
    path: ["dateOfBirth"],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required.").max(128),
    newPassword: strongPasswordSchema,
  })
  .strict()
  .refine((val) => val.newPassword !== val.currentPassword, {
    message: "New password must differ from current password.",
    path: ["newPassword"],
  });

export type SetupOwnerInput = z.infer<typeof setupOwnerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type MemberRegisterInput = z.infer<typeof memberRegisterSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
