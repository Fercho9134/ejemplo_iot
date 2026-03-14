import { MongoClient, Collection, type Filter } from "mongodb";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import type { ReadingDocument } from "../schemas/index.js";

let client: MongoClient;
let readings: Collection<ReadingDocument>;

/** Connect to MongoDB Atlas and return the readings collection. */
export async function connectMongo(): Promise<void> {
  client = new MongoClient(env.MONGODB_URI);

  client.on("serverHeartbeatFailed", () => {
    logger.warn("MongoDB heartbeat failed — driver will retry automatically");
  });

  await client.connect();
  const db = client.db(env.MONGODB_DB);
  readings = db.collection<ReadingDocument>(env.MONGODB_COLLECTION_READINGS);

  // Index for time-range queries
  await readings.createIndex({ received_at: -1 });

  logger.info("Connected to MongoDB", { db: env.MONGODB_DB });
}

/** Insert a single telemetry reading. */
export async function insertReading(doc: ReadingDocument): Promise<void> {
  await readings.insertOne(doc);
}

/** Query historical readings with optional time range and limit. */
export async function queryReadings(opts: {
  limit: number;
  from?: string;
  to?: string;
}): Promise<ReadingDocument[]> {
  const filter: Filter<ReadingDocument> = {};

  if (opts.from || opts.to) {
    filter.received_at = {};
    if (opts.from) filter.received_at.$gte = new Date(opts.from);
    if (opts.to) filter.received_at.$lte = new Date(opts.to);
  }

  return readings
    .find(filter)
    .sort({ received_at: -1 })
    .limit(opts.limit)
    .toArray();
}

/** Graceful shutdown. */
export async function closeMongo(): Promise<void> {
  await client?.close();
  logger.info("MongoDB connection closed");
}
