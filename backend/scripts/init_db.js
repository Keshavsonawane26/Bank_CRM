import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createPool } from '../db.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function readSql(filePath) {
  const sql = await fs.readFile(filePath, 'utf8');
  return sql
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

async function resolveFirstExisting(paths) {
  for (const p of paths) {
    try { await fs.access(p); return p; } catch {}
  }
  return null;
}

async function main() {
  const root = path.resolve(__dirname, '..', '..');
  const backendRoot = path.resolve(__dirname, '..');
  const candidates = [
    path.join(backendRoot, 'database', 'schema.sql'),
    path.join(root, 'database', 'schema.sql'),
    path.resolve(root, '..', 'final_version', 'backend', 'database', 'schema.sql'),
    path.resolve(root, '..', 'crm_bank_web', 'database', 'schema.sql'),
    path.resolve(root, '..', 'crm_bank_node', 'database', 'schema.sql')
  ];
  const seedCandidates = [
    path.join(backendRoot, 'database', 'seed.sql'),
    path.join(root, 'database', 'seed.sql'),
    path.resolve(root, '..', 'final_version', 'backend', 'database', 'seed.sql'),
    path.resolve(root, '..', 'crm_bank_web', 'database', 'seed.sql'),
    path.resolve(root, '..', 'crm_bank_node', 'database', 'seed.sql')
  ];

  const schemaPath = await resolveFirstExisting(candidates);
  const seedPath = await resolveFirstExisting(seedCandidates);
  if (!schemaPath) {
    console.error('Could not find schema.sql. Checked:', candidates);
    process.exit(1);
  }

  const schemaStatements = await readSql(schemaPath);
  const seedStatements = seedPath ? await readSql(seedPath) : [];

  const pool = createPool();
  const conn = await pool.getConnection();
  try {
    for (const stmt of schemaStatements) {
      // console.log('SQL>', stmt.substring(0, 80));
      // Execute DDL/DML one by one
      // eslint-disable-next-line no-await-in-loop
      await conn.query(stmt);
    }
    for (const stmt of seedStatements) {
      // eslint-disable-next-line no-await-in-loop
      await conn.query(stmt);
    }
    console.log('Database initialized and seeded.');
  } catch (e) {
    console.error('DB init failed:', e.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

main();


