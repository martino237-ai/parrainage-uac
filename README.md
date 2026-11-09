# Parrainage UAC

Application web : inscription des parrains et filleuls, pointage, tirage de couples avec photos sur grand écran, remplacement de l'absent.

## Lancer en local (Windows, Mac, Linux)
Prérequis : Node.js 18+ et PostgreSQL 14+ / Supabase.

1. **Base de données**
   - Localement, la base cible est PostgreSQL.
   - Avec Supabase, utilisez la chaîne “Connection string” ou le pooler partagé IPv4 si votre hébergeur est en IPv4.
   - La connexion directe Supabase utilise souvent IPv6 par défaut, ce qui peut échouer sur Render.
2. **Backend**
   ```
   cd backend
   npm install
   npm run migrate
   npm run seed-admin
   npm start
   ```
   Variables requises dans `.env` : `JWT_SECRET`, `DB_DRIVER=postgres`, `DATABASE_URL`, `PGSSL=true`, `ADMIN_USER`, `ADMIN_PASSWORD`.
3. **Frontend (développement)**
   ```
   cd frontend
   npm install
   npm run dev               -> http://localhost:5173
   ```

## Déploiement Render + Supabase
- Type de service : Web Service Render
- Racine : `backend`
- Build command : `npm install`
- Start command : `node server.js`
- Variables : `DB_DRIVER=postgres`, `DATABASE_URL`, `PGSSL=true`, `JWT_SECRET`, `FRONT_URL`, `CORS_ORIGIN`
- Si Render ne connecte pas à Supabase en IPv6 : utiliser le pooler partagé IPv4 ou activer l’IPv4 dédiée dans Supabase.
- Exemple de `DATABASE_URL` compatible Render via pooler partagé :
  ```env
  DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@aws-0-eu-west-3.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require
  ```
- Exemple de `DATABASE_URL` directe :
  ```env
  DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@db.lleaesmkcfolvstekyak.supabase.co:5432/postgres
  ```

## Mode cérémonie (un seul processus, sans internet)
```
cd frontend && npm install && npm run build
cd ../backend && npm start   -> http://localhost:4000
```
- Inscription : `/`   - Comité : `/admin`   - Projecteur : `/projection` (plein écran, touche F11)

## Hébergement gratuit
- **Base** : Aiven for MySQL (plan gratuit). Importer `database/schema.sql`. Variables : `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`.
- **Backend** : Render (Web Service, racine `backend`, build `npm install`, start `npm start`). Variables : celles de `.env.example`, avec `FRONT_URL` et `CORS_ORIGIN` = adresse du site Netlify/Vercel. Le plan gratuit s'endort après 15 min : ouvrez `/api/health` 2 minutes avant la cérémonie, ou ajoutez un ping UptimeRobot.
- **Frontend** : Netlify (répertoire `frontend`, build `npm install && npm run build`, publish `dist`). Variable : `VITE_API_URL` = adresse du backend Render.
- Créer l'admin une fois : `npm run seed-admin` depuis votre PC avec le `.env` pointant vers Aiven.

## Déroulement
1. Phase **Inscriptions** : les étudiants s'inscrivent (photo obligatoire, matricule unique).
2. Phase **Inscriptions closes** : le comité valide ou rejette les dossiers.
3. Phase **Pointage** : le comité coche les présents.
4. Phase **Cérémonie** : ouvrir `/projection` sur le projecteur, piloter depuis `/admin` > Tirage.
5. Phase **Terminé** : exporter la liste (CSV ou Imprimer / PDF).

## Contraintes appliquées (serveur + base de données)
- Une inscription par matricule ; photo JPEG/PNG compressée à 300 Ko maximum côté navigateur et limitée côté serveur.
- Les inscriptions ne marchent que dans la phase « inscriptions » ; les phases avancent d'une étape à la fois.
- Seuls les dossiers validés ET présents sont tirés.
- Un parrain et un filleul peuvent chacun avoir au plus deux liens ; pendant la cérémonie, le comité peut proposer manuellement un deuxième lien dans l’un ou l’autre sens.
- Les parrains qui ont le moins de filleuls sont tirés en premier.
- Règles optionnelles : parrain d'un niveau supérieur, même filière.
- Un seul couple en attente à la fois ; tirages et validations en transaction verrouillée (aucun doublon possible).
- Absent : seul l'absent est remplacé, il est marqué non présent, l'autre reste à l'écran.
- Les photos ne sont publiques que pour les couples affichés ; le reste exige la connexion du comité.
- Connexion limitée à 10 essais par 15 minutes ; mots de passe chiffrés (bcrypt).
- Journal de toutes les actions du tirage.
- Rejets, suppressions, changements de phase, pointages et opérations de couple inscrits dans le journal d’audit protégé. Un motif est demandé pour les rejets, suppressions, remplacements et annulations.
- Les propositions sans remplaçant sont suspendues sans perdre le participant présent ; le comité peut réessayer le remplacement depuis l’onglet Tirage.

## Vérifications d’intégration

Le script `backend/test-workflows.js` exerce l’API contre une base de test dédiée et un serveur local. Il refuse toute exécution si la base n’est pas `parrainage_uac_test` ou si `TEST_BASE_URL` ne pointe pas vers localhost. Créez cette base vide, appliquez `database/schema.sql`, créez un administrateur de test avec `npm run seed-admin`, puis lancez le backend sur le port 4001. Dans un autre terminal configuré pour cette même base et `TEST_BASE_URL=http://127.0.0.1:4001`, lancez `npm run test:integration`. Les tests couvrent les inscriptions, les doublons, les règles de niveau, les phases, le pointage, la cérémonie, le remplacement, deux filleuls par parrain et la capacité maximale.
