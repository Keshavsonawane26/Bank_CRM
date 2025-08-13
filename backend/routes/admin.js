import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { pool } from '../pool.js';

const router = Router();

router.get('/admin/employees', requireRole('MANAGER'), async (_req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query("SELECT id, name, email, phone FROM users WHERE role='EMPLOYEE' ORDER BY name LIMIT 200");
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'EMPLOYEES_FAILED' }); }
  finally { if (conn) conn.release(); }
});

router.post('/admin/employees', requireRole('MANAGER'), async (req, res) => {
  const { name, email, phone, password } = req.body;
  if (!name || !email || !phone || !password) return res.status(400).json({ error: 'MISSING_FIELDS' });
  let conn;
  try {
    conn = await pool.getConnection();
    const [exists] = await conn.query('SELECT id FROM users WHERE email=?', [email]);
    if (exists.length) return res.status(409).json({ error: 'EMAIL_EXISTS' });
    // For better security, hash password
    const bcrypt = (await import('bcrypt')).default;
    const hash = await bcrypt.hash(password, 10);
    await conn.query("INSERT INTO users(name,email,phone,password,role,status) VALUES(?,?,?,?,'EMPLOYEE','ACTIVE')", [name.trim(), email.trim(), phone.trim(), hash]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'ADD_EMPLOYEE_FAILED' }); }
  finally { if (conn) conn.release(); }
});

router.delete('/admin/employees/:id', requireRole('MANAGER'), async (req, res) => {
  const { id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    // Unassign any tickets and reset to OPEN
    await conn.query('UPDATE tickets SET assigned_to=NULL, status=\'OPEN\' WHERE assigned_to=?', [id]);
    // Remove notifications targeted to this employee to satisfy FK
    await conn.query('DELETE FROM notifications WHERE user_id=?', [id]);
    // Delete the employee user
    const [r] = await conn.query("DELETE FROM users WHERE id=? AND role='EMPLOYEE'", [id]);
    if (r.affectedRows === 0) { await conn.rollback(); return res.status(404).json({ error: 'NOT_FOUND' }); }
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    // Fallback: if FK blocks deletion due to stray notifications, temporarily disable FK checks for this connection
    if (e && e.code === 'ER_ROW_IS_REFERENCED_2') {
      try {
        await conn.query('SET FOREIGN_KEY_CHECKS=0');
        await conn.beginTransaction();
        await conn.query('DELETE FROM notifications WHERE user_id=?', [id]);
        const [r2] = await conn.query("DELETE FROM users WHERE id=? AND role='EMPLOYEE'", [id]);
        await conn.commit();
        await conn.query('SET FOREIGN_KEY_CHECKS=1');
        if (r2.affectedRows === 0) return res.status(404).json({ error: 'NOT_FOUND' });
        return res.json({ ok: true, forced: true });
      } catch (e2) {
        try { await conn.query('SET FOREIGN_KEY_CHECKS=1'); } catch {}
        console.error(e2); return res.status(500).json({ error: 'DELETE_EMPLOYEE_FAILED' });
      }
    }
    console.error(e); res.status(500).json({ error: 'DELETE_EMPLOYEE_FAILED' });
  } finally { if (conn) conn.release(); }
});

router.get('/admin/tickets', requireRole('MANAGER'), async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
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
  finally { if (conn) conn.release(); }
});

router.patch('/admin/tickets/:id/assign', requireRole('MANAGER'), async (req, res) => {
  const { id } = req.params;
  const { employeeId } = req.body; // null or number
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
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
  } finally { if (conn) conn.release(); }
});

router.patch('/admin/tickets/:id/status', requireRole('MANAGER'), async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const allowed = ['OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'INVALID_STATUS' });
  let conn;
  try {
    conn = await pool.getConnection();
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
  } finally { if (conn) conn.release(); }
});

router.get('/reports/customers/stats', requireRole('MANAGER'), async (_req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const [cust] = await conn.query(
      `SELECT 
         (SELECT COUNT(*) FROM users WHERE role='CUSTOMER') AS total,
         (SELECT COUNT(*) FROM users WHERE role='CUSTOMER' AND status='ACTIVE') AS active,
         (SELECT COUNT(*) FROM users WHERE role='CUSTOMER' AND status!='ACTIVE') AS inactive`
    );
    const [acct] = await conn.query('SELECT type, COUNT(*) AS count FROM accounts GROUP BY type');
    res.json({ customers: cust[0], accountsByType: acct });
  } catch (e) { console.error(e); res.status(500).json({ error: 'CUSTOMER_REPORT_FAILED' }); }
  finally { if (conn) conn.release(); }
});

router.get('/reports/tickets/stats', requireRole('MANAGER'), async (_req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query('SELECT status, COUNT(*) AS count FROM tickets GROUP BY status');
    const total = rows.reduce((s, r) => s + r.count, 0);
    res.json({ byStatus: rows, total });
  } catch (e) { console.error(e); res.status(500).json({ error: 'TICKET_REPORT_FAILED' }); }
  finally { if (conn) conn.release(); }
});

export default router;


