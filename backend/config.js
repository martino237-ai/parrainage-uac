function assertJwtSecret(secret) {
  if (!secret || secret.length < 32 || /change|replace|remplace|example|secret/i.test(secret)) {
    throw new Error('JWT_SECRET doit être une valeur aléatoire dédiée de 32 caractères minimum.');
  }
}

function assertAdminCredentials(username, password) {
  if (typeof username !== 'string' || username.trim().length < 3 || username.length > 40 ||
    typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72 ||
    password === 'parrainage2026') {
    throw new Error('ADMIN_USER et un ADMIN_PASSWORD unique de 12 caractères minimum sont requis dans .env.');
  }
}

module.exports = { assertAdminCredentials, assertJwtSecret };
