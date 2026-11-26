const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { createBackup, decodeValue, encodeValue, TABLES } = require('./backup');
const { assertAdminCredentials, assertJwtSecret } = require('./config');

test('refuse les secrets JWT absents, prévisibles ou trop courts', () => {
  for (const secret of ['', 'secret', 'replace-me-with-a-random-secret']) {
    assert.throws(() => assertJwtSecret(secret));
  }
  assert.doesNotThrow(() => assertJwtSecret('a'.repeat(48)));
});

test('refuse les identifiants admin par défaut et les mots de passe trop courts', () => {
  assert.throws(() => assertAdminCredentials('admin', 'parrainage2026'));
  assert.throws(() => assertAdminCredentials('admin', 'short'));
  assert.doesNotThrow(() => assertAdminCredentials('comite-uac', 'une-cle-unique-et-longue'));
});

test('encode les photos binaires sans perdre les dates des sauvegardes', () => {
  const date = new Date('2026-11-27T00:00:00.000Z');
  const encoded = encodeValue({ photo: Buffer.from([0, 1, 255]), created_at: date });
  assert.deepEqual(encoded, {
    photo: { $binary: 'AAH/' },
    created_at: '2026-11-27T00:00:00.000Z'
  });
  assert.deepEqual(decodeValue(encoded), {
    photo: Buffer.from([0, 1, 255]),
    created_at: '2026-11-27T00:00:00.000Z'
  });
  assert.deepEqual(TABLES, ['campagne', 'admins', 'participants', 'couples', 'tirages_log', 'audit_log']);
});

test('crée une archive complète et compressée à partir d’un snapshot cohérent', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'parrainage-backup-test-'));
  const previousDirectory = process.env.BACKUP_DIR;
  const previousEnvironment = process.env.NODE_ENV;
  process.env.BACKUP_DIR = directory;
  process.env.NODE_ENV = 'test';
  let committed = false;
  let released = false;
  const tables = {
    campagne: [{ id: 1, phase: 'pointage' }],
    admins: [],
    participants: [{ id: 1, photo: Buffer.from([1, 2, 3]) }],
    couples: [],
    tirages_log: [],
    audit_log: []
  };
  const pool = {
    async getConnection() {
      return {
        async beginSnapshot() {},
        async query(sql) {
          const table = sql.match(/FROM ([a-z_]+)/)?.[1];
          return [tables[table] || []];
        },
        async commit() { committed = true; },
        async rollback() { assert.fail('Le snapshot ne doit pas être annulé'); },
        release() { released = true; }
      };
    }
  };

  try {
    const result = await createBackup(pool);
    const backupPath = path.join(directory, result.filename);
    const snapshot = JSON.parse(gunzipSync(fs.readFileSync(backupPath)).toString('utf8'));
    assert.equal(snapshot.tables.campagne[0].phase, 'pointage');
    assert.deepEqual(snapshot.tables.participants[0].photo, { $binary: 'AQID' });
    assert.equal(result.rows.participants, 1);
    assert.equal(committed, true);
    assert.equal(released, true);
  } finally {
    if (previousDirectory === undefined) delete process.env.BACKUP_DIR;
    else process.env.BACKUP_DIR = previousDirectory;
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
