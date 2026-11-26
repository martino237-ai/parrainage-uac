const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env' });

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:4001';
const testHost = new URL(BASE_URL).hostname;
if (!['127.0.0.1', 'localhost', '::1'].includes(testHost)) {
  throw new Error('Tests refusés : TEST_BASE_URL doit pointer vers un serveur local.');
}

const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || process.env.PG_DATABASE_URL;
let postgresDatabase = null;
if (databaseUrl) {
  try { postgresDatabase = decodeURIComponent(new URL(databaseUrl).pathname.slice(1)); } catch {}
}
if (databaseUrl ? postgresDatabase !== 'parrainage_uac_test' : process.env.DB_NAME !== 'parrainage_uac_test') {
  throw new Error('Tests refusés : DB_NAME doit être parrainage_uac_test.');
}
const pool = require('./db');

async function request(endpoint, options) {
  return fetch(`${BASE_URL}${endpoint}`, options);
}

async function expectStatus(response, expected, message) {
  if (response.status !== expected) {
    const body = await response.text();
    assert.fail(`${message}; reçu HTTP ${response.status}: ${body}`);
  }
}

async function main() {
  const health = await request('/api/health');
  await expectStatus(health, 200, 'Le serveur de test doit répondre');
  assert.equal((await health.json()).ok, true, 'Le contrôle de santé doit indiquer que le serveur fonctionne');

  const anonymous = await request('/api/admin/audit');
  await expectStatus(anonymous, 401, 'Le journal doit être protégé');
  await expectStatus(await request('/api/admin/participants'), 401, 'Les dossiers doivent être protégés');

  const login = await request('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: process.env.ADMIN_USER, password: process.env.ADMIN_PASSWORD })
  });
  await expectStatus(login, 200, 'Le compte administrateur de test doit pouvoir se connecter');
  const { token } = await login.json();
  assert.ok(token, 'La connexion doit renvoyer un jeton');
  const headers = { Authorization: `Bearer ${token}` };
  const jsonHeaders = { ...headers, 'Content-Type': 'application/json' };

  const rules = await request('/api/admin/campagne', {
    method: 'PUT', headers: jsonHeaders,
    body: JSON.stringify({ capacite_parrain: 2, niveau_superieur: true, meme_filiere: false })
  });
  await expectStatus(rules, 200, 'Les règles de test doivent pouvoir être configurées avant la cérémonie');
  const campaign = await (await request('/api/campagne')).json();
  assert.equal(Number(campaign.capacite_parrain), 2, 'Un parrain doit pouvoir accueillir deux filleuls');
  assert.equal(Boolean(campaign.niveau_superieur), true, 'Le parrain doit être de niveau supérieur');
  assert.equal(Boolean(campaign.meme_filiere), false, 'La filière ne doit pas bloquer le test');

  const photoBytes = fs.readFileSync(path.join(__dirname, 'logo.jpg'));
  async function register({ matricule, role = 'filleul', niveau = 'L1', validPhoto = true, oversizedPhoto = false }) {
    const form = new FormData();
    form.set('role', role);
    form.set('nom', `Participant ${matricule}`);
    form.set('matricule', matricule);
    form.set('filiere', 'Informatique');
    form.set('niveau', niveau);
    form.set('telephone', '+237 60000000');
    const bytes = oversizedPhoto
      ? Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(300 * 1024)])
      : validPhoto ? photoBytes : Buffer.from('not-an-image');
    form.set('photo', new Blob([bytes],
      { type: validPhoto ? 'image/jpeg' : 'text/plain' }), validPhoto ? 'portrait.jpg' : 'portrait.txt');
    return request('/api/inscription', { method: 'POST', body: form });
  }

  const registration = await register({ matricule: 'TEST-0001' });
  await expectStatus(registration, 201, 'Une inscription avec photo valide doit réussir');
  const unpaired = await (await request('/api/admin/participants', { headers })).json();
  const unpairedParticipant = unpaired.find(row => row.matricule === 'TEST-0001');
  await expectStatus(await request(`/api/photo/${unpairedParticipant.id}`), 404,
    'La photo d’un participant sans couple ne doit pas être publique');

  await expectStatus(await register({ matricule: 'TEST-PARRAIN-L1', role: 'parrain', niveau: 'L1' }), 400,
    'Un parrain doit être au moins en L2 quand la règle de niveau supérieur est active');
  await expectStatus(await register({ matricule: 'TEST-FILLEUL-M2', role: 'filleul', niveau: 'M2' }), 400,
    'Un filleul ne peut pas être en M2 quand la règle de niveau supérieur est active');

  const invalidPhoto = await register({ matricule: 'TEST-IMAGE', validPhoto: false });
  await expectStatus(invalidPhoto, 400, 'Un fichier qui n’est pas une vraie image doit être refusé');
  const oversizedPhoto = await register({ matricule: 'TEST-LARGE', oversizedPhoto: true });
  await expectStatus(oversizedPhoto, 400, 'Une photo dépassant 300 Ko doit être refusée par le serveur');

  for (const participant of [
    { matricule: 'TEST-0002', role: 'filleul', niveau: 'L1' },
    { matricule: 'TEST-0003', role: 'parrain', niveau: 'L2' },
    { matricule: 'TEST-0004', role: 'parrain', niveau: 'L2' },
    { matricule: 'TEST-0005', role: 'parrain', niveau: 'L2' },
    { matricule: 'TEST-0006', role: 'filleul', niveau: 'L1' },
    { matricule: 'TEST-0007', role: 'filleul', niveau: 'L1' }
  ]) {
    await expectStatus(await register(participant), 201, `L’inscription ${participant.matricule} doit réussir`);
  }
  await expectStatus(await register({ matricule: 'TEST-0001', role: 'parrain', niveau: 'L2' }), 409,
    'Un matricule ne doit pas être inscrit deux fois, même avec un autre rôle');

  const participantsResponse = await request('/api/admin/participants', { headers });
  await expectStatus(participantsResponse, 200, 'La liste des participants doit être réservée au comité');
  const participants = await participantsResponse.json();
  const participantByMatricule = new Map(participants.map(row => [row.matricule, row]));
  for (const matricule of ['TEST-0001', 'TEST-0002', 'TEST-0003', 'TEST-0004', 'TEST-0005', 'TEST-0006', 'TEST-0007']) {
    assert.ok(participantByMatricule.has(matricule), `Le dossier ${matricule} doit être présent`);
  }

  const missingReason = await request(`/api/admin/participants/${participantByMatricule.get('TEST-0001').id}/dossier`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ dossier: 'rejete' })
  });
  await expectStatus(missingReason, 400, 'Un rejet sans motif doit être refusé');

  const rejection = await request(`/api/admin/participants/${participantByMatricule.get('TEST-0001').id}/dossier`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ dossier: 'rejete', motif: 'Dossier de test incomplet' })
  });
  await expectStatus(rejection, 200, 'Un rejet motivé doit réussir');

  const transition = async phase => {
    const response = await request('/api/admin/campagne', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({ phase })
    });
    await expectStatus(response, 200, `La transition vers ${phase} doit réussir`);
  };
  const updateDossier = async (id, dossier) => {
    const response = await request(`/api/admin/participants/${id}/dossier`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({ dossier })
    });
    await expectStatus(response, 200, `Le dossier doit pouvoir passer à ${dossier}`);
  };

  await transition('closes');
  const backwardsTransition = await request('/api/admin/campagne', {
    method: 'PUT',
    headers: jsonHeaders,
    body: JSON.stringify({ phase: 'inscriptions' })
  });
  await expectStatus(backwardsTransition, 409, 'Une phase clôturée ne doit pas pouvoir être rouverte');
  for (const matricule of ['TEST-0002', 'TEST-0003', 'TEST-0004', 'TEST-0005', 'TEST-0006', 'TEST-0007']) {
    await updateDossier(participantByMatricule.get(matricule).id, 'valide');
  }

  const lateRegistration = await register({ matricule: 'TEST-LATE' });
  await expectStatus(lateRegistration, 403, 'Les nouvelles inscriptions doivent être bloquées après clôture');
  await transition('pointage');

  for (const matricule of ['TEST-0002', 'TEST-0003', 'TEST-0004', 'TEST-0005', 'TEST-0006', 'TEST-0007']) {
    const id = participantByMatricule.get(matricule).id;
    const response = await request(`/api/admin/participants/${id}/present`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({ present: true })
    });
    await expectStatus(response, 200, `${matricule} doit pouvoir être pointé présent`);
  }

  await transition('ceremonie');
  await expectStatus(await request('/api/admin/tirage', { method: 'POST', headers }), 200,
    'Le serveur doit proposer un couple avec les candidats admissibles');
  const initialState = await (await request('/api/projection')).json();
  assert.ok(initialState.propose, 'La proposition doit être publiée');
  const retainedFilleul = initialState.propose.filleul.id;
  const replacedParrain = initialState.propose.parrain.id;

  const absence = await request('/api/admin/tirage/absent', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ qui: 'parrain', motif: 'Absence vérifiée pendant le test' })
  });
  await expectStatus(absence, 200, 'Le remplacement du seul parrain absent doit réussir');
  const replacementState = await absence.json();
  assert.ok(replacementState.propose, 'Le remplacement doit rester en attente de validation');
  assert.equal(replacementState.propose.filleul.id, retainedFilleul, 'Le filleul présent doit être conservé');
  assert.notEqual(replacementState.propose.parrain.id, replacedParrain, 'Seul le parrain absent doit être remplacé');

  const secondParrainId = replacementState.propose.parrain.id;
  const validation = await request('/api/admin/tirage/valider', { method: 'POST', headers });
  await expectStatus(validation, 200, 'Un couple encore admissible doit pouvoir être validé');
  const validatedState = await validation.json();
  assert.equal(validatedState.total, 1, 'Le couple validé doit être compté');
  await expectStatus(await request(`/api/photo/${validatedState.dernier.parrain.id}`), 200,
    'La photo d’un couple affiché doit être publique');
  let duplicatePairRejected = false;
  try {
    const [result] = await pool.query(
      "INSERT INTO couples (parrain_id, filleul_id, statut) VALUES (?, ?, 'valide')",
      [validatedState.dernier.parrain.id, validatedState.dernier.filleul.id]
    );
    await pool.query('DELETE FROM couples WHERE id = ?', [result.insertId]);
  } catch (error) {
    duplicatePairRejected = ['ER_DUP_ENTRY', '23505'].includes(error.code);
  }
  assert.equal(duplicatePairRejected, true, 'La base doit interdire deux fois la même relation parrain-filleul');

  const loadBalanceOptions = async (direction, sourceId) => {
    const query = new URLSearchParams({ direction, ...(sourceId ? { source_id: sourceId } : {}) });
    const response = await request('/api/admin/tirage/equilibrage?' + query, { headers });
    await expectStatus(response, 200, `Les options d’équilibrage ${direction} doivent être accessibles`);
    return response.json();
  };
  const proposerLien = async (direction, sourceId, candidatId) => {
    const response = await request('/api/admin/tirage/equilibrage', {
      method: 'POST', headers: jsonHeaders,
      body: JSON.stringify({ direction, source_id: sourceId, candidat_id: candidatId })
    });
    await expectStatus(response, 200, `La proposition d’équilibrage ${direction} doit réussir`);
    const state = await response.json();
    assert.ok(state.propose, 'Le lien choisi doit être proposé avant sa validation');
    await expectStatus(await request('/api/admin/tirage/valider', { method: 'POST', headers }), 200,
      'Le lien d’équilibrage doit pouvoir être validé');
  };

  const parrainOptions = await loadBalanceOptions('parrain');
  assert.ok(parrainOptions.sources.some(person => person.id === secondParrainId),
    'Le parrain du premier couple doit pouvoir être sélectionné pour recevoir un deuxième filleul');
  const filleulCandidates = await loadBalanceOptions('parrain', secondParrainId);
  assert.ok(filleulCandidates.candidats.length, 'Un filleul éligible doit être proposé au parrain');
  await proposerLien('parrain', secondParrainId, filleulCandidates.candidats[0].id);

  const secondParrainOptions = await loadBalanceOptions('filleul');
  assert.ok(secondParrainOptions.sources.some(person => person.id === retainedFilleul),
    'Le filleul du premier couple doit pouvoir être sélectionné pour recevoir un deuxième parrain');
  const parrainCandidates = await loadBalanceOptions('filleul', retainedFilleul);
  assert.ok(parrainCandidates.candidats.length, 'Un deuxième parrain éligible doit être proposé au filleul');
  await proposerLien('filleul', retainedFilleul, parrainCandidates.candidats[0].id);

  const parrainLimit = await loadBalanceOptions('parrain');
  assert.ok(!parrainLimit.sources.some(person => person.id === secondParrainId),
    'Un parrain ayant déjà deux filleuls ne peut pas être sélectionné une troisième fois');
  const filleulLimit = await loadBalanceOptions('filleul');
  assert.ok(!filleulLimit.sources.some(person => person.id === retainedFilleul),
    'Un filleul ayant déjà deux parrains ne peut pas être sélectionné une troisième fois');

  const auditResponse = await request('/api/admin/audit', { headers });
  await expectStatus(auditResponse, 200, 'Le journal doit être accessible au comité');
  const entries = await auditResponse.json();
  assert.ok(entries.some(row => row.action === 'participant.inscription'), 'L’inscription doit être journalisée');
  assert.ok(entries.some(row => row.action === 'participant.dossier.rejete' && row.reason === 'Dossier de test incomplet'),
    'Le rejet et son motif doivent être journalisés');
  assert.ok(entries.some(row => row.action === 'couple.remplacement' && row.reason === 'Absence vérifiée pendant le test'),
    'Le remplacement et son motif doivent être journalisés');
  assert.equal(entries.filter(row => row.action === 'couple.validation').length, 3,
    'Les trois validations doivent être journalisées');
  assert.equal(entries.filter(row => row.action === 'couple.equilibrage').length, 2,
    'Les deux choix d’équilibrage doivent être journalisés');
  const backupEntry = entries.find(row => row.action === 'campagne.sauvegarde-ceremonie');
  assert.ok(backupEntry, 'La sauvegarde doit être inscrite au journal avant la cérémonie');
  const backupDirectory = process.env.BACKUP_DIR || path.join(__dirname, 'backups');
  const backupFile = path.resolve(backupDirectory, backupEntry.details.fichier);
  const snapshot = JSON.parse(gunzipSync(fs.readFileSync(backupFile)).toString('utf8'));
  assert.equal(snapshot.format, 1, 'La sauvegarde doit avoir le format attendu');
  assert.equal(snapshot.tables.campagne[0].phase, 'pointage',
    'La sauvegarde doit représenter la base juste avant l’ouverture de la cérémonie');
  fs.rmSync(backupFile);

  console.log('Tests d’intégration réussis : santé, accès, confidentialité des photos, inscriptions, tirage, contraintes SQL, sauvegarde, remplacement, équilibrage et audit.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => pool.end());
