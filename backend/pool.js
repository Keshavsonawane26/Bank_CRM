import mysql from 'mysql2/promise';

const config = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || 'kss2604',
  database: process.env.DB_NAME || 'crm_bank',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};

// Dev log to verify .env is loaded (does not print password)
const passStatus = config.password ? 'set' : 'empty';
console.log(`[DB] host=${config.host} port=${config.port} user=${config.user} db=${config.database} pass=${passStatus}`);

export const pool = mysql.createPool(config);


