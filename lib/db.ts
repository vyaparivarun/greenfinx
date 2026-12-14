import { MongoClient, type Db } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var __gfxMongo: Promise<MongoClient> | undefined;
}

export async function db(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!globalThis.__gfxMongo) {
    globalThis.__gfxMongo = new MongoClient(uri, { maxPoolSize: 5, appName: "greenfinx" }).connect();
  }
  const client = await globalThis.__gfxMongo;
  return client.db(process.env.MONGODB_DB || "greenfinx");
}

let indexed = false;
export async function ensureIndexes(d: Db) {
  if (indexed) return;
  await Promise.all([
    d.collection("users").createIndex({ email: 1 }, { unique: true }),
    d.collection("checks").createIndex({ userId: 1, createdAt: -1 }),
    d.collection("price_points").createIndex({ category: 1, observedAt: -1 }),
    d.collection("price_points").createIndex({ dedupeKey: 1 }, { unique: true, sparse: true }),
    d.collection("pi_lines").createIndex({ category: 1, state: 1, documentDate: -1 }),
    d.collection("pi_lines").createIndex({ epcGstin: 1 }),
    d.collection("collector_runs").createIndex({ at: -1 }),
    d.collection("checks").createIndex({ epcKey: 1, createdAt: -1 }),
    d.collection("checks").createIndex({ fileHash: 1 }),
    d.collection("checks").createIndex({ nearKey: 1 }),
    // Retention: checks and PI line prices are deleted automatically when expiresAt passes.
    d.collection("checks").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    d.collection("pi_lines").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
  indexed = true;
}
