const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { gzip } = require('node:zlib');

const gzipAsync = promisify(gzip);
const TABLES = ['campagne', 'admins', 'participants', 'couples', 'tirages_log', 'audit_log'];

function encodeValue(value) {
  if (Buffer.isBuffer(value)) return { $binary: value.toString('base64') };
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(encodeValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encodeValue(item)]));
  }
  return value;
}

function decodeValue(value) {
  if (Array.isArray(value)) return value.map(decodeValue);
  if (value && typeof value === 'object') {
    if (Object.keys(value).length === 1 && typeof value.$binary === 'string') {
      return Buffer.from(value.$binary, 'base64');
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decodeValue(item)]));
  }
  return value;
}

async function createBackup(pool) {
  if (process.env.NODE_ENV === 'production' && !process.env.BACKUP_DIR) {
    throw new Error('BACKUP_DIR doit pointer vers un stockage persistant avant l’ouverture de la cérémonie.');
  }

  const directory = process.env.BACKUP_DIR || path.join(__dirname, 'backups');
  const isPostgres = !!(process.env.DB_DRIVER === 'postgres' || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL);
  const connection = await pool.getConnection();
  let transactionOpen = false;
  try {
    if (isPostgres) await connection.beginSnapshot();
    else await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    transactionOpen = true;

    const tables = {};
    for (const table of TABLES) {
      const [rows] = await connection.query(`SELECT * FROM ${table}`);
      tables[table] = rows.map(encodeValue);
    }

    await connection.commit();
    transactionOpen = false;

    const contents = Buffer.from(JSON.stringify({
      format: 1,
      created_at: new Date().toISOString(),
      driver: isPostgres ? 'postgres' : 'mysql',
      tables
    }));
    const compressed = await gzipAsync(contents);
    await fs.mkdir(directory, { recursive: true });

    const filename = `parrainage-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID()}.json.gz`;
    const finalPath = path.join(directory, filename);
    const temporaryPath = `${finalPath}.tmp`;
    try {
      await fs.writeFile(temporaryPath, compressed, { flag: 'wx', mode: 0o600 });
      await fs.rename(temporaryPath, finalPath);
    } catch (error) {
      await fs.rm(temporaryPath, { force: true });
      throw error;
    }

    return {
      filename,
      bytes: compressed.length,
      rows: Object.fromEntries(Object.entries(tables).map(([table, rows]) => [table, rows.length]))
    };
  } catch (error) {
    if (transactionOpen) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Échec de fermeture de la transaction de sauvegarde :', rollbackError.message);
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { createBackup, decodeValue, encodeValue, TABLES };
