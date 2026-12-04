/* R8-MANAGED: assistant session endpoints, including summarize and the SSE stream. */
import { Request, Response } from "express";
import type { ErrorResponse, ExplainMessageListResponse, ExplainSessionListResponse, SendMessageResponse, SummarizeExplainSessionResponse } from "@algoforge/contracts";
import { serializeMessage, serializeSessionDetail, serializeSessionSummary } from "../serializers/explain";
import { explanationSessionService, type ExchangeResult } from "../services/explanation-session.service";
import { AppError } from "../utils/app-error";
import { asyncHandler } from "../utils/async-handler";
import { logger, serializeError } from "../utils/logger";
import { ensureString } from "../validation/common";
import {
  parseCreateSession,
  parseListMessagesQuery,
  parseListSessionsQuery,
  parseRenameSession,
  parseSendMessage,
} from "../validation/explanation-session";

const toBody = (exchange: ExchangeResult): SendMessageResponse => ({
  userMessage: serializeMessage(exchange.userMessage),
  assistantMessage: serializeMessage(exchange.assistantMessage),
  usage: exchange.usage,
});

/** The same envelope as every JSON error, sent as the SSE error event. Internal details never leave the server. */
function errorEvent(error: unknown): ErrorResponse {
  if (error instanceof AppError) {
    return {
      error: {
        code: error.code,
        message: error.message,
        ...(error.extras?.retryAfterSeconds !== undefined ? { retryAfterSeconds: error.extras.retryAfterSeconds } : {}),
        ...(error.extras?.quota ? { quota: error.extras.quota } : {}),
      },
    };
  }
  return { error: { code: "INTERNAL_ERROR", message: "The assistant response failed." } };
}

class ExplanationSessionController {
  create = asyncHandler(async (req: Request, res: Response) => {
    const input = parseCreateSession(req.body);
    const { session, context } = await explanationSessionService.createSession(req.auth!.user.id, input);
    res.status(201).json(serializeSessionDetail(session, [], context));
  });

  list = asyncHandler(async (req: Request, res: Response) => {
    const query = parseListSessionsQuery(req.query);
    const { items, meta } = await explanationSessionService.listSessions(req.auth!.user.id, query);
    const body: ExplainSessionListResponse = { data: items.map(serializeSessionSummary), meta };
    res.json(body);
  });

  getById = asyncHandler(async (req: Request, res: Response) => {
    const id = ensureString(req.params.id, "Session id is required.");
    const { session, messages, context } = await explanationSessionService.getSession(req.auth!.user.id, id);
    res.json(serializeSessionDetail(session, messages, context));
  });

  listMessages = asyncHandler(async (req: Request, res: Response) => {
    const id = ensureString(req.params.id, "Session id is required.");
    const query = parseListMessagesQuery(req.query);
    const { items, meta } = await explanationSessionService.listMessages(req.auth!.user.id, id, query);
    const body: ExplainMessageListResponse = { data: items.map(serializeMessage), meta };
    res.json(body);
  });

  rename = asyncHandler(async (req: Request, res: Response) => {
    const id = ensureString(req.params.id, "Session id is required.");
    const { title } = parseRenameSession(req.body);
    const session = await explanationSessionService.renameSession(req.auth!.user.id, id, title);
    res.json(serializeSessionSummary(session));
  });

  sendMessage = asyncHandler(async (req: Request, res: Response) => {
    const id = ensureString(req.params.id, "Session id is required.");
    const input = parseSendMessage(req.body);
    // If the browser goes away mid-answer, stop paying for the provider call.
    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) controller.abort();
    });
    const exchange = await explanationSessionService.sendMessage(req.auth!.user.id, id, input, controller.signal);
    res.status(201).json(toBody(exchange));
  });

  /** POST /:id/messages/stream. Errors found before the first byte are ordinary JSON errors (errorHandler). */
  sendMessageStream = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.auth!.user.id;
    const id = ensureString(req.params.id, "Session id is required.");
    const input = parseSendMessage(req.body);

    const controller = new AbortController();
    let finished = false;
    res.on("close", () => {
      if (!finished) controller.abort();
    });

    const stream = await explanationSessionService.openStream(userId, id, input, controller.signal);
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    try {
      if (controller.signal.aborted) return; // the browser left while quota was being reserved: finally gives it back

      res.status(200);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform"); // no-transform keeps gzip middleware from batching the stream
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();

      const send = (event: string, data: unknown): void => {
        if (res.writableEnded || controller.signal.aborted) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      heartbeat = setInterval(() => {
        if (!res.writableEnded && !controller.signal.aborted) res.write(": ping\n\n");
      }, 15_000);
      heartbeat.unref?.();

      try {
        const exchange = await stream.run((text) => send("delta", { text }));
        send("done", toBody(exchange));
      } catch (error) {
        if (!(error instanceof AppError) || error.statusCode >= 500) {
          logger.error("assistant stream failed", { requestId: req.requestId, userId, ...serializeError(error) });
        }
        send("error", errorEvent(error));
      }
    } finally {
      finished = true;
      if (heartbeat) clearInterval(heartbeat);
      await stream.cancel().catch(() => undefined); // no-op after a successful run
      if (!res.writableEnded) res.end();
    }
  });

  summarize = asyncHandler(async (req: Request, res: Response) => {
    const id = ensureString(req.params.id, "Session id is required.");
    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) controller.abort();
    });
    const body: SummarizeExplainSessionResponse = await explanationSessionService.summarizeSession(req.auth!.user.id, id, controller.signal);
    res.json(body);
  });

  delete = asyncHandler(async (req: Request, res: Response) => {
    const id = ensureString(req.params.id, "Session id is required.");
    await explanationSessionService.deleteSession(req.auth!.user.id, id);
    res.status(204).send();
  });

  share = asyncHandler(async (req: Request, res: Response) => {
    const id = ensureString(req.params.id, "Session id is required.");
    const result = await explanationSessionService.shareSession(req.auth!.user.id, id);
    res.json(result);
  });
}

export const explanationSessionController = new ExplanationSessionController();
