import { GoogleGenAI, Type } from "@google/genai";
import { DEFAULT_GEMINI_MODEL, env } from "../../config/env.js";

export interface AssistantProviderRequest {
  systemInstruction: string;
  prompt: string;
}

export interface AssistantProvider {
  generate(request: AssistantProviderRequest): Promise<string>;
}

const GEMINI_REQUEST_TIMEOUT_MS = 20_000;

const ASSISTANT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: "Helpful plain-text answer grounded in the provided live data.",
    },
    recommendedListingIds: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "IDs copied exactly from the provided live listings; empty if nothing matches.",
    },
  },
  required: ["reply", "recommendedListingIds"],
};

export function isUnavailableModelError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const status =
    "status" in error ? (error as { status?: unknown }).status : undefined;
  if (status === 404 || status === "NOT_FOUND") return true;
  const message = error instanceof Error ? error.message : "";
  return /model/i.test(message) && /(no longer available|not found)/i.test(message);
}

async function requestModel(
  client: GoogleGenAI,
  model: string,
  request: AssistantProviderRequest
): Promise<string> {
  const response = await client.models.generateContent({
    model,
    contents: request.prompt,
    config: {
      systemInstruction: request.systemInstruction,
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: ASSISTANT_RESPONSE_SCHEMA,
      abortSignal: AbortSignal.timeout(GEMINI_REQUEST_TIMEOUT_MS),
    },
  });

  const text = response.text;
  if (!text || !text.trim()) {
    throw new Error("AI provider returned an empty response.");
  }
  return text;
}

/**
 * Default Gemini provider. All provider calls stay on the backend; the API
 * key is never returned to clients or included in error responses.
 */
export const geminiAssistantProvider: AssistantProvider = {
  async generate(request): Promise<string> {
    if (!env.GEMINI_API_KEY) {
      throw new Error("AI provider is not configured.");
    }

    const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const configuredModel = env.GEMINI_MODEL;
    try {
      return await requestModel(client, configuredModel, request);
    } catch (error) {
      if (
        configuredModel !== DEFAULT_GEMINI_MODEL &&
        isUnavailableModelError(error)
      ) {
        console.warn(
          `Configured Gemini model "${configuredModel}" is unavailable; retrying with "${DEFAULT_GEMINI_MODEL}".`
        );
        return requestModel(client, DEFAULT_GEMINI_MODEL, request);
      }
      throw error;
    }
  },
};
