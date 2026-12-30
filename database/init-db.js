// Exécute database/schema.sql sans avoir besoin du client en ligne de commande mysql.
// Utilisation : npm run init-db
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
  const connexion = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await connexion.query(sql);
  await connexion.end();
  console.log('Base de données et tables créées.');
})().catch((e) => { console.error(' Échec :', e.message); process.exit(1); });
