import { z } from "zod";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

export const notificationsQuerySchema = z.object({
  isRead: z
    .enum(["true", "false"], {
      message: "isRead must be true or false",
    })
    .transform((value) => value === "true")
    .optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(50, "Limit must be at most 50")
    .default(20),
});

export type NotificationsQuery = z.infer<typeof notificationsQuerySchema>;

export const notificationIdParamSchema = z.object({
  id: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid notification id"),
});

export type NotificationIdParam = z.infer<typeof notificationIdParamSchema>;
