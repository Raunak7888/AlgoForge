import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env";
import { AppError } from "../../utils/app-error";
import type { AICountTokensRequest, AIGenerateRequest, AIGenerateResponse, AIProvider, AIStreamEvent, AIUsage } from "./ai-provider";
import { toGeminiRequest } from "./gemini-messages";

export class GeminiProvider implements AIProvider {
  readonly name = "gemini";
  private readonly client: GoogleGenAI;

  constructor(
    private readonly config: {
      apiKey: string;
      model: string;
    },
  ) {
    if (!config.apiKey) {
      throw AppError.internal("Missing Gemini API key.");
    }
    this.client = new GoogleGenAI({ apiKey: config.apiKey });
  }

  async generate(request: AIGenerateRequest): Promise<AIGenerateResponse> {
    try {
      const { systemInstruction, contents } = toGeminiRequest(request.messages);
      if (contents.length === 0) throw AppError.badRequest("AI request must include at least one user message.");
      const isJson = request.responseFormat === "json";

      const response = await this.client.models.generateContent({
        model: this.config.model,
        contents,
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          ...(isJson ? { responseMimeType: "application/json" } : {}),
          temperature: isJson ? 0.1 : 0.4,
          ...(request.maxOutputTokens ? { maxOutputTokens: request.maxOutputTokens } : {}),
          ...(request.signal ? { abortSignal: request.signal } : {}),
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw AppError.badGateway("Empty response from Gemini provider.");
      }

      const message = { role: "assistant" as const, content: text };

      return {
        model: this.config.model,
        message,
        history: [...request.messages, message],
        usage: {
          tokensIn: response.usageMetadata?.promptTokenCount ?? 0,
          // Thinking tokens are billed as output.
          tokensOut: (response.usageMetadata?.candidatesTokenCount ?? 0) + (response.usageMetadata?.thoughtsTokenCount ?? 0),
        },
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (!env.isProduction && !request.signal?.aborted) {
        console.error("[AI][gemini]", error);
      }
      throw AppError.badGateway("Gemini provider request failed.");
    }
  }

  /** R8: models.generateContentStream returns an async generator of GenerateContentResponse chunks. Usage is cumulative, so the last value wins. */
  async *generateStream(request: AIGenerateRequest): AsyncGenerator<AIStreamEvent, void, void> {
    try {
      const { systemInstruction, contents } = toGeminiRequest(request.messages);
      if (contents.length === 0) throw AppError.badRequest("AI request must include at least one user message.");
      const isJson = request.responseFormat === "json";
      const stream = await this.client.models.generateContentStream({
        model: this.config.model,
        contents,
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          ...(isJson ? { responseMimeType: "application/json" } : {}),
          temperature: isJson ? 0.1 : 0.4,
          ...(request.maxOutputTokens ? { maxOutputTokens: request.maxOutputTokens } : {}),
          ...(request.signal ? { abortSignal: request.signal } : {}),
        },
      });
      const usage: AIUsage = { tokensIn: 0, tokensOut: 0 };
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) yield { type: "delta", text };
        const meta = chunk.usageMetadata;
        if (meta) {
          if (meta.promptTokenCount !== undefined) usage.tokensIn = meta.promptTokenCount;
          if (meta.candidatesTokenCount !== undefined || meta.thoughtsTokenCount !== undefined) {
            usage.tokensOut = (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0);
          }
        }
      }
      yield { type: "done", model: this.config.model, usage };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (!env.isProduction && !request.signal?.aborted) console.error("[AI][gemini][stream]", error);
      throw AppError.badGateway("Gemini provider request failed.");
    }
  }

  /** R8: models.countTokens({ model, contents, config }) -> { totalTokens }. */
  async countTokens(request: AICountTokensRequest): Promise<number> {
    try {
      const { systemInstruction, contents } = toGeminiRequest(request.messages);
      if (contents.length === 0) throw AppError.badRequest("AI request must include at least one user message.");
      const response = await this.client.models.countTokens({
        model: this.config.model,
        contents,
        config: { ...(systemInstruction ? { systemInstruction } : {}), ...(request.signal ? { abortSignal: request.signal } : {}) },
      });
      if (typeof response.totalTokens !== "number") throw AppError.badGateway("The provider did not return a token count.");
      return response.totalTokens;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw AppError.badGateway("Gemini token count failed.");
    }
  }
}
