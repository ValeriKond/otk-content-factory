import { Pool } from "pg";

/**
 * Хранилище данных ОТК (dwh-db-main, Postgres). Завод читает только витрины marts.* под пользователем
 * content_factory_ro (только чтение, таймаут запроса 15 с). Писать в DWH завод не может: сырые данные
 * загружает Dagu (DAG etl_social), витрины строит dbt (tag:social).
 */
let pool: Pool | null = null;

export function dwhConfigured() {
  return !!process.env.DWH_URL;
}

export async function dwhQuery<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  if (!process.env.DWH_URL) throw new Error("DWH_URL не задан");
  pool ??= new Pool({ connectionString: process.env.DWH_URL, max: 2, connectionTimeoutMillis: 8000, idleTimeoutMillis: 30_000 });
  const r = await pool.query(sql, params);
  return r.rows as T[];
}
