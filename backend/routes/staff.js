import { Router } from 'express';
import { requireRole, requireRoleIn } from '../middleware/auth.js';
import { pool } from '../pool.js';

const router = Router();

router.get('/staff/customers', requireRoleIn(['EMPLOYEE', 'MANAGER']), async (_req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query(
      "SELECT id, name, email, phone, status FROM users WHERE role='CUSTOMER' ORDER BY name LIMIT 200"
    );
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'CUSTOMERS_FAILED' }); }
  finally { if (conn) conn.release(); }
});

router.get('/staff/tickets', requireRole('EMPLOYEE'), async (req, res) => {
  const userId = req.session.user.id;
  const { status, limit = 100, offset = 0 } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();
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
  finally { if (conn) conn.release(); }
});

router.patch('/staff/tickets/:id/status', requireRole('EMPLOYEE'), async (req, res) => {
  const employeeId = req.session.user.id;
  const { id } = req.params;
  const { status } = req.body;
  const allowed = ['ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'INVALID_STATUS' });
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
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
  } finally { if (conn) conn.release(); }
});

export default router;


