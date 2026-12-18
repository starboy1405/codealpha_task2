require('dotenv').config();
const fs = require('fs');
const path = require('path');
const app = require('./src/app');
const pool = require('./src/config/db');

const PORT = Number(process.env.PORT) || 3000;

const uploadDirs = [
  path.join(__dirname, 'uploads', 'avatars'),
  path.join(__dirname, 'uploads', 'posts')
];

for (const dir of uploadDirs) {
  fs.mkdirSync(dir, { recursive: true });
}

async function checkStartupHealth() {
  if (!process.env.JWT_SECRET) {
    console.warn('[WARN] JWT_SECRET is not set in .env. Authentication endpoints will fail.');
  }

  try {
    await pool.query('SELECT 1');
    console.log('MySQL connection verified.');
  } catch (err) {
    const code = err.code || (Array.isArray(err.errors) && err.errors[0] && err.errors[0].code);
    if (code === 'ECONNREFUSED') {
      console.warn('[WARN] MySQL connection refused. Make sure MySQL is running.');
    } else if (code === 'ER_ACCESS_DENIED_ERROR') {
      console.warn('[WARN] MySQL authentication failed. Check DB_USER and DB_PASSWORD in .env.');
    } else if (code === 'ER_BAD_DB_ERROR') {
      console.warn('[WARN] Database "connecthub" does not exist yet. Run `npm run db:init`.');
    } else {
      console.warn(`[WARN] MySQL startup check failed (${code || err.message}). Run \`npm run db:init\` if tables are not initialized.`);
    }
  }
}

app.listen(PORT, () => {
  console.log(`ConnectHub server running on http://localhost:${PORT}`);
  checkStartupHealth();
});
