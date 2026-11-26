# Installation MySQL

Prérequis : Node.js 18+, MySQL 8+ (InnoDB) et un compte disposant des droits de création/modification des tables.

## Base et backend

1. Créez une base avec encodage Unicode :

   ```sql
   CREATE DATABASE parrainage_uac CHARACTER SET utf8mb4;
   ```

2. Importez `database/schema.sql` dans cette base (par exemple avec MySQL Workbench ou le client `mysql`).
3. Depuis `backend`, copiez `.env.example` vers `.env` et définissez :

   ```env
   DB_DRIVER=mysql
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=...
   DB_PASSWORD=...
   DB_NAME=parrainage_uac
   DB_SSL=false
   JWT_SECRET=<secret aléatoire unique de 32 caractères ou plus>
   ADMIN_USER=<identifiant choisi>
   ADMIN_PASSWORD=<mot de passe unique de 12 caractères ou plus>
   BACKUP_DIR=<chemin persistant et privé>
   ```

   Ne publiez jamais `.env`. En production, configurez les variables dans le gestionnaire de secrets de l’hébergeur et le répertoire de sauvegarde sur un disque persistant.

4. Installez et appliquez les migrations :

   ```powershell
   npm ci
   npm run migrate
   npm run seed-admin
   npm start
   ```

`npm run migrate` crée les tables manquantes et ajoute la contrainte unique `(parrain_id, filleul_id)`. Si des doublons préexistants sont détectés, la migration s’arrête sans les supprimer : sauvegardez la base, résolvez ces doublons, puis relancez-la.

## Frontend

Configurez `VITE_API_URL` avec l’adresse HTTPS de l’API avant le build, puis dans `frontend` :

```powershell
npm ci
npm run build
```

## Tests d’intégration

Ne dirigez jamais ces tests vers une base de production : ils créent plusieurs dossiers et modifient les phases.

1. Créez une base vide réservée aux tests :

   ```sql
   CREATE DATABASE parrainage_uac_test CHARACTER SET utf8mb4;
   ```

2. Importez `database/schema.sql` dans `parrainage_uac_test`.
3. Dans `backend`, copiez `.env.test.example` vers `.env.test`, puis définissez `DB_DRIVER=mysql`, les accès locaux, `DB_NAME=parrainage_uac_test`, un secret JWT de test et un mot de passe de test unique.
4. Dans un terminal PowerShell :

   ```powershell
   Set-Location backend
   $env:DOTENV_CONFIG_PATH = '.env.test'
   npm run migrate
   npm run seed-admin
   npm start
   ```

5. Dans un second terminal PowerShell :

   ```powershell
   Set-Location backend
   $env:DOTENV_CONFIG_PATH = '.env.test'
   npm run test:integration
   ```

Le script refuse de démarrer si le nom de la base n’est pas exactement `parrainage_uac_test` ou si l’API ne pointe pas vers localhost. Les tests incluent confidentialité des photos, API, sauvegarde, unicité des relations et flux de remplacement.

## Sauvegarder et restaurer

Une archive `.json.gz` est créée automatiquement avant chaque passage à la phase `ceremonie`. Elle inclut les photos et informations personnelles : protégez le répertoire et définissez une rétention adaptée.

Pour restaurer, arrêtez l’application, configurez `DOTENV_CONFIG_PATH` pour la bonne configuration et fournissez le chemin exact de l’archive ainsi qu’une confirmation du nom de la base cible :

```powershell
$env:BACKUP_FILE = 'C:\chemin\prive\parrainage-....json.gz'
$env:RESTORE_CONFIRM_DATABASE = 'parrainage_uac'
node restore-backup.js
```

La restauration crée d’abord une sauvegarde de sécurité, puis remplace les données de la base confirmée. Vérifiez le nom de la cible et l’archive avant de lancer cette commande.
