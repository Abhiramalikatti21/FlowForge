import { Pool } from 'pg';
import { env } from '../config/env.js';

function shouldUseSsl(connectionString: string): boolean {
  if (process.env.DATABASE_SSL === 'true') {
    return true;
  }
  if (process.env.DATABASE_SSL === 'false') {
    return false;
  }
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode');
    if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full') {
      return true;
    }
    if (parsed.hostname.endsWith('.render.com')) {
      return true;
    }
  } catch {
    // Ignore URL parse errors for non-standard connection strings
  }
  return false;
}

export const pool = new Pool({
  connectionString: env.databaseUrl,
  ...(shouldUseSsl(env.databaseUrl)
    ? { ssl: { rejectUnauthorized: false } }
    : {}),
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

export async function waitForDatabase(
  maxAttempts = 15,
  delayMs = 2000
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      if (attempt === maxAttempts) {
        throw err;
      }
      console.log(
        `Waiting for PostgreSQL (attempt ${attempt}/${maxAttempts})...`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
