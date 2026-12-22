import postgres from 'postgres';
import { supabaseRoot } from './supabase-root';

let pool: ReturnType<typeof postgres> | undefined;

export function databaseConfigured() {
  return Boolean(process.env.MOAJIP_DATABASE_URL?.trim());
}

// The only connection string accepted is the dedicated server-only runtime role.
// Supavisor's transaction pooler must not retain named prepared statements.
export async function query<T extends Record<string,unknown>>(
  sql: string, params: (string | number | boolean | null)[] = [],
): Promise<T[]> {
  if (!pool) {
    const url = new URL(process.env.MOAJIP_DATABASE_URL ?? '');
    if (!['postgresql:', 'postgres:'].includes(url.protocol)) throw new Error('Invalid database configuration');
    url.search = '';
    const local = process.env.NODE_ENV !== 'production' && ['localhost','127.0.0.1'].includes(url.hostname);
    const supabase = url.hostname.endsWith('.pooler.supabase.com') || url.hostname.endsWith('.supabase.co');
    pool = postgres(url.toString(), {
      ssl: local ? false : {
        rejectUnauthorized: true, servername: url.hostname,
        ...(supabase ? { ca: supabaseRoot } : {}),
      },
      prepare: false, max: 3, idle_timeout: 15, connect_timeout: 8,
      onnotice: () => {},
    });
  }
  return await pool.unsafe<T[]>(sql, params);
}
