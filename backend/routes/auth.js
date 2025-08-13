import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { pool } from '../pool.js';

const router = Router();

router.get('/health', (_req, res) => res.json({ ok: true }));

router.post('/auth/signup', async (req, res) => {
  const { name, email, phone, password, accountType = 'SAVINGS', initialDeposit = 0 } = req.body;
  if (!name || !email || !phone || !password) return res.status(400).json({ error: 'MISSING_FIELDS' });
  let conn;
  try {
    conn = await pool.getConnection();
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
    let accountNumber;
    while (true) {
      accountNumber = String(Math.floor(10000000 + Math.random() * 90000000));
      const [countRows] = await conn.query('SELECT COUNT(*) as c FROM accounts WHERE account_number=?', [accountNumber]);
      if (countRows[0].c === 0) break;
    }
    await conn.query(
      "INSERT INTO accounts(user_id,account_number,type,balance,status) VALUES(?,?,?,?,'ACTIVE')",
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
    if (conn) conn.release();
  }
});

router.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'MISSING_FIELDS' });
  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query('SELECT id,name,email,password,role FROM users WHERE email=?', [email]);
    if (rows.length === 0) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    const user = rows[0];
    const bcrypt = (await import('bcrypt')).default;
    const stored = user.password || '';
    const isBcrypt = /^\$2[aby]\$/.test(stored);
    const ok = isBcrypt ? await bcrypt.compare(password, stored) : password === stored;
    if (!ok) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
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
    if (conn) conn.release();
  }
});

router.post('/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/auth/me', requireAuth, async (req, res) => {
  const user = req.session.user;
  let conn;
  try {
    conn = await pool.getConnection();
    const [cntRows] = await conn.query(
      'SELECT COUNT(*) as c FROM notifications WHERE user_id=? AND is_read=FALSE',
      [user.id]
    );
    res.json({ ...user, unreadCount: cntRows[0].c });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ME_FAILED' });
  } finally {
    if (conn) conn.release();
  }
});

export default router;


