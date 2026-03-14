import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  APP_PORT: z.coerce.number().default(8000),

  MQTT_HOST: z.string().min(1),
  MQTT_PORT: z.coerce.number().default(1883),
  MQTT_TOPIC_SENSORS: z.string().default("iot/demo/sensores"),
  MQTT_TOPIC_CONTROL: z.string().default("iot/demo/control"),

  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().default("iot_demo"),
  MONGODB_COLLECTION_READINGS: z.string().default("readings"),

  CORS_ORIGINS: z.string().default("http://localhost:5173"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(parsed.error.format());
  process.exit(1);
}

export const env = parsed.data;
