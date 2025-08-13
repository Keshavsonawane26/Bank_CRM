import { Router } from 'express';
import auth from './auth.js';
import customer from './customer.js';
import staff from './staff.js';
import admin from './admin.js';

const router = Router();

router.get('/health', (_req, res) => res.json({ ok: true }));
router.use(auth);
router.use(customer);
router.use(staff);
router.use(admin);

export default router;


