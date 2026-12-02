export type AIMessageRole = "system" | "user" | "assistant";

export type AIMessage = {
  role: AIMessageRole;
  content: string;
};

export type AIGenerateRequest = {
  messages: AIMessage[];
  responseFormat?: "json" | "text";
  /** Upper bound for the length of the answer. */
  maxOutputTokens?: number;
  /** Per-attempt budget in ms. Gemini makes one attempt, so the overall timeout applies. */
  attemptTimeoutMs?: number;
  /** Aborts the underlying HTTP request when it fires. */
  signal?: AbortSignal;
};

export type AIUsage = { tokensIn: number; tokensOut: number };

export type AIGenerateResponse = {
  model: string;
  message: AIMessage;
  history: AIMessage[];
  /** Token counts reported by the provider. */
  usage?: AIUsage;
};

/** R8: one piece of a streamed answer. `done` comes last and carries the provider's token usage. */
export type AIStreamEvent = { type: "delta"; text: string } | { type: "done"; model: string; usage: AIUsage };

export type AICountTokensRequest = { messages: AIMessage[]; signal?: AbortSignal };

export interface AIProvider {
  readonly name: string;
  generate(request: AIGenerateRequest): Promise<AIGenerateResponse>;
  /** R8, optional: streaming text generation. Providers without it keep working through generate(). */
  generateStream?(request: AIGenerateRequest): AsyncGenerator<AIStreamEvent, void, void>;
  /** R8, optional: exact size of a prompt in tokens. */
  countTokens?(request: AICountTokensRequest): Promise<number>;
}
