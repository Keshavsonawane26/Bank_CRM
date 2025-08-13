import express from 'express';
import session from 'express-session';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import apiRoutes from './routes/index.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// CORS for separate frontend (set FRONTEND_ORIGIN env as comma-separated list)
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map(s => s.trim());
function isDevLan5173(origin) {
  try {
    const u = new URL(origin);
    if (u.protocol !== 'http:' || u.port !== '5173') return false;
    const h = u.hostname;
    return (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      /^192\.168\./.test(h) ||
      /^10\./.test(h) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(h)
    );
  } catch { return false; }
}
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin) || isDevLan5173(origin)) return cb(null, true);
      return cb(new Error('Not allowed by CORS'));
    },
    credentials: true
  })
);
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'dev_secret_change_me',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax' }
  })
);

// Static frontend (served from public)
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api', apiRoutes);

// Helper middleware
function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: 'UNAUTHENTICATED' });
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
    if (req.session.user.role !== role) return res.status(403).json({ error: 'FORBIDDEN' });
    next();
  };
}

function requireRoleIn(roles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
    if (!roles.includes(req.session.user.role)) return res.status(403).json({ error: 'FORBIDDEN' });
    next();
  };
}

// Routes
app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Auth routes (minimal)
app.post('/api/auth/signup', async (req, res) => {
  const { name, email, phone, password, accountType = 'SAVINGS', initialDeposit = 0 } = req.body;
  if (!name || !email || !phone || !password) return res.status(400).json({ error: 'MISSING_FIELDS' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existsRows] = await conn.query('SELECT id FROM users WHERE email=?', [email]);
    if (existsRows.length > 0) {
      await conn.rollback();
      return res.status(409).json({ error: 'EMAIL_EXISTS' });
    }
    const bcrypt = (await import('bcrypt')).default;
    const passwordHash = await bcrypt.hash(password, 10);
    const [userResult] = await conn.query(
      "INSERT INTO users(name,email,phone,password,role,status) VALUES(?,?,?,?,'CUSTOMER','ACTIVE')",
      [name, email, phone, passwordHash]
    );
    const userId = userResult.insertId;
    // Generate unique 8-digit account number
    let accountNumber;
    while (true) {
      accountNumber = String(Math.floor(10000000 + Math.random() * 90000000));
      const [countRows] = await conn.query('SELECT COUNT(*) as c FROM accounts WHERE account_number=?', [accountNumber]);
      if (countRows[0].c === 0) break;
    }
    await conn.query(
      'INSERT INTO accounts(user_id,account_number,type,balance,status) VALUES(?,?,?,?,\'ACTIVE\')',
      [userId, accountNumber, accountType, Number(initialDeposit) || 0]
    );
    if (Number(initialDeposit) > 0) {
      await conn.query(
        "INSERT INTO transactions(account_id,type,amount,description,status) VALUES((SELECT id FROM accounts WHERE account_number=?),'CREDIT',?,'Initial deposit','COMPLETED')",
        [accountNumber, Number(initialDeposit)]
      );
    }
    await conn.commit();
    req.session.user = { id: userId, name, email, role: 'CUSTOMER' };
    res.json({ id: userId, name, email, role: 'CUSTOMER', accountNumber });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e);
    res.status(500).json({ error: 'SIGNUP_FAILED' });
  } finally {
    conn.release();
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'MISSING_FIELDS' });
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query('SELECT id,name,email,password,role FROM users WHERE email=?', [email]);
    if (rows.length === 0) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    const user = rows[0];
    const bcrypt = (await import('bcrypt')).default;
    const stored = user.password || '';
    const isBcrypt = /^\$2[aby]\$/.test(stored);
    const ok = isBcrypt ? await bcrypt.compare(password, stored) : password === stored;
    if (!ok) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    // unread notifications count + latest
    const [cntRows] = await conn.query(
      'SELECT COUNT(*) as c FROM notifications WHERE user_id=? AND is_read=FALSE',
      [user.id]
    );
    let latest = null;
    if (cntRows[0].c > 0) {
      const [lRows] = await conn.query(
        'SELECT message FROM notifications WHERE user_id=? AND is_read=FALSE ORDER BY created_at DESC LIMIT 1',
        [user.id]
      );
      latest = lRows.length ? lRows[0].message : null;
    }
    req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    res.json({ id: user.id, name: user.name, email: user.email, role: user.role, unreadCount: cntRows[0].c, latest });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'LOGIN_FAILED' });
  } finally {
    conn.release();
  }
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const user = req.session.user;
  const conn = await pool.getConnection();
  try {
    const [cntRows] = await conn.query(
      'SELECT COUNT(*) as c FROM notifications WHERE user_id=? AND is_read=FALSE',
      [user.id]
    );
    res.json({ ...user, unreadCount: cntRows[0].c });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ME_FAILED' });
  } finally {
    conn.release();
  }
});

// Customer: Accounts
app.get('/api/accounts', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query(
      'SELECT id, account_number, type, balance, status, created_at FROM accounts WHERE user_id=? ORDER BY created_at DESC',
      [userId]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ACCOUNTS_FAILED' });
  } finally {
    conn.release();
  }
});

// Customer: Transactions history (by own account)
app.get('/api/transactions', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { accountId, limit = 100, offset = 0, type, from, to } = req.query;
  if (!accountId) return res.status(400).json({ error: 'MISSING_ACCOUNT_ID' });
  const conn = await pool.getConnection();
  try {
    const [own] = await conn.query('SELECT id FROM accounts WHERE id=? AND user_id=?', [accountId, userId]);
    if (own.length === 0) return res.status(403).json({ error: 'FORBIDDEN' });
    const filters = ['account_id=?'];
    const params = [accountId];
    if (type) { filters.push('type=?'); params.push(type); }
    if (from) { filters.push('created_at >= ?'); params.push(new Date(from)); }
    if (to) { filters.push('created_at <= ?'); params.push(new Date(to)); }
    params.push(Number(limit) || 100, Number(offset) || 0);
    const sql = `SELECT type, amount, description, status, created_at
                 FROM transactions
                 WHERE ${filters.join(' AND ')}
                 ORDER BY created_at DESC
                 LIMIT ? OFFSET ?`;
    const [rows] = await conn.query(sql, params);
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'TXN_HISTORY_FAILED' });
  } finally {
    conn.release();
  }
});

// Customer: Deposit
app.post('/api/transactions/deposit', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { accountId, amount, description } = req.body;
  const amt = Number(amount);
  if (!accountId || !amt || amt <= 0) return res.status(400).json({ error: 'INVALID_AMOUNT_OR_ACCOUNT' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [own] = await conn.query('SELECT id FROM accounts WHERE id=? AND user_id=?', [accountId, userId]);
    if (own.length === 0) { await conn.rollback(); return res.status(403).json({ error: 'FORBIDDEN' }); }
    await conn.query('UPDATE accounts SET balance=balance+? WHERE id=?', [amt, accountId]);
    await conn.query(
      'INSERT INTO transactions(account_id,type,amount,description,status) VALUES(?,"CREDIT",?, ?,"COMPLETED")',
      [accountId, amt, description && description.trim() ? description.trim() : 'Deposit']
    );
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e);
    res.status(500).json({ error: 'DEPOSIT_FAILED' });
  } finally { conn.release(); }
});

// Customer: Withdraw
app.post('/api/transactions/withdraw', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { accountId, amount, description } = req.body;
  const amt = Number(amount);
  if (!accountId || !amt || amt <= 0) return res.status(400).json({ error: 'INVALID_AMOUNT_OR_ACCOUNT' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT id, balance FROM accounts WHERE id=? AND user_id=? FOR UPDATE', [accountId, userId]);
    if (rows.length === 0) { await conn.rollback(); return res.status(403).json({ error: 'FORBIDDEN' }); }
    const bal = Number(rows[0].balance);
    if (amt > bal) { await conn.rollback(); return res.status(400).json({ error: 'INSUFFICIENT_FUNDS' }); }
    await conn.query('UPDATE accounts SET balance=balance-? WHERE id=?', [amt, accountId]);
    await conn.query(
      'INSERT INTO transactions(account_id,type,amount,description,status) VALUES(?,"DEBIT",?, ?,"COMPLETED")',
      [accountId, amt, description && description.trim() ? description.trim() : 'Withdrawal']
    );
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e);
    res.status(500).json({ error: 'WITHDRAW_FAILED' });
  } finally { conn.release(); }
});

// Customer: Transfer to another account number
app.post('/api/transactions/transfer', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { fromAccountId, toAccountNumber, amount, description } = req.body;
  const amt = Number(amount);
  if (!fromAccountId || !toAccountNumber || !amt || amt <= 0) return res.status(400).json({ error: 'INVALID_FIELDS' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [sRows] = await conn.query('SELECT id, balance, account_number FROM accounts WHERE id=? AND user_id=? FOR UPDATE', [fromAccountId, userId]);
    if (sRows.length === 0) { await conn.rollback(); return res.status(403).json({ error: 'FORBIDDEN' }); }
    const sender = sRows[0];
    if (sender.account_number === String(toAccountNumber)) { await conn.rollback(); return res.status(400).json({ error: 'SELF_TRANSFER' }); }
    const [rRows] = await conn.query('SELECT id, account_number FROM accounts WHERE account_number=? FOR UPDATE', [toAccountNumber]);
    if (rRows.length === 0) { await conn.rollback(); return res.status(404).json({ error: 'RECIPIENT_NOT_FOUND' }); }
    const recipient = rRows[0];
    if (amt > Number(sender.balance)) { await conn.rollback(); return res.status(400).json({ error: 'INSUFFICIENT_FUNDS' }); }
    await conn.query('UPDATE accounts SET balance=balance-? WHERE id=?', [amt, sender.id]);
    await conn.query('UPDATE accounts SET balance=balance+? WHERE id=?', [amt, recipient.id]);
    await conn.query(
      'INSERT INTO transactions(account_id,type,amount,description,status) VALUES(?,"TRANSFER_OUT",?, ?,"COMPLETED")',
      [sender.id, amt, `To ${recipient.account_number}: ${description && description.trim() ? description.trim() : 'Funds Transfer'}`]
    );
    await conn.query(
      'INSERT INTO transactions(account_id,type,amount,description,status) VALUES(?,"TRANSFER_IN",?, ?,"COMPLETED")',
      [recipient.id, amt, `From ${sender.account_number}: ${description && description.trim() ? description.trim() : 'Funds Transfer'}`]
    );
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e);
    res.status(500).json({ error: 'TRANSFER_FAILED' });
  } finally { conn.release(); }
});

// Customer: Tickets (own)
app.get('/api/tickets', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query('SELECT id,subject,priority,status,created_at FROM tickets WHERE user_id=? ORDER BY created_at DESC LIMIT 100', [userId]);
    res.json(rows);
  } catch (e) {
    console.error(e); res.status(500).json({ error: 'TICKETS_FAILED' });
  } finally { conn.release(); }
});

app.post('/api/tickets', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { subject, priority = 'MEDIUM', description } = req.body;
  if (!subject || !description) return res.status(400).json({ error: 'MISSING_FIELDS' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query('INSERT INTO tickets(user_id,subject,description,priority,status) VALUES(?,?,?,?,"OPEN")', [userId, subject.trim(), description.trim(), priority]);
    const ticketId = result.insertId;
    // notify managers
    const [mgrs] = await conn.query("SELECT id FROM users WHERE role='MANAGER'");
    if (mgrs.length) {
      const values = mgrs.map(m => [m.id, `New Ticket #${ticketId}: ${subject.trim()}`.slice(0, 500)]);
      // Use default is_read = FALSE by omitting the column here
      await conn.query('INSERT INTO notifications(user_id,message) VALUES ?',[values]);
    }
    await conn.commit();
    res.json({ id: ticketId });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e); res.status(500).json({ error: 'CREATE_TICKET_FAILED' });
  } finally { conn.release(); }
});

// Notifications for current user
app.get('/api/notifications', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query('SELECT id, message, is_read, created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100', [userId]);
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'NOTIFICATIONS_FAILED' }); }
  finally { conn.release(); }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { id } = req.params;
  const conn = await pool.getConnection();
  try {
    const [r] = await conn.query('UPDATE notifications SET is_read=TRUE WHERE id=? AND user_id=?', [id, userId]);
    if (r.affectedRows === 0) return res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'MARK_READ_FAILED' }); }
  finally { conn.release(); }
});

// ========== Employee endpoints ==========
// List customers (employee and manager)
app.get('/api/staff/customers', requireRoleIn(['EMPLOYEE', 'MANAGER']), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query(
      "SELECT id, name, email, phone, status FROM users WHERE role='CUSTOMER' ORDER BY name LIMIT 200"
    );
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'CUSTOMERS_FAILED' }); }
  finally { conn.release(); }
});

// Get tickets assigned to current employee
app.get('/api/staff/tickets', requireRole('EMPLOYEE'), async (req, res) => {
  const userId = req.session.user.id;
  const { status, limit = 100, offset = 0 } = req.query;
  const conn = await pool.getConnection();
  try {
    const filters = ['t.assigned_to = ?'];
    const params = [userId];
    if (status) { filters.push('t.status = ?'); params.push(status); }
    params.push(Number(limit) || 100, Number(offset) || 0);
    const sql = `SELECT t.id, u.name AS customer_name, t.subject, t.priority, t.status, t.created_at
                 FROM tickets t JOIN users u ON t.user_id = u.id
                 WHERE ${filters.join(' AND ')}
                 ORDER BY t.created_at DESC LIMIT ? OFFSET ?`;
    const [rows] = await conn.query(sql, params);
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'STAFF_TICKETS_FAILED' }); }
  finally { conn.release(); }
});

// Update status for assigned ticket
app.patch('/api/staff/tickets/:id/status', requireRole('EMPLOYEE'), async (req, res) => {
  const employeeId = req.session.user.id;
  const { id } = req.params;
  const { status } = req.body;
  const allowed = ['ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'INVALID_STATUS' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Ensure ticket is assigned to this employee and get customer id
    const [rows] = await conn.query('SELECT user_id FROM tickets WHERE id=? AND assigned_to=?', [id, employeeId]);
    if (!rows.length) { await conn.rollback(); return res.status(403).json({ error: 'FORBIDDEN' }); }
    const customerUserId = rows[0].user_id;
    const [r] = await conn.query('UPDATE tickets SET status=? WHERE id=? AND assigned_to=?', [status, id, employeeId]);
    if (r.affectedRows === 0) { await conn.rollback(); return res.status(404).json({ error: 'NOT_FOUND' }); }
    await conn.query('INSERT INTO notifications(user_id,message) VALUES(?,?)', [customerUserId, `Status for your Ticket #${id} updated to: ${status}`]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e); res.status(500).json({ error: 'UPDATE_STATUS_FAILED' });
  } finally { conn.release(); }
});

// ========== Manager endpoints ==========
// Employees list
app.get('/api/admin/employees', requireRole('MANAGER'), async (_req, res) => {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query("SELECT id, name, email, phone FROM users WHERE role='EMPLOYEE' ORDER BY name LIMIT 200");
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'EMPLOYEES_FAILED' }); }
  finally { conn.release(); }
});

// Add employee
app.post('/api/admin/employees', requireRole('MANAGER'), async (req, res) => {
  const { name, email, phone, password } = req.body;
  if (!name || !email || !phone || !password) return res.status(400).json({ error: 'MISSING_FIELDS' });
  const conn = await pool.getConnection();
  try {
    const [exists] = await conn.query('SELECT id FROM users WHERE email=?', [email]);
    if (exists.length) return res.status(409).json({ error: 'EMAIL_EXISTS' });
    await conn.query("INSERT INTO users(name,email,phone,password,role,status) VALUES(?,?,?,?,'EMPLOYEE','ACTIVE')", [name.trim(), email.trim(), phone.trim(), password]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'ADD_EMPLOYEE_FAILED' }); }
  finally { conn.release(); }
});

// Delete employee
app.delete('/api/admin/employees/:id', requireRole('MANAGER'), async (req, res) => {
  const { id } = req.params;
  const conn = await pool.getConnection();
  try {
    const [r] = await conn.query("DELETE FROM users WHERE id=? AND role='EMPLOYEE'", [id]);
    if (r.affectedRows === 0) return res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'DELETE_EMPLOYEE_FAILED' }); }
  finally { conn.release(); }
});

// All tickets (manager)
app.get('/api/admin/tickets', requireRole('MANAGER'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { status, limit = 200, offset = 0 } = req.query;
    const filters = ['1=1'];
    const params = [];
    if (status) { filters.push('t.status = ?'); params.push(status); }
    params.push(Number(limit) || 200, Number(offset) || 0);
    const sql = `SELECT t.id, u.name AS customer_name, t.subject, t.priority, t.status, t.assigned_to AS assigned_id, e.name AS assigned_name, t.created_at
                 FROM tickets t JOIN users u ON t.user_id = u.id
                 LEFT JOIN users e ON t.assigned_to = e.id
                 WHERE ${filters.join(' AND ')}
                 ORDER BY t.created_at DESC LIMIT ? OFFSET ?`;
    const [rows] = await conn.query(sql, params);
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'ADMIN_TICKETS_FAILED' }); }
  finally { conn.release(); }
});

// Assign/unassign ticket
app.patch('/api/admin/tickets/:id/assign', requireRole('MANAGER'), async (req, res) => {
  const { id } = req.params;
  const { employeeId } = req.body; // null or number
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Get subject for notification
    let subject = '';
    const [sub] = await conn.query('SELECT subject FROM tickets WHERE id=?', [id]);
    if (sub.length) subject = sub[0].subject;
    let q, params;
    if (employeeId && Number(employeeId) > 0) {
      q = "UPDATE tickets SET assigned_to=?, status='ASSIGNED' WHERE id=?";
      params = [employeeId, id];
    } else {
      q = "UPDATE tickets SET assigned_to=NULL, status='OPEN' WHERE id=?";
      params = [id];
    }
    const [r] = await conn.query(q, params);
    if (r.affectedRows === 0) { await conn.rollback(); return res.status(404).json({ error: 'NOT_FOUND' }); }
    if (employeeId && Number(employeeId) > 0) {
      await conn.query('INSERT INTO notifications(user_id,message) VALUES(?, ?)', [employeeId, `Ticket #${id} assigned to you${subject ? ': ' + subject : ''}`]);
    }
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e); res.status(500).json({ error: 'ASSIGN_FAILED' });
  } finally { conn.release(); }
});

// Update any ticket status
app.patch('/api/admin/tickets/:id/status', requireRole('MANAGER'), async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const allowed = ['OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'INVALID_STATUS' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT user_id FROM tickets WHERE id=?', [id]);
    if (!rows.length) { await conn.rollback(); return res.status(404).json({ error: 'NOT_FOUND' }); }
    const customerUserId = rows[0].user_id;
    const [r] = await conn.query('UPDATE tickets SET status=? WHERE id=?', [status, id]);
    if (r.affectedRows === 0) { await conn.rollback(); return res.status(404).json({ error: 'NOT_FOUND' }); }
    await conn.query('INSERT INTO notifications(user_id,message) VALUES(?,?)', [customerUserId, `Status for Ticket #${id} updated to: ${status}`]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e); res.status(500).json({ error: 'ADMIN_UPDATE_STATUS_FAILED' });
  } finally { conn.release(); }
});

// Reports
app.get('/api/reports/customers/stats', requireRole('MANAGER'), async (_req, res) => {
  const conn = await pool.getConnection();
  try {
    const [cust] = await conn.query(
      `SELECT 
         (SELECT COUNT(*) FROM users WHERE role='CUSTOMER') AS total,
         (SELECT COUNT(*) FROM users WHERE role='CUSTOMER' AND status='ACTIVE') AS active,
         (SELECT COUNT(*) FROM users WHERE role='CUSTOMER' AND status!='ACTIVE') AS inactive`
    );
    const [acct] = await conn.query('SELECT type, COUNT(*) AS count FROM accounts GROUP BY type');
    res.json({ customers: cust[0], accountsByType: acct });
  } catch (e) { console.error(e); res.status(500).json({ error: 'CUSTOMER_REPORT_FAILED' }); }
  finally { conn.release(); }
});

app.get('/api/reports/tickets/stats', requireRole('MANAGER'), async (_req, res) => {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query('SELECT status, COUNT(*) AS count FROM tickets GROUP BY status');
    const total = rows.reduce((s, r) => s + r.count, 0);
    res.json({ byStatus: rows, total });
  } catch (e) { console.error(e); res.status(500).json({ error: 'TICKET_REPORT_FAILED' }); }
  finally { conn.release(); }
});

// Customer credit vs debit totals (all time)
app.get('/api/reports/customer/credit-debit', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const conn = await pool.getConnection();
  try {
    const sql = `SELECT 
                  SUM(CASE WHEN t.type IN ('CREDIT','TRANSFER_IN') THEN t.amount ELSE 0 END) AS income,
                  SUM(CASE WHEN t.type IN ('DEBIT','TRANSFER_OUT') THEN t.amount ELSE 0 END) AS expense
                FROM transactions t
                JOIN accounts a ON t.account_id = a.id
                WHERE a.user_id = ?`;
    const [rows] = await conn.query(sql, [userId]);
    const income = Number(rows[0]?.income || 0);
    const expense = Number(rows[0]?.expense || 0);
    res.json({ income, expense });
  } catch (e) { console.error(e); res.status(500).json({ error: 'CUST_CREDIT_DEBIT_FAILED' }); }
  finally { conn.release(); }
});

// Fallback to index.html for simple SPA
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});


