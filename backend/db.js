require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env' });

const usePostgres = !!(process.env.DB_DRIVER === 'postgres' || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL);

function buildPgResult(sql, result) {
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  const fields = Array.isArray(result?.fields) ? result.fields : [];
  const isSelect = /^\s*SELECT\b/i.test(sql);
  if (isSelect) return [rows, fields];

  const rowCount = Number(result?.rowCount ?? rows.length ?? 0);
  const payload = { rowCount, affectedRows: rowCount, rows };

  const hasInsertId = /\s*INSERT\s+INTO\s+/i.test(sql);
  if (hasInsertId && rows[0] && typeof rows[0].id !== 'undefined') {
    payload.insertId = Number(rows[0].id);
  }

  return [payload, fields];
}

function normalizeQuery(sql, params = []) {
  let normalizedSql = sql;
  if (/^\s*INSERT\s+INTO\s+/i.test(normalizedSql) && !/RETURNING\b/i.test(normalizedSql)) {
    normalizedSql += ' RETURNING id';
  }
  if (!params || params.length === 0) return { text: normalizedSql, values: [] };
  let index = 0;
  const text = normalizedSql.replace(/\?/g, () => `$${++index}`);
  return { text, values: params };
}

if (usePostgres) {
  const { Pool } = require('pg');
  const connectionString = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || process.env.PG_DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL or SUPABASE_DB_URL is required when DB_DRIVER=postgres.');
  }

  const isSupabaseUrl = /supabase\.com|pooler\.supabase\.com/i.test(connectionString);
  const shouldUseSsl = process.env.DB_SSL === 'true' || process.env.PGSSL === 'true' || isSupabaseUrl;

  const pool = new Pool({
    connectionString,
    ssl: shouldUseSsl ? { rejectUnauthorized: false } : false,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });

  pool.on('error', (err) => {
    console.error('Erreur PostgreSQL / Supabase :', err.message);
    console.error('Vérifiez DATABASE_URL dans backend/.env. Copiez la chaîne exacte de Supabase > Database > Connection string.');
  });

  module.exports = {
    async query(sql, params = []) {
      const { text, values } = normalizeQuery(sql, params);
      const result = await pool.query(text, values);
      return buildPgResult(sql, result);
    },
    async getConnection() {
      const client = await pool.connect();
      return {
        async query(sql, params = []) {
          const { text, values } = normalizeQuery(sql, params);
          const result = await client.query(text, values);
          return buildPgResult(sql, result);
        },
        async beginTransaction() { await client.query('BEGIN'); },
        async beginSnapshot() { await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'); },
        async commit() { await client.query('COMMIT'); },
        async rollback() { await client.query('ROLLBACK'); },
        release() { client.release(); }
      };
    },
    end() {
      return pool.end();
    }
  };
} else {
  const mysql = require('mysql2/promise');
  module.exports = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: +(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'parrainage_uac',
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: 5,
    dateStrings: true,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined
  });
}
