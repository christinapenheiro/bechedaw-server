import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response.js";
import { sendContactInquiry } from "./service.js";
import type { ContactInput } from "./validation.js";

export async function handleContact(req: Request, res: Response): Promise<Response> {
  await sendContactInquiry(req.body as ContactInput);
  return sendSuccess(res, { sent: true }, "Message sent successfully");
}
