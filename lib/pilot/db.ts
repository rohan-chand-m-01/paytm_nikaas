import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import { pilotSchema } from "./schema";

export interface Query {
  rows<T>(statement: string, parameters?: unknown[]): Promise<T[]>;
}

export interface Database extends Query {
  transaction<T>(run: (tx: Query) => Promise<T>): Promise<T>;
}

const shared = globalThis as typeof globalThis & { nikaasPilotDb?: Promise<Database> };

export function pilotEnabled() {
  return Boolean(process.env.NIKAAS_PILOT_DATABASE_URL || process.env.NIKAAS_LOCAL_PILOT_DB)
    && process.env.NIKAAS_PILOT_ENABLED === "1";
}

async function connect(): Promise<Database> {
  const url = process.env.NIKAAS_PILOT_DATABASE_URL;
  if (url) {
    const ca = process.env.NIKAAS_PILOT_DATABASE_CA;
    const pool = postgres(url, {
      ssl: ca ? { ca, rejectUnauthorized: true } : "verify-full",
      prepare: false, max: 4, idle_timeout: 20, connect_timeout: 8,
    });
    if (process.env.NIKAAS_PILOT_AUTO_MIGRATE === "1") {
      try {
        await pool.begin(async (tx) => {
          await tx`select pg_advisory_xact_lock(7152007)`;
          await tx.unsafe(pilotSchema);
        });
      } catch (error) {
        await pool.end();
        throw error;
      }
    }
    return {
      async rows<T>(statement: string, parameters: unknown[] = []) {
        return Array.from(await pool.unsafe(statement, parameters as never[])) as T[];
      },
      async transaction<T>(run: (tx: Query) => Promise<T>): Promise<T> {
        const result = await pool.begin((tx) => run({
          async rows<R>(statement: string, parameters: unknown[] = []) {
            return Array.from(await tx.unsafe(statement, parameters as never[])) as R[];
          },
        }));
        return result as T;
      },
    };
  }

  if (!process.env.NIKAAS_LOCAL_PILOT_DB) throw new Error("Pilot database is unavailable");
  const path = resolve(process.env.NIKAAS_LOCAL_PILOT_DB);
  await mkdir(dirname(path), { recursive: true });
  const db = new PGlite(path);
  await db.exec(pilotSchema);
  return {
    async rows<T>(statement: string, parameters: unknown[] = []) {
      return (await db.query<T>(statement, parameters)).rows;
    },
    transaction: (run) => db.transaction((tx) => run({
      async rows<T>(statement: string, parameters: unknown[] = []) {
        return (await tx.query<T>(statement, parameters)).rows;
      },
    })),
  };
}

export function pilotDatabase() {
  if (!pilotEnabled()) throw new Error("Pilot is disabled");
  return shared.nikaasPilotDb ??= connect().catch((error) => {
    delete shared.nikaasPilotDb;
    throw error;
  });
}
