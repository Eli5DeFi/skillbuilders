import { z } from "zod";

export const UserRole = z.enum(["user", "moderator", "admin"]);
export type UserRole = z.infer<typeof UserRole>;

export const UserSchema = z.object({
  id: z.string().uuid(),
  githubId: z.number().int().positive(),
  username: z.string().min(1).max(39), // GitHub username max length
  email: z.string().email().optional(),
  avatarUrl: z.string().url().optional(),
  role: UserRole.default("user"),
  strikeCount: z.number().int().min(0).max(3).default(0),
  isBanned: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type User = z.infer<typeof UserSchema>;

export const SessionSchema = z.object({
  sessionId: z.string().min(32),
  userId: z.string().uuid(),
  createdAt: z.number(), // Unix timestamp
  expiresAt: z.number(),
  ipAddress: z.string().optional(),
  userAgent: z.string().optional(),
});

export type Session = z.infer<typeof SessionSchema>;
