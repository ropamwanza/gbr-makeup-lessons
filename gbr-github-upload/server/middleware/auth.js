const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');

const loginAttempts = new Map();
const MAX_ATTEMPTS = 12;
const WINDOW_MS = 15 * 60 * 1000;

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    return { allowed: true };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((WINDOW_MS - (now - entry.windowStart)) / 1000) };
  }
  return { allowed: true };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

function signAdminToken(admin) {
  return jwt.sign(
    { sub: admin.id, email: admin.email, role: 'admin' },
    config.JWT_SECRET,
    { expiresIn: '12h' }
  );
}

async function requireAdmin(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : req.query.token;
    if (!token) {
      return res.status(401).json({ error: 'Administrator authentication required.' });
    }

    const decoded = jwt.verify(token, config.JWT_SECRET);
    if (!decoded || decoded.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Administrator access only.' });
    }

    const admin = await db.queryOne('SELECT id, email, must_change_password FROM admin_users WHERE id = ?', [
      decoded.sub,
    ]);
    if (!admin || admin.email.toLowerCase() !== config.ADMIN_EMAIL) {
      return res.status(403).json({ error: 'Forbidden: Invalid administrator account.' });
    }

    req.admin = admin;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired administrator session.' });
  }
}

module.exports = {
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginAttempts,
  signAdminToken,
  requireAdmin,
};
