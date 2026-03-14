import Fastify from "fastify";
import cors from "@fastify/cors";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { connectMongo, closeMongo } from "./db/mongo.js";
import { connectMqtt, closeMqtt } from "./mqtt/client.js";
import { healthRoute } from "./routes/health.js";
import { historyRoute } from "./routes/history.js";
import { ledRoute } from "./routes/led.js";

const app = Fastify({ logger: true });

async function start(): Promise<void> {
  try {
    await app.register(cors, {
      origin: env.CORS_ORIGINS.split(",").map((o) => o.trim()),
    });

    await app.register(healthRoute);
    await app.register(historyRoute);
    await app.register(ledRoute);

    // 1. Database first
    await connectMongo();

    // 2. MQTT (fire-and-forget — reconnects internally)
    connectMqtt();

    // 3. HTTP server
    await app.listen({ port: env.APP_PORT, host: "0.0.0.0" });
    logger.info(`Server listening on port ${env.APP_PORT}`);
  } catch (err) {
    logger.error("Fatal startup error", { error: String(err) });
    process.exit(1);
  }
}

async function shutdown(signal: string): Promise<void> {
  logger.info(`Received ${signal} — shutting down…`);
  await app.close();
  await closeMqtt();
  await closeMongo();
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

start();
