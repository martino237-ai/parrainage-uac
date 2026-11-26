# Parrainage UAC

Application de mentorat étudiant : inscription des parrains et filleuls, validation des dossiers, pointage et tirage de relations d’accompagnement projetées en direct.

## Choisir une base de données

- [Installation MySQL](./docs/installation-mysql.md)
- [Installation PostgreSQL / Supabase](./docs/installation-postgresql.md)

Les guides couvrent la configuration locale, le déploiement, les sauvegardes avant cérémonie et les tests.

## Développement rapide

Prérequis : Node.js 18+ et MySQL 8+ ou PostgreSQL 14+.

1. Dans `backend`, copiez `.env.example` vers `.env`, puis renseignez les paramètres selon le guide de la base utilisée.
2. Créez des secrets uniques : `JWT_SECRET` aléatoire d’au moins 32 caractères, `ADMIN_USER` explicite et mot de passe admin d’au moins 12 caractères. Les valeurs d’exemple sont volontairement vides.
3. Lancez :

   ```powershell
   Set-Location backend
   npm ci
   npm run migrate
   npm run seed-admin
   npm start
   ```

4. Dans un autre terminal :

   ```powershell
   Set-Location frontend
   npm ci
   npm run dev
   ```

## Écrans

- `/` : inscription du nouvel étudiant.
- `/admin` : espace comité, validation et tirage.
- `/projection` : affichage de la cérémonie.
- Onglet **Guide académique** : repères pratiques pour qu’un étudiant expérimenté accompagne un nouvel arrivant, tout en encourageant son autonomie.

## Qualité et tests

Depuis `backend` :

```powershell
npm run test:backend
npm run test:rules
```

Les tests d’API s’exécutent uniquement contre une base dédiée `parrainage_uac_test`. Suivez les étapes isolées du fichier [Installation PostgreSQL](./docs/installation-postgresql.md) ou [Installation MySQL](./docs/installation-mysql.md).

## Sauvegarde et reprise

Avant chaque ouverture de cérémonie, le backend écrit une sauvegarde compressée contenant les tables métier, les comptes et les photos. En production, `BACKUP_DIR` doit désigner un stockage persistant ; sans ce paramètre, l’ouverture est refusée. Ces archives contiennent des données personnelles et doivent rester privées.

Une proposition en cours est conservée dans la base et réapparaît automatiquement après redémarrage du backend. Le guide de chaque base décrit la restauration manuelle d’une archive.
