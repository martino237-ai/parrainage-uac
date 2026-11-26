# Installation PostgreSQL

Prérequis : Node.js 18+, PostgreSQL 14+ et un compte autorisé à créer et modifier les tables. Supabase convient également.

## Base et backend

1. Créez une base applicative (ou sélectionnez une base dédiée) :

   ```sql
   CREATE DATABASE parrainage_uac;
   ```

2. Depuis `backend`, copiez `.env.example` vers `.env` et définissez :

   ```env
   DB_DRIVER=postgres
   DATABASE_URL=postgresql://<user>:<password>@<host>:5432/parrainage_uac
   PGSSL=true
   JWT_SECRET=<secret aléatoire unique de 32 caractères ou plus>
   ADMIN_USER=<identifiant choisi>
   ADMIN_PASSWORD=<mot de passe unique de 12 caractères ou plus>
   BACKUP_DIR=<chemin persistant et privé>
   ```

   Pour Supabase sur un hébergeur IPv4, le pooler partagé peut être nécessaire. Ne partagez jamais la chaîne de connexion. En production, configurez les secrets dans l’hébergeur et `BACKUP_DIR` vers un stockage persistant et privé.

   Le manifeste Render fourni utilise le plan gratuit, qui n’inclut pas de disque persistant. Pour y faire une cérémonie, configurez un stockage durable pour `BACKUP_DIR` ou choisissez un hébergeur avec stockage persistant ; un dossier éphémère ne constitue pas une sauvegarde durable.

3. Installez et préparez le schéma :

   ```powershell
   npm ci
   npm run migrate
   npm run seed-admin
   npm start
   ```

La migration crée les tables et ajoute la contrainte unique `(parrain_id, filleul_id)`. Si des doublons existants sont détectés, elle s’arrête sans les supprimer ; sauvegardez et corrigez ces données avant de recommencer.

## Frontend

Configurez `VITE_API_URL` avec l’adresse HTTPS de l’API avant le build, puis dans `frontend` :

```powershell
npm ci
npm run build
```

## Tests d’intégration

Les tests modifient les dossiers et phases : n’utilisez qu’une base de test vide.

1. Créez la base dédiée :

   ```sql
   CREATE DATABASE parrainage_uac_test;
   ```

2. Dans `backend`, copiez `.env.test.example` vers `.env.test`, puis configurez une connexion PostgreSQL pointant précisément vers `parrainage_uac_test`. Définissez également les identifiants admin de test.
3. Dans un terminal PowerShell :

   ```powershell
   Set-Location backend
   $env:DOTENV_CONFIG_PATH = '.env.test'
   npm run migrate
   npm run seed-admin
   npm start
   ```

4. Dans un second terminal PowerShell :

   ```powershell
   Set-Location backend
   $env:DOTENV_CONFIG_PATH = '.env.test'
   npm run test:integration
   ```

Les tests refusent toute base autre que `parrainage_uac_test` et toute URL d’API hors localhost. Ils couvrent l’API, les photos privées/publiques, les contraintes SQL, la sauvegarde, le tirage et le remplacement.

## Sauvegarder et restaurer

Avant chaque entrée en phase `ceremonie`, le backend crée une archive `.json.gz` cohérente de toutes les tables, photos incluses. En production, il refuse l’ouverture si `BACKUP_DIR` n’est pas défini. Ce répertoire doit être durable au-delà des redémarrages et déploiements ; le disque local éphémère d’un hébergeur ne suffit pas.

Les archives contiennent des données personnelles et des mots de passe hachés. Réservez leur accès aux personnes autorisées et prévoyez une copie hors site.

Pour restaurer, arrêtez l’application, choisissez la bonne configuration et renseignez l’archive et la confirmation du nom de base :

```powershell
$env:BACKUP_FILE = 'C:\chemin\prive\parrainage-....json.gz'
$env:RESTORE_CONFIRM_DATABASE = 'parrainage_uac'
node restore-backup.js
```

Le script effectue une sauvegarde de sécurité, puis remplace les données de la base confirmée. Vérifiez la cible avant exécution.
