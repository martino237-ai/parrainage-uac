require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env' });
const fs = require('node:fs/promises');
const { promisify } = require('node:util');
const { gunzip } = require('node:zlib');
const pool = require('./db');
const { createBackup, decodeValue, TABLES } = require('./backup');

const gunzipAsync = promisify(gunzip);
const ORDER = ['campagne', 'admins', 'participants', 'couples', 'tirages_log', 'audit_log'];

function getTargetDatabase() {
  const url = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || process.env.PG_DATABASE_URL;
  if (!url) return process.env.DB_NAME || 'parrainage_uac';
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

async function restoreBackup() {
  const file = process.env.BACKUP_FILE;
  const targetDatabase = getTargetDatabase();
  if (!file) throw new Error('BACKUP_FILE doit désigner le fichier .json.gz à restaurer.');
  if (!targetDatabase || process.env.RESTORE_CONFIRM_DATABASE !== targetDatabase) {
    throw new Error('Restauration refusée : RESTORE_CONFIRM_DATABASE doit correspondre exactement à la base cible.');
  }

  const compressed = await fs.readFile(file);
  const backup = JSON.parse((await gunzipAsync(compressed)).toString('utf8'));
  if (backup.format !== 1 || !backup.tables || TABLES.some(table => !Array.isArray(backup.tables[table]))) {
    throw new Error('Format de sauvegarde invalide ou incomplet.');
  }
  if (backup.tables.campagne.length !== 1 || Number(backup.tables.campagne[0].id) !== 1) {
    throw new Error('La sauvegarde doit contenir exactement la campagne principale.');
  }

  const safetyCopy = await createBackup(pool);
  console.log('Sauvegarde de sécurité créée avant restauration :', safetyCopy.filename);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const table of [...ORDER].reverse()) await connection.query(`DELETE FROM ${table}`);
    for (const table of ORDER) {
      for (const encodedRow of backup.tables[table]) {
        const row = decodeValue(encodedRow);
        const columns = Object.keys(row);
        if (!columns.length || columns.some(column => !/^[a-z_]+$/.test(column))) {
          throw new Error(`Colonnes invalides dans la sauvegarde (${table}).`);
        }
        const placeholders = columns.map(() => '?').join(', ');
        await connection.query(
          `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
          columns.map(column => row[column])
        );
      }
    }
    const isPostgres = !!(process.env.DB_DRIVER === 'postgres' || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL);
    if (isPostgres) {
      for (const table of ['admins', 'participants', 'couples', 'tirages_log', 'audit_log']) {
        await connection.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'),
          COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM ${table}`);
      }
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  console.log('Restauration terminée pour la base confirmée.');
}

restoreBackup()
  .catch(error => {
    console.error('Échec de la restauration :', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
