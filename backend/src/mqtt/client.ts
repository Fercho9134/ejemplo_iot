import mqtt, { type MqttClient, type IClientOptions } from "mqtt";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { sensorPayloadSchema } from "../schemas/index.js";
import { insertReading } from "../db/mongo.js";

let client: MqttClient;

/** Connect to the MQTT broker and subscribe to the sensors topic. */
export function connectMqtt(): void {
  const brokerUrl = `mqtt://${env.MQTT_HOST}:${env.MQTT_PORT}`;

  const opts: IClientOptions = {
    reconnectPeriod: 5_000, // auto-reconnect every 5 s
    connectTimeout: 10_000,
  };

  client = mqtt.connect(brokerUrl, opts);

  // ── Connection lifecycle ───────────────────────
  client.on("connect", () => {
    logger.info("MQTT connected", { broker: brokerUrl });

    client.subscribe(env.MQTT_TOPIC_SENSORS, { qos: 0 }, (err) => {
      if (err) {
        logger.error("MQTT subscribe error", { error: String(err) });
      } else {
        logger.info("MQTT subscribed", { topic: env.MQTT_TOPIC_SENSORS });
      }
    });
  });

  client.on("reconnect", () => {
    logger.warn("MQTT reconnecting…");
  });

  client.on("error", (err) => {
    logger.error("MQTT error", { error: String(err) });
  });

  client.on("offline", () => {
    logger.warn("MQTT client offline");
  });

  // ── Incoming telemetry ─────────────────────────
  client.on("message", async (topic, payload) => {
    try {
      const raw = JSON.parse(payload.toString());
      const parsed = sensorPayloadSchema.safeParse(raw);

      if (!parsed.success) {
        logger.warn("MQTT payload validation failed", {
          topic,
          issues: parsed.error.issues,
        });
        return;
      }

      await insertReading({
        smoke: parsed.data.smoke,
        led: parsed.data.led,
        received_at: new Date(),
        topic,
      });

      logger.debug("Reading stored", { smoke: parsed.data.smoke, led: parsed.data.led });
    } catch (err) {
      logger.error("MQTT message processing error", { error: String(err) });
    }
  });
}

/**
 * Publish a control command to the control topic.
 * Uses QoS 1 to guarantee the broker acknowledges receipt.
 */
export function publishControl(payload: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    const message = JSON.stringify(payload);

    client.publish(
      env.MQTT_TOPIC_CONTROL,
      message,
      { qos: 1 },
      (err) => {
        if (err) {
          logger.error("MQTT publish error", { error: String(err) });
          reject(err);
        } else {
          logger.info("Command published", { topic: env.MQTT_TOPIC_CONTROL, payload });
          resolve();
        }
      },
    );
  });
}

/** Graceful shutdown. */
export async function closeMqtt(): Promise<void> {
  return new Promise((resolve) => {
    client?.end(false, () => {
      logger.info("MQTT connection closed");
      resolve();
    });
  });
}
