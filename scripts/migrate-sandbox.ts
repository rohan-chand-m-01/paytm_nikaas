import { readFile } from "node:fs/promises";
import postgres from "postgres";

const url = process.env.NIKAAS_PILOT_MIGRATION_DATABASE_URL;

if (!url) throw new Error("Set NIKAAS_PILOT_MIGRATION_DATABASE_URL to the Supabase schema-owner connection string.");

const migration = await readFile("supabase/migrations/202612200001_sandbox_state.sql", "utf8");
const ca = process.env.NIKAAS_PILOT_DATABASE_CA || process.env.NIKAAS_PILOT_MIGRATION_DATABASE_CA;
const db = postgres(url, {
  ssl: ca ? { ca, rejectUnauthorized: true } : "require",
  prepare: false,
  max: 1,
  connect_timeout: 8,
});

try {
  await db.begin(async (tx) => {
    await tx.unsafe(migration);
  });
  console.log("Sandbox tables and runtime grants applied.");
} finally {
  await db.end();
}
