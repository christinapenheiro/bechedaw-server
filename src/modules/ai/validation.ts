import { z } from "zod";

export const ASSISTANT_MESSAGE_MAX_LENGTH = 1000;
export const ASSISTANT_HISTORY_MAX_MESSAGES = 12;
export const ASSISTANT_HISTORY_CONTENT_MAX_LENGTH = 2000;

const historyMessageSchema = z.strictObject({
  role: z.enum(["user", "assistant"], {
    message: "History role must be user or assistant",
  }),
  content: z
    .string({ message: "History message content is required" })
    .trim()
    .min(1, "History message cannot be empty")
    .max(
      ASSISTANT_HISTORY_CONTENT_MAX_LENGTH,
      `History message must be at most ${ASSISTANT_HISTORY_CONTENT_MAX_LENGTH} characters`
    ),
});

export const assistantChatSchema = z.strictObject({
  message: z
    .string({ message: "Message is required" })
    .trim()
    .min(1, "Message cannot be empty")
    .max(
      ASSISTANT_MESSAGE_MAX_LENGTH,
      `Message must be at most ${ASSISTANT_MESSAGE_MAX_LENGTH} characters`
    ),
  history: z
    .array(historyMessageSchema, { message: "History must be an array" })
    .max(
      ASSISTANT_HISTORY_MAX_MESSAGES,
      `History can include at most ${ASSISTANT_HISTORY_MAX_MESSAGES} messages`
    )
    .optional()
    .default([]),
});

export type AssistantChatInput = z.infer<typeof assistantChatSchema>;
