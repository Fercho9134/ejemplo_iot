import type { FastifyInstance } from "fastify";
import { historyQuerySchema } from "../schemas/index.js";
import { queryReadings } from "../db/mongo.js";

export async function historyRoute(app: FastifyInstance): Promise<void> {
  app.get("/api/history", async (req, reply) => {
    const parsed = historyQuerySchema.safeParse(req.query);

    if (!parsed.success) {
      return reply.status(400).send({
        error: "Invalid query parameters",
        details: parsed.error.issues,
      });
    }

    const readings = await queryReadings(parsed.data);
    return reply.send(readings);
  });
}
