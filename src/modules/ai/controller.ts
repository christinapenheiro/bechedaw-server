import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response.js";
import { generateAssistantReply } from "./service.js";
import type { AssistantChatInput } from "./validation.js";

export async function handleAssistantChat(
  req: Request,
  res: Response
): Promise<void> {
  const input = req.body as AssistantChatInput;
  const data = await generateAssistantReply(input);
  sendSuccess(res, data, "Assistant replied");
}
