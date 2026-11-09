const crypto = require('node:crypto');

const NIVEAUX = ['L1', 'L2', 'L3', 'M1', 'M2'];
const rank = niveau => NIVEAUX.indexOf(niveau);
const enabled = value => value === true || value === 1 || value === '1';
const norm = value => String(value).trim().toLowerCase();

function compatible(parrain, filleul, campagne) {
  if (enabled(campagne.niveau_superieur) && rank(parrain.niveau) <= rank(filleul.niveau)) return false;
  if (enabled(campagne.meme_filiere) && norm(parrain.filiere) !== norm(filleul.filiere)) return false;
  return true;
}

function canAddSecondRelationship(existingCount, otherCount) {
  return Number(existingCount) === 1 && Number(otherCount) < 2;
}

const pick = values => values.length ? values[crypto.randomInt(values.length)] : null;

function tirer(parrains, filleuls, campagne) {
  const admissibles = parrains
    .map(parrain => ({ parrain, filleuls: filleuls.filter(filleul => compatible(parrain, filleul, campagne)) }))
    .filter(candidate => candidate.filleuls.length);
  if (!admissibles.length) return null;

  const moinsServis = Math.min(...admissibles.map(candidate => Number(candidate.parrain.nb) || 0));
  const parrain = pick(admissibles.filter(candidate => (Number(candidate.parrain.nb) || 0) === moinsServis));
  return parrain ? { p: parrain.parrain, f: pick(parrain.filleuls) } : null;
}

module.exports = { canAddSecondRelationship, compatible, tirer };