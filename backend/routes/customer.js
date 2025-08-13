import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { pool } from '../pool.js';

const router = Router();

router.get('/accounts', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query(
      'SELECT id, account_number, type, balance, status, created_at FROM accounts WHERE user_id=? ORDER BY created_at DESC',
      [userId]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ACCOUNTS_FAILED' });
  } finally {
    if (conn) conn.release();
  }
});

router.get('/transactions', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { accountId, limit = 100, offset = 0, type, from, to } = req.query;
  if (!accountId) return res.status(400).json({ error: 'MISSING_ACCOUNT_ID' });
  let conn;
  try {
    conn = await pool.getConnection();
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
    if (conn) conn.release();
  }
});

router.post('/transactions/deposit', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { accountId, amount, description } = req.body;
  const amt = Number(amount);
  if (!accountId || !amt || amt <= 0) return res.status(400).json({ error: 'INVALID_AMOUNT_OR_ACCOUNT' });
  let conn;
  try {
    conn = await pool.getConnection();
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
  } finally { if (conn) conn.release(); }
});

router.post('/transactions/withdraw', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { accountId, amount, description } = req.body;
  const amt = Number(amount);
  if (!accountId || !amt || amt <= 0) return res.status(400).json({ error: 'INVALID_AMOUNT_OR_ACCOUNT' });
  let conn;
  try {
    conn = await pool.getConnection();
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
  } finally { if (conn) conn.release(); }
});

router.post('/transactions/transfer', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { fromAccountId, toAccountNumber, amount, description } = req.body;
  const amt = Number(amount);
  if (!fromAccountId || !toAccountNumber || !amt || amt <= 0) return res.status(400).json({ error: 'INVALID_FIELDS' });
  let conn;
  try {
    conn = await pool.getConnection();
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
  } finally { if (conn) conn.release(); }
});

router.get('/tickets', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query('SELECT id,subject,priority,status,created_at FROM tickets WHERE user_id=? ORDER BY created_at DESC LIMIT 100', [userId]);
    res.json(rows);
  } catch (e) {
    console.error(e); res.status(500).json({ error: 'TICKETS_FAILED' });
  } finally { if (conn) conn.release(); }
});

router.post('/tickets', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { subject, priority = 'MEDIUM', description } = req.body;
  if (!subject || !description) return res.status(400).json({ error: 'MISSING_FIELDS' });
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const [result] = await conn.query('INSERT INTO tickets(user_id,subject,description,priority,status) VALUES(?,?,?,?,"OPEN")', [userId, subject.trim(), description.trim(), priority]);
    const ticketId = result.insertId;
    const [mgrs] = await conn.query("SELECT id FROM users WHERE role='MANAGER'");
    if (mgrs.length) {
      const values = mgrs.map(m => [m.id, `New Ticket #${ticketId}: ${subject.trim()}`.slice(0, 500)]);
      await conn.query('INSERT INTO notifications(user_id,message) VALUES ?',[values]);
    }
    await conn.commit();
    res.json({ id: ticketId });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e); res.status(500).json({ error: 'CREATE_TICKET_FAILED' });
  } finally { if (conn) conn.release(); }
});

router.get('/notifications', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query('SELECT id, message, is_read, created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100', [userId]);
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'NOTIFICATIONS_FAILED' }); }
  finally { if (conn) conn.release(); }
});

router.patch('/notifications/:id/read', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();
    const [r] = await conn.query('UPDATE notifications SET is_read=TRUE WHERE id=? AND user_id=?', [id, userId]);
    if (r.affectedRows === 0) return res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'MARK_READ_FAILED' }); }
  finally { if (conn) conn.release(); }
});

router.get('/reports/customer/credit-debit', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  let conn;
  try {
    conn = await pool.getConnection();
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
  finally { if (conn) conn.release(); }
});

export default router;


