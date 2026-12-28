import { GoogleGenAI, Type } from "@google/genai";
import { env } from "../../config/env.js";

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

/**
 * Default Gemini provider. All provider calls stay on the backend; the API
 * key is never returned to clients or included in error responses.
 */
export const geminiAssistantProvider: AssistantProvider = {
  async generate({ systemInstruction, prompt }): Promise<string> {
    if (!env.GEMINI_API_KEY) {
      throw new Error("AI provider is not configured.");
    }

    const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const response = await client.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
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
  },
};
