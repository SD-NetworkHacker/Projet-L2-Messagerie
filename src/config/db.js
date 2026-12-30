// Connexion MySQL : un "pool" de connexions réutilisables.
// - `pool`  : version callback (requise par express-mysql-session)
// - `db`    : version promesses (utilisée par les modèles avec async/await)
require('dotenv').config({ quiet: true });
const mysql = require('mysql2');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'messagerie',
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
});

module.exports = { pool, db: pool.promise() };
