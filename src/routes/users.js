const express = require('express');
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { uploadAvatar } = require('../middleware/upload');
const {
  isValidFullName,
  isValidUsername,
  parsePositiveInt,
} = require('../utils/validators');

const router = express.Router();

// GET /api/users/search?q=...
router.get('/search', optionalAuth, async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      return res.json({ users: [] });
    }

    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const pattern = `%${escaped}%`;
    const currentUserId = req.user ? req.user.user_id : 0;

    const [rows] = await pool.execute(
      `SELECT u.user_id, u.username, u.full_name, u.profile_picture, u.bio,
        EXISTS(
          SELECT 1 FROM followers f
          WHERE f.follower_id = ? AND f.following_id = u.user_id
        ) AS is_following
       FROM users u
       WHERE u.username LIKE ? OR u.full_name LIKE ?
       ORDER BY u.username ASC
       LIMIT 30`,
      [currentUserId, pattern, pattern]
    );

    const users = rows.map((row) => ({
      ...row,
      is_following: Boolean(row.is_following),
    }));

    return res.json({ users });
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

// PUT /api/users/profile
router.put(
  '/profile',
  authenticate,
  uploadAvatar.single('profile_picture'),
  async (req, res, next) => {
    try {
      await ensurePrivacyColumn();
      const userId = req.user.user_id;

      const [existingRows] = await pool.execute(
        'SELECT user_id, full_name, username, bio, profile_picture, is_private FROM users WHERE user_id = ?',
        [userId]
      );

      if (existingRows.length === 0) {
        return res.status(404).json({ error: 'User not found.' });
      }

      const current = existingRows[0];
      const full_name =
        req.body.full_name !== undefined ? String(req.body.full_name).trim() : current.full_name;
      const username =
        req.body.username !== undefined ? String(req.body.username).trim() : current.username;
      const bio =
        req.body.bio !== undefined
          ? String(req.body.bio).trim() || null
          : current.bio;
      let is_private = current.is_private ? 1 : 0;
      if (req.body.is_private !== undefined) {
        is_private =
          req.body.is_private === true ||
          req.body.is_private === 1 ||
          req.body.is_private === '1' ||
          req.body.is_private === 'true'
            ? 1
            : 0;
      }

      if (!isValidFullName(full_name)) {
        return res.status(400).json({ error: 'Full name must be 1-100 characters.' });
      }
      if (!isValidUsername(username)) {
        return res
          .status(400)
          .json({ error: 'Username must be 3-50 characters (letters, numbers, underscores only).' });
      }
      if (bio && bio.length > 500) {
        return res.status(400).json({ error: 'Bio must be 500 characters or fewer.' });
      }

      if (username.toLowerCase() !== current.username.toLowerCase()) {
        const [dup] = await pool.execute(
          'SELECT user_id FROM users WHERE username = ? AND user_id != ? LIMIT 1',
          [username, userId]
        );
        if (dup.length > 0) {
          return res.status(409).json({ error: 'Username is already taken.' });
        }
      }

      let profile_picture = current.profile_picture;
      if (req.file) {
        profile_picture = `/uploads/avatars/${req.file.filename}`;
        // Remove previous avatar file if it was stored locally
        if (current.profile_picture && current.profile_picture.startsWith('/uploads/avatars/')) {
          const oldPath = path.join(process.cwd(), current.profile_picture);
          fs.unlink(oldPath, () => {});
        }
      }

      await pool.execute(
        'UPDATE users SET full_name = ?, username = ?, bio = ?, profile_picture = ?, is_private = ? WHERE user_id = ?',
        [full_name, username, bio, profile_picture, is_private, userId]
      );

      const [updatedRows] = await pool.execute(
        `SELECT u.user_id, u.full_name, u.username, u.email, u.profile_picture, u.bio, u.is_private, u.created_at,
          (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.user_id) AS posts_count,
          (SELECT COUNT(*) FROM followers f WHERE f.following_id = u.user_id) AS followers_count,
          (SELECT COUNT(*) FROM followers f WHERE f.follower_id = u.user_id) AS following_count
         FROM users u
         WHERE u.user_id = ?`,
        [userId]
      );

      return res.json({ user: { ...updatedRows[0], is_private: Boolean(updatedRows[0].is_private) } });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/users/:id - delete an account (ONLY allowed by the account that created it)
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    await ensurePrivacyColumn();
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const [rows] = await pool.execute(
      'SELECT user_id, username, profile_picture, created_by_user_id FROM users WHERE user_id = ? LIMIT 1',
      [targetId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const target = rows[0];
    const isSelfStandalone =
      Number(target.user_id) === Number(req.user.user_id) &&
      target.created_by_user_id === null;
    const isCreator =
      target.created_by_user_id !== null &&
      Number(target.created_by_user_id) === Number(req.user.user_id);

    if (!isSelfStandalone && !isCreator) {
      return res.status(403).json({
        error: 'Only the account creator can delete this account.',
      });
    }

    if (target.profile_picture && target.profile_picture.startsWith('/uploads/avatars/')) {
      const oldPath = path.join(process.cwd(), target.profile_picture);
      fs.unlink(oldPath, () => {});
    }

    await pool.execute('DELETE FROM users WHERE user_id = ?', [targetId]);
    return res.json({ deleted: true, user_id: targetId, username: target.username });
  } catch (err) {
    next(err);
  }
});

// PUT /api/users/privacy - dedicated endpoint to toggle Public / Private account
router.put('/privacy', authenticate, async (req, res, next) => {
  try {
    await ensurePrivacyColumn();
    const userId = req.user.user_id;
    const raw = req.body ? req.body.is_private : undefined;

    if (raw === undefined) {
      return res.status(400).json({ error: 'is_private field is required.' });
    }

    const isPrivate =
      raw === true || raw === 1 || raw === '1' || raw === 'true' ? 1 : 0;

    await pool.execute(
      'UPDATE users SET is_private = ? WHERE user_id = ?',
      [isPrivate, userId]
    );

    const [updatedRows] = await pool.execute(
      `SELECT u.user_id, u.full_name, u.username, u.email, u.profile_picture, u.bio, u.is_private, u.created_at,
        (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.user_id) AS posts_count,
        (SELECT COUNT(*) FROM followers f WHERE f.following_id = u.user_id) AS followers_count,
        (SELECT COUNT(*) FROM followers f WHERE f.follower_id = u.user_id) AS following_count
       FROM users u
       WHERE u.user_id = ?`,
      [userId]
    );

    if (updatedRows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({
      user: { ...updatedRows[0], is_private: Boolean(updatedRows[0].is_private) },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:username
router.get('/:username', optionalAuth, async (req, res, next) => {
  try {
    await ensurePrivacyColumn();
    const username = typeof req.params.username === 'string' ? req.params.username.trim() : '';
    if (!username) {
      return res.status(400).json({ error: 'Username is required.' });
    }

    const currentUserId = req.user ? req.user.user_id : 0;

    const [rows] = await pool.execute(
      `SELECT u.user_id, u.full_name, u.username, u.profile_picture, u.bio, u.is_private, u.created_at,
        (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.user_id) AS posts_count,
        (SELECT COUNT(*) FROM followers f WHERE f.following_id = u.user_id) AS followers_count,
        (SELECT COUNT(*) FROM followers f WHERE f.follower_id = u.user_id) AS following_count,
        EXISTS(
          SELECT 1 FROM followers f
          WHERE f.follower_id = ? AND f.following_id = u.user_id
        ) AS is_following,
        EXISTS(
          SELECT 1 FROM followers f
          WHERE f.follower_id = u.user_id AND f.following_id = ?
        ) AS follows_me
       FROM users u
       WHERE u.username = ?
       LIMIT 1`,
      [currentUserId, currentUserId, username]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const user = {
      ...rows[0],
      is_private: Boolean(rows[0].is_private),
      is_following: Boolean(rows[0].is_following),
      follows_me: Boolean(rows[0].follows_me),
      is_own_profile: Boolean(req.user && req.user.user_id === rows[0].user_id),
    };

    return res.json({ user });
  } catch (err) {
    next(err);
  }
});

// POST /api/users/:id/follow
router.post('/:id/follow', authenticate, async (req, res, next) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    if (targetId === req.user.user_id) {
      return res.status(400).json({ error: 'You cannot follow yourself.' });
    }

    const [targetRows] = await pool.execute(
      'SELECT user_id FROM users WHERE user_id = ? LIMIT 1',
      [targetId]
    );
    if (targetRows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    await pool.execute(
      'INSERT IGNORE INTO followers (follower_id, following_id) VALUES (?, ?)',
      [req.user.user_id, targetId]
    );

    const [counts] = await pool.execute(
      `SELECT
        (SELECT COUNT(*) FROM followers WHERE following_id = ?) AS followers_count,
        (SELECT COUNT(*) FROM followers WHERE follower_id = ?) AS following_count`,
      [targetId, targetId]
    );

    return res.json({
      following: true,
      followers_count: counts[0].followers_count,
      following_count: counts[0].following_count,
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/users/:id/follow
router.delete('/:id/follow', authenticate, async (req, res, next) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    await pool.execute(
      'DELETE FROM followers WHERE follower_id = ? AND following_id = ?',
      [req.user.user_id, targetId]
    );

    const [counts] = await pool.execute(
      `SELECT
        (SELECT COUNT(*) FROM followers WHERE following_id = ?) AS followers_count,
        (SELECT COUNT(*) FROM followers WHERE follower_id = ?) AS following_count`,
      [targetId, targetId]
    );

    return res.json({
      following: false,
      followers_count: counts[0].followers_count,
      following_count: counts[0].following_count,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:id/followers
router.get('/:id/followers', optionalAuth, async (req, res, next) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const currentUserId = req.user ? req.user.user_id : 0;

    const [rows] = await pool.execute(
      `SELECT u.user_id, u.username, u.full_name, u.profile_picture, u.bio,
        EXISTS(
          SELECT 1 FROM followers f2
          WHERE f2.follower_id = ? AND f2.following_id = u.user_id
        ) AS is_following
       FROM followers f
       JOIN users u ON u.user_id = f.follower_id
       WHERE f.following_id = ?
       ORDER BY f.created_at DESC`,
      [currentUserId, targetId]
    );

    const followers = rows.map((row) => ({
      ...row,
      is_following: Boolean(row.is_following),
    }));

    return res.json({ followers });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:id/following
router.get('/:id/following', optionalAuth, async (req, res, next) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const currentUserId = req.user ? req.user.user_id : 0;

    const [rows] = await pool.execute(
      `SELECT u.user_id, u.username, u.full_name, u.profile_picture, u.bio,
        EXISTS(
          SELECT 1 FROM followers f2
          WHERE f2.follower_id = ? AND f2.following_id = u.user_id
        ) AS is_following
       FROM followers f
       JOIN users u ON u.user_id = f.following_id
       WHERE f.follower_id = ?
       ORDER BY f.created_at DESC`,
      [currentUserId, targetId]
    );

    const following = rows.map((row) => ({
      ...row,
      is_following: Boolean(row.is_following),
    }));

    return res.json({ following });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
