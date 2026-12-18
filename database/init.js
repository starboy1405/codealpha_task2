require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function initDatabase() {
  let connection;
  try {
    connection = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      multipleStatements: true
    });

    const schemaPath = path.join(__dirname, 'schema.sql');
    const seedPath = path.join(__dirname, 'seed.sql');

    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await connection.query(schemaSql);
    console.log('Schema executed successfully.');

    if (fs.existsSync(seedPath)) {
      const seedSql = fs.readFileSync(seedPath, 'utf8');
      if (seedSql.trim()) {
        await connection.query(seedSql);
        console.log('Seed data inserted successfully.');
      }
    }

    console.log('Database initialization complete.');
    await connection.end();
    process.exit(0);
  } catch (err) {
    console.error('Database initialization failed:', err.message);
    if (connection) {
      await connection.end().catch(() => {});
    }
    process.exit(1);
  }
}

initDatabase();
