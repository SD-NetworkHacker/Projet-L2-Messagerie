// Crée le compte administrateur UNIQUE (et, avec --demo, des données de démonstration).
// Utilisation : npm run seed        |        npm run seed:demo
require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const { db, pool } = require('../src/config/db');

async function creerAdmin() {
  const [existants] = await db.query("SELECT id FROM utilisateurs WHERE role = 'admin'");
  if (existants.length > 0) {
    console.log('ℹ L\'administrateur existe déjà : rien à faire.');
    return;
  }
  const hash = await bcrypt.hash(process.env.ADMIN_MOT_DE_PASSE || 'Admin@2026', 12);
  await db.query(
    `INSERT INTO utilisateurs (nom, prenom, email, identifiant, mot_de_passe, role, statut, doit_changer_mdp)
     VALUES (?, ?, ?, ?, ?, 'admin', 'actif', 1)`,
    [
      process.env.ADMIN_NOM || 'Système',
      process.env.ADMIN_PRENOM || 'Admin',
      process.env.ADMIN_EMAIL || 'admin@messagerie.local',
      process.env.ADMIN_IDENTIFIANT || 'admin',
      hash,
    ]
  );
  console.log(`✔ Administrateur créé (identifiant : ${process.env.ADMIN_IDENTIFIANT || 'admin'}).`);
  console.log('  Le mot de passe devra être changé à la première connexion.');
}

async function creerDemo() {
  const hash = await bcrypt.hash('Demo@2026', 12);
  const comptes = [
    ['Diop', 'Mamadou', 'mamadou.diop@demo.sn', 'mdiop'],
    ['Fall', 'Awa', 'awa.fall@demo.sn', 'afall'],
    ['Ndiaye', 'Cheikh', 'cheikh.ndiaye@demo.sn', 'cndiaye'],
    ['Sow', 'Fatou', 'fatou.sow@demo.sn', 'fsow'],
  ];
  for (const [nom, prenom, email, identifiant] of comptes) {
    await db.query(
      `INSERT IGNORE INTO utilisateurs (nom, prenom, email, identifiant, mot_de_passe, doit_changer_mdp)
       VALUES (?, ?, ?, ?, ?, 0)`,
      [nom, prenom, email, identifiant, hash]
    );
  }
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM messages_generaux');
  if (n === 0) {
    const [u] = await db.query("SELECT id, identifiant FROM utilisateurs WHERE role = 'utilisateur'");
    const id = Object.fromEntries(u.map((x) => [x.identifiant, x.id]));
    await db.query(
      `INSERT INTO messages_generaux (utilisateur_id, type, contenu) VALUES
        (NULL, 'systeme', 'L''administrateur vient d''ajouter Mamadou Diop à la plateforme. Bienvenue à lui !'),
        (?, 'utilisateur', 'Bonjour tout le monde 👋'),
        (?, 'utilisateur', 'Salut Mamadou, bienvenue !'),
        (?, 'utilisateur', 'Quelqu''un a le support du cours de réseaux ?')`,
      [id.mdiop, id.afall, id.cndiaye]
    );
  }
  console.log('✔ Données de démonstration créées (mot de passe des comptes démo : Demo@2026).');
}

(async () => {
  await creerAdmin();
  if (process.argv.includes('--demo')) await creerDemo();
})()
  .catch((e) => { console.error('✘ Échec :', e.message); process.exitCode = 1; })
  .finally(() => pool.end());
