import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';

let pool: pg.Pool | undefined;

export function databasePool(connectionString: string) {
  if (!pool) {
    pool = new pg.Pool({ connectionString, max: 4, connectionTimeoutMillis: 6000 });
    if (process.env.VERCEL) attachDatabasePool(pool);
  }
  return pool;
}
