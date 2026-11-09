const assert = require('node:assert/strict');
const test = require('node:test');
const { canAddSecondRelationship, compatible, tirer } = require('./tirage-rules');

const campaign = { niveau_superieur: true, meme_filiere: false, capacite_parrain: 2 };
const parrain = { id: 1, niveau: 'L2', filiere: 'Informatique', nb: 0 };

test('accepte les niveaux PostgreSQL et MySQL et exige un niveau strictement supérieur', () => {
  assert.equal(compatible(parrain, { niveau: 'L1', filiere: 'Gestion' }, campaign), true);
  assert.equal(compatible({ ...parrain, niveau_superieur: undefined, niveau: 'L2' }, { niveau: 'L2' }, campaign), false);
  assert.equal(compatible({ ...parrain, niveau: 'L1' }, { niveau: 'L2' }, { ...campaign, niveau_superieur: 1 }), false);
});

test('applique la contrainte de filière seulement lorsqu’elle est activée', () => {
  const filleul = { niveau: 'L1', filiere: 'Gestion' };
  assert.equal(compatible(parrain, filleul, campaign), true);
  assert.equal(compatible(parrain, filleul, { ...campaign, meme_filiere: true }), false);
});

test('ne relâche jamais les règles pour fabriquer un couple incompatible', () => {
  assert.equal(tirer([parrain], [{ niveau: 'L2', filiere: 'Gestion' }], campaign), null);
});

test('tire un couple conforme parmi les candidats éligibles', () => {
  const pair = tirer([parrain], [{ id: 2, niveau: 'L1', filiere: 'Gestion' }], campaign);
  assert.equal(pair.p.id, parrain.id);
  assert.equal(pair.f.id, 2);
});

test('autorise un deuxième lien dans chaque sens, mais jamais un troisième', () => {
  assert.equal(canAddSecondRelationship(1, 0), true);
  assert.equal(canAddSecondRelationship(1, 1), true);
  assert.equal(canAddSecondRelationship(2, 0), false);
  assert.equal(canAddSecondRelationship(1, 2), false);
});