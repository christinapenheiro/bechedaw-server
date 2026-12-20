import { Resend } from "resend";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";
import type { ContactInput } from "./validation.js";

export async function sendContactInquiry(input: ContactInput): Promise<void> {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    throw new ApiError(
      503,
      "Email service is not configured.",
      "EMAIL_NOT_CONFIGURED"
    );
  }

  const resend = new Resend(apiKey);
  const text = [
    "New contact inquiry from Bechedaw.com",
    "",
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    `Subject: ${input.subject}`,
    "",
    "Message:",
    input.message,
  ].join("\n");

  try {
    const { error } = await resend.emails.send({
      from: env.EMAIL_FROM,
      to: [env.SUPPORT_EMAIL],
      replyTo: input.email,
      subject: `[Bechedaw Contact] ${input.subject}`,
      text,
    });

    if (error) {
      throw new ApiError(
        502,
        "Unable to send your message right now. Please try again later.",
        "EMAIL_SEND_FAILED"
      );
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      502,
      "Unable to send your message right now. Please try again later.",
      "EMAIL_SEND_FAILED"
    );
  }
}
