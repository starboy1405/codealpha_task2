const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { isNonEmptyString, validateRegisterInput } = require('../utils/validators');

const router = express.Router();

let emailIndexReadyPromise = null;

/**
 * Ensures the `email` column is NOT uniquely indexed so multiple accounts
 * can share the same email address while `username` stays unique.
 */
function ensureNonUniqueEmailIndex() {
  if (!emailIndexReadyPromise) {
    emailIndexReadyPromise = (async () => {
      const [indexes] = await pool.execute(
        `SELECT INDEX_NAME, NON_UNIQUE
         FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND COLUMN_NAME = 'email'
           AND NON_UNIQUE = 0
           AND INDEX_NAME != 'PRIMARY'`
      );

      for (const idx of indexes) {
        const indexName = String(idx.INDEX_NAME).replace(/[^a-zA-Z0-9_]/g, '');
        if (indexName) {
          await pool.execute(`ALTER TABLE users DROP INDEX \`${indexName}\``);
        }
      }

      const [anyEmailIdx] = await pool.execute(
        `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND COLUMN_NAME = 'email'
         LIMIT 1`
      );
      if (anyEmailIdx.length === 0) {
        await pool.execute('ALTER TABLE users ADD INDEX idx_users_email (email)');
      }
    })().catch((err) => {
      emailIndexReadyPromise = null;
      throw err;
    });
  }
  return emailIndexReadyPromise;
}

function signToken(user) {
  return jwt.sign(
    { user_id: user.user_id, username: user.username },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// POST /api/auth/register
router.post('/register', optionalAuth, async (req, res, next) => {
  try {
    await ensureNonUniqueEmailIndex();
    await ensurePrivacyColumn();

    const { data, error } = validateRegisterInput(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const { full_name, username, email, password } = data;
    const isSubAccount =
      req.body &&
      (req.body.is_sub_account === true || req.body.is_sub_account === 'true' || req.body.is_sub_account === 1);
    const createdByUserId = isSubAccount && req.user ? req.user.user_id : null;

    const [existing] = await pool.execute(
      'SELECT user_id FROM users WHERE username = ? LIMIT 1',
      [username]
    );

    if (existing.length > 0) {
      return res.status(409).json({ error: 'Username is already taken.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await pool.execute(
      'INSERT INTO users (full_name, username, email, password, created_by_user_id) VALUES (?, ?, ?, ?, ?)',
      [full_name, username, email, hashedPassword, createdByUserId]
    );

    const [users] = await pool.execute(
      'SELECT user_id, full_name, username, email, profile_picture, bio, is_private, created_by_user_id, created_at FROM users WHERE user_id = ?',
      [result.insertId]
    );

    const user = { ...users[0], is_private: Boolean(users[0].is_private) };
    const token = signToken(user);

    return res.status(201).json({ token, user });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const rawIdentifier = req.body.identifier ?? req.body.username ?? req.body.email;
    const password = req.body.password;

    if (!isNonEmptyString(rawIdentifier) || typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ error: 'Username/email and password are required.' });
    }

    const identifier = rawIdentifier.trim();

    await ensurePrivacyColumn();
    const [users] = await pool.execute(
      'SELECT user_id, full_name, username, email, password, profile_picture, bio, is_private, created_by_user_id, created_at FROM users WHERE username = ? OR email = ? ORDER BY created_at DESC',
      [identifier, identifier.toLowerCase()]
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Invalid username/email or password.' });
    }

    const matchedUsers = [];
    for (const userRow of users) {
      const isMatch = await bcrypt.compare(password, userRow.password);
      if (isMatch) {
        matchedUsers.push(userRow);
      }
    }

    if (matchedUsers.length === 0) {
      return res.status(401).json({ error: 'Invalid username/email or password.' });
    }

    if (matchedUsers.length > 1) {
      return res.status(409).json({
        error: 'Multiple accounts use this email and password. Please sign in using your username.',
        accounts: matchedUsers.map((u) => ({
          user_id: u.user_id,
          username: u.username,
          full_name: u.full_name,
        })),
      });
    }

    const { password: _, ...userRow } = matchedUsers[0];
    const user = { ...userRow, is_private: Boolean(userRow.is_private) };
    const token = signToken(user);

    return res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

let privacyColumnPromise = null;

function ensurePrivacyColumn() {
  if (!privacyColumnPromise) {
    privacyColumnPromise = (async () => {
      try {
        await pool.execute('ALTER TABLE users ADD COLUMN is_private TINYINT(1) NOT NULL DEFAULT 0');
      } catch (err) {
        if (err && err.code !== 'ER_DUP_FIELDNAME') throw err;
      }
      try {
        await pool.execute('ALTER TABLE users ADD COLUMN created_by_user_id INT NULL DEFAULT NULL');
      } catch (err) {
        if (err && err.code !== 'ER_DUP_FIELDNAME') throw err;
      }
    })().catch((err) => {
      privacyColumnPromise = null;
      throw err;
    });
  }
  return privacyColumnPromise;
}

// GET /api/auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    await ensurePrivacyColumn();
    const [rows] = await pool.execute(
      `SELECT u.user_id, u.full_name, u.username, u.email, u.profile_picture, u.bio, u.is_private, u.created_by_user_id, u.created_at,
        (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.user_id) AS posts_count,
        (SELECT COUNT(*) FROM followers f WHERE f.following_id = u.user_id) AS followers_count,
        (SELECT COUNT(*) FROM followers f WHERE f.follower_id = u.user_id) AS following_count
       FROM users u
       WHERE u.user_id = ?`,
      [req.user.user_id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({ user: { ...rows[0], is_private: Boolean(rows[0].is_private) } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
