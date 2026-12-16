const fs = require('fs');
const path = require('path');
require('dotenv').config({
  path: fs.existsSync(path.join(__dirname, '..', '.env.local'))
    ? path.join(__dirname, '..', '.env.local')
    : path.join(__dirname, '..', '.env')
});
const { pool, ensureSchema } = require('./pool');

async function main() {
  if (!pool) {
    console.error('DATABASE_URL is not set in .env');
    process.exit(1);
  }
  await ensureSchema();
  console.log('Neon PostgreSQL schema initialized successfully.');
  await pool.end();
}

main().catch((err) => {
  console.error('Failed to initialize schema:', err);
  process.exit(1);
});
