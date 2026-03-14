import type { FastifyInstance } from "fastify";
import { ledCommandSchema } from "../schemas/index.js";
import { publishControl } from "../mqtt/client.js";

export async function ledRoute(app: FastifyInstance): Promise<void> {
  app.post("/api/led", async (req, reply) => {
    const parsed = ledCommandSchema.safeParse(req.body);

    if (!parsed.success) {
      return reply.status(400).send({
        error: "Invalid request body",
        details: parsed.error.issues,
      });
    }

    try {
      await publishControl({ led: parsed.data.state });

      return reply.send({
        message: "Command published",
        requested_state: parsed.data.state,
      });
    } catch {
      return reply.status(502).send({
        error: "Failed to publish command to MQTT broker",
      });
    }
  });
}
