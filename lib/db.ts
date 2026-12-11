import { neon } from "@neondatabase/serverless";
import { SCHEMA_STATEMENTS } from "@/lib/results/schema";

// Minimal tagged-template SQL surface so the same query code can run against
// Neon in production and an in-memory Postgres (PGlite) in the test script.
export type Sql = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>;

export interface Db {
  sql: Sql;
  raw: (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
}

/** True once a Neon connection string is present in the environment. */
export function dbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function toQuery(strings: TemplateStringsArray, values: unknown[]): string {
  let text = strings[0] ?? "";
  for (let i = 0; i < values.length; i += 1) {
    text += `$${i + 1}${strings[i + 1] ?? ""}`;
  }
  return text;
}

/** Wraps any `(text, params) => rows` runner in the tagged-template shape. */
export function makeSql(
  runner: (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>,
): Sql {
  return (strings, ...values) => runner(toQuery(strings, values), values);
}

let cached: Db | null = null;
let schemaReady = false;

export function getDb(): Db | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!cached) {
    // Neon's typing only advertises the tagged-template form; the same client
    // also accepts (text, params) at runtime, which the schema bootstrap needs.
    const client = neon(url) as unknown as (
      text: string,
      params?: unknown[],
    ) => Promise<Record<string, unknown>[]>;
    const raw = (text: string, params: unknown[] = []) => client(text, params);
    cached = { sql: makeSql(raw), raw };
  }
  return cached;
}

/** Creates the two tables on first use. Idempotent and safe to call per request. */
export async function ensureSchema(db: Db): Promise<void> {
  if (schemaReady) return;
  for (const statement of SCHEMA_STATEMENTS) {
    await db.raw(statement);
  }
  schemaReady = true;
}

/** Test hook: drops the cached client so a fresh environment can be picked up. */
export function resetDbCacheForTests(): void {
  cached = null;
  schemaReady = false;
}
