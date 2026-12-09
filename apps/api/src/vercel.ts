import { app } from "./app";
import { connectRedis } from "./config/redis";

// Serverless entry: no listen(), no timers. Redis is optional (non-fatal).
connectRedis().catch((err) =>
  console.warn("[Redis] connect failed:", err instanceof Error ? err.message : err),
);

export default app;
