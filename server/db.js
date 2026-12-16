import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const collectionTables = {
  users: "pickup_x_users",
  vehicles: "pickup_x_vehicles",
  buses: "pickup_x_buses",
  waiting: "pickup_x_waiting",
  subscriptions: "pickup_x_subscriptions",
  packages: "pickup_x_packages",
  payments: "pickup_x_payments",
  reports: "pickup_x_reports",
  lostFound: "pickup_x_lost_found",
  ratings: "pickup_x_ratings",
  announcements: "pickup_x_announcements",
  sos: "pickup_x_sos"
};

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required. Configure a PostgreSQL connection string before starting Pick Up X.");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
pool.on("error", error => {
  console.error("Unexpected PostgreSQL idle client error:", error);
});

const tableFor = collection => {
  const table = collectionTables[collection];
  if (!table) throw new Error(`Unknown data collection: ${collection}`);
  return table;
};

export async function initializeDatabase() {
  const migration = await fs.readFile(path.join(__dirname, "migrations", "001_init.sql"), "utf8");
  const client = await pool.connect();
  let locked = false;
  try {
    await client.query("SELECT pg_advisory_lock(731099::bigint)");
    locked = true;
    await client.query(migration);
  } catch (error) {
    throw error;
  } finally {
    if (locked) await client.query("SELECT pg_advisory_unlock(731099::bigint)");
    client.release();
  }
}

export const store = {
  async list(collection, filters = {}) {
    const table = tableFor(collection);
    const values = [];
    const predicates = [];
    for (const [key, value] of Object.entries(filters)) {
      values.push(key, String(value));
      predicates.push(`data->>$${values.length - 1} = $${values.length}`);
    }
    const result = await pool.query(
      `SELECT data FROM ${table}${predicates.length ? ` WHERE ${predicates.join(" AND ")}` : ""}`,
      values
    );
    return result.rows.map(row => row.data);
  },

  async find(collection, id) {
    const table = tableFor(collection);
    const result = await pool.query(
      `SELECT data FROM ${table} WHERE id = $1`,
      [id]
    );
    return result.rows[0]?.data ?? null;
  },

  async insert(collection, record) {
    const table = tableFor(collection);
    await pool.query(
      `INSERT INTO ${table} (id, data) VALUES ($1, $2::jsonb)`,
      [record.id, JSON.stringify(record)]
    );
    return record;
  },

  async update(collection, id, changes) {
    const table = tableFor(collection);
    const result = await pool.query(
      `UPDATE ${table}
       SET data = data || $2::jsonb, updated_at = NOW()
       WHERE id = $1
       RETURNING data`,
      [id, JSON.stringify(changes)]
    );
    return result.rows[0]?.data ?? null;
  }
};

export async function closeDatabase() {
  await pool.end();
}
