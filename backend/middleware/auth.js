import express from 'express';

export function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: 'UNAUTHENTICATED' });
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
    if (req.session.user.role !== role) return res.status(403).json({ error: 'FORBIDDEN' });
    next();
  };
}

export function requireRoleIn(roles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
    if (!roles.includes(req.session.user.role)) return res.status(403).json({ error: 'FORBIDDEN' });
    next();
  };
}

export const router = express.Router();


