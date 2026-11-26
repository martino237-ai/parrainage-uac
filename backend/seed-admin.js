require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env' });
const bcrypt = require('bcryptjs');
const pool = require('./db');
const { assertAdminCredentials } = require('./config');
(async () => {
  const u = process.env.ADMIN_USER, p = process.env.ADMIN_PASSWORD;
  assertAdminCredentials(u, p);
  const h = await bcrypt.hash(p, 10);
  const isPg = !!(process.env.DB_DRIVER === 'postgres' || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL);
  if (isPg) {
    await pool.query('INSERT INTO admins (username, password_hash) VALUES ($1, $2) ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash', [u, h]);
  } else {
    await pool.query('INSERT INTO admins (username, password_hash) VALUES (?, ?) ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)', [u, h]);
  }
  console.log('Compte administrateur prêt.');
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
