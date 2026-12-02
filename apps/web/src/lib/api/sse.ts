/* R8-MANAGED: Server-Sent Events reader for the assistant stream (fetch + ReadableStream, no EventSource). */
import { ERROR_HTTP_STATUS, ErrorResponseSchema, SendMessageResponseSchema, type SendMessageResponse } from "@algoforge/contracts";
import { ApiError, NetworkError } from "./errors";

export interface SseFrame {
  event: string;
  data: string;
}

/** The stream ended or produced something that is not the protocol we expect. */
export class SseProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SseProtocolError";
  }
}

const abortError = (): DOMException => new DOMException("The request was cancelled.", "AbortError");

function parseFrame(raw: string): SseFrame | null {
  let event = "message";
  let named = false;
  const data: string[] = [];
  for (const line of raw.split("\n")) {
    if (line === "" || line.startsWith(":")) continue; // blank or comment (heartbeat)
    const at = line.indexOf(":");
    const field = at === -1 ? line : line.slice(0, at);
    let value = at === -1 ? "" : line.slice(at + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") {
      event = value;
      named = true;
    } else if (field === "data") data.push(value);
  }
  return data.length > 0 || named ? { event, data: data.join("\n") } : null;
}

/** Incremental parser: handles frames split across chunks, several frames per chunk, and CRLF, CR or LF line endings. */
export function createSseParser() {
  let buffer = "";
  return {
    push(chunk: string): SseFrame[] {
      // A trailing CR stays in the buffer: it may be the first half of a CRLF that arrives in the next chunk.
      buffer = (buffer + chunk).replace(/\r\n/g, "\n").replace(/\r(?!$)/g, "\n");
      const frames: SseFrame[] = [];
      for (let at = buffer.indexOf("\n\n"); at !== -1; at = buffer.indexOf("\n\n")) {
        const frame = parseFrame(buffer.slice(0, at));
        buffer = buffer.slice(at + 2);
        if (frame) frames.push(frame);
      }
      return frames;
    },
    /** An event that was never finished by a blank line is discarded, as the SSE specification says. */
    flush(): SseFrame[] {
      buffer = "";
      return [];
    },
  };
}

type ExplainEvent =
  | { type: "delta"; text: string }
  | { type: "done"; result: SendMessageResponse }
  | { type: "error"; error: ApiError }
  | { type: "ignored" };

function parseJson(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

function parseExplainFrame(frame: SseFrame): ExplainEvent {
  const json = parseJson(frame.data);
  if (frame.event === "delta") {
    const text = typeof json === "object" && json !== null ? (json as { text?: unknown }).text : undefined;
    return typeof text === "string" ? { type: "delta", text } : { type: "ignored" }; // a malformed delta is skipped, not fatal
  }
  if (frame.event === "done") {
    const parsed = SendMessageResponseSchema.safeParse(json);
    if (!parsed.success) throw new SseProtocolError("The server sent an unreadable completion message.");
    return { type: "done", result: parsed.data };
  }
  if (frame.event === "error") {
    const parsed = ErrorResponseSchema.safeParse(json);
    if (!parsed.success) return { type: "error", error: new ApiError({ status: 500, code: "INTERNAL_ERROR", message: "The assistant stream failed." }) };
    const { code, message, details, retryAfterSeconds, quota } = parsed.data.error;
    return { type: "error", error: new ApiError({ status: ERROR_HTTP_STATUS[code], code, message, details, retryAfterSeconds: retryAfterSeconds ?? null, quota: quota ?? null }) };
  }
  return { type: "ignored" };
}

/**
 * Reads delta / done / error events. Resolves with the done payload, throws the server's error as an ApiError,
 * throws an AbortError when the signal fires, and throws SseProtocolError when the stream ends without a done event.
 */
export async function readExplainStream(
  body: ReadableStream<Uint8Array>,
  handlers: { onDelta: (text: string) => void },
  signal?: AbortSignal,
): Promise<SendMessageResponse> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  const cancel = () => reader.cancel().catch(() => undefined);
  const onAbort = () => void cancel();
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    for (;;) {
      if (signal?.aborted) throw abortError();
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (error) {
        if (signal?.aborted) throw abortError();
        throw new NetworkError("The connection to the assistant was lost.", { cause: error });
      }
      if (chunk.done) break;
      for (const frame of parser.push(decoder.decode(chunk.value, { stream: true }))) {
        const event = parseExplainFrame(frame);
        if (event.type === "delta") handlers.onDelta(event.text);
        else if (event.type === "done") {
          await cancel();
          return event.result;
        } else if (event.type === "error") {
          await cancel();
          throw event.error;
        }
      }
    }
    parser.flush();
    if (signal?.aborted) throw abortError();
    throw new SseProtocolError("The assistant response ended before it was complete.");
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}
