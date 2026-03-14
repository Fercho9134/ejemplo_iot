import { z } from "zod";

export const sensorPayloadSchema = z.object({
  smoke: z.number(),
  led: z.number().int().min(0).max(1),
});

export type SensorPayload = z.infer<typeof sensorPayloadSchema>;

export const ledCommandSchema = z.object({
  state: z.number().int().min(0).max(1),
});

export type LedCommand = z.infer<typeof ledCommandSchema>;

export const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(100),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export type HistoryQuery = z.infer<typeof historyQuerySchema>;

export interface ReadingDocument {
  smoke: number;
  led: number;
  received_at: Date;
  topic: string;
}
