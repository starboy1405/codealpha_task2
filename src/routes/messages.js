const express = require('express');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { isNonEmptyString, parsePositiveInt } = require('../utils/validators');

const router = express.Router();

let tableReadyPromise = null;

function ensureMessagesTable() {
  if (!tableReadyPromise) {
    tableReadyPromise = (async () => {
      await pool.execute(
        `CREATE TABLE IF NOT EXISTS messages (
          message_id INT AUTO_INCREMENT PRIMARY KEY,
          sender_id INT NOT NULL,
          receiver_id INT NOT NULL,
          message_text TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          seen_at TIMESTAMP NULL DEFAULT NULL,
          FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (receiver_id) REFERENCES users(user_id) ON DELETE CASCADE,
          INDEX idx_messages_pair (sender_id, receiver_id, created_at)
        ) ENGINE=InnoDB`
      );
      const [seenCol] = await pool.execute(
        `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'seen_at'
         LIMIT 1`
      );
      if (seenCol.length === 0) {
        try {
          await pool.execute('ALTER TABLE messages ADD COLUMN seen_at TIMESTAMP NULL DEFAULT NULL');
        } catch (err) {
          if (err && err.code !== 'ER_DUP_FIELDNAME') throw err;
        }
      }

      const [privCol] = await pool.execute(
        `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'is_private'
         LIMIT 1`
      );
      if (privCol.length === 0) {
        try {
          await pool.execute('ALTER TABLE users ADD COLUMN is_private TINYINT(1) NOT NULL DEFAULT 0');
        } catch (err) {
          if (err && err.code !== 'ER_DUP_FIELDNAME') throw err;
        }
      }
    })().catch((err) => {
      tableReadyPromise = null;
      throw err;
    });
  }
  return tableReadyPromise;
}

async function checkCanChat(userA, userB) {
  const [privacyRows] = await pool.execute(
    'SELECT user_id, is_private FROM users WHERE user_id IN (?, ?)',
    [userA, userB]
  );
  const anyPrivate = privacyRows.some((r) => Boolean(r.is_private));

  const [followRows] = await pool.execute(
    `SELECT
       EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ?) AS is_following,
       EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ?) AS follows_me`,
    [userA, userB, userB, userA]
  );
  const isFollowing = Boolean(followRows[0].is_following);
  const followsMe = Boolean(followRows[0].follows_me);

  if (anyPrivate) {
    if (isFollowing && followsMe) return { allowed: true };
    return {
      allowed: false,
      error: 'For private accounts, chatting is only allowed when you both follow each other.',
    };
  }

  if (isFollowing || followsMe) return { allowed: true };
  return {
    allowed: false,
    error: 'You can only message your followers or people you follow.',
  };
}

// GET /api/messages/contacts - list eligible contacts (mutual-only if either account is private)
router.get('/contacts', authenticate, async (req, res, next) => {
  try {
    await ensureMessagesTable();
    const currentUserId = req.user.user_id;

    const [meRows] = await pool.execute(
      'SELECT is_private FROM users WHERE user_id = ? LIMIT 1',
      [currentUserId]
    );
    const currentUserIsPrivate = meRows.length > 0 && Boolean(meRows[0].is_private);

    const [rows] = await pool.execute(
      `SELECT
         u.user_id,
         u.full_name,
         u.username,
         u.profile_picture,
         u.is_private,
         EXISTS(SELECT 1 FROM followers f1 WHERE f1.follower_id = ? AND f1.following_id = u.user_id) AS is_following,
         EXISTS(SELECT 1 FROM followers f2 WHERE f2.follower_id = u.user_id AND f2.following_id = ?) AS follows_me,
         (SELECT COUNT(*) FROM messages m
          WHERE m.sender_id = u.user_id AND m.receiver_id = ? AND m.seen_at IS NULL) AS unread_count,
         (SELECT m.message_text FROM messages m
          WHERE (m.sender_id = ? AND m.receiver_id = u.user_id)
             OR (m.sender_id = u.user_id AND m.receiver_id = ?)
          ORDER BY m.created_at DESC, m.message_id DESC
          LIMIT 1) AS last_message,
         (SELECT m.created_at FROM messages m
          WHERE (m.sender_id = ? AND m.receiver_id = u.user_id)
             OR (m.sender_id = u.user_id AND m.receiver_id = ?)
          ORDER BY m.created_at DESC, m.message_id DESC
          LIMIT 1) AS last_message_at,
         (SELECT m.sender_id FROM messages m
          WHERE (m.sender_id = ? AND m.receiver_id = u.user_id)
             OR (m.sender_id = u.user_id AND m.receiver_id = ?)
          ORDER BY m.created_at DESC, m.message_id DESC
          LIMIT 1) AS last_sender_id
       FROM users u
       WHERE u.user_id != ?
         AND EXISTS (
           SELECT 1 FROM followers f
           WHERE (f.follower_id = ? AND f.following_id = u.user_id)
              OR (f.follower_id = u.user_id AND f.following_id = ?)
         )
       ORDER BY (last_message_at IS NULL) ASC, last_message_at DESC, u.username ASC`,
      [
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
        currentUserId,
      ]
    );

    const contacts = rows
      .map((row) => ({
        ...row,
        is_private: Boolean(row.is_private),
        is_following: Boolean(row.is_following),
        follows_me: Boolean(row.follows_me),
        unread_count: Number(row.unread_count || 0),
      }))
      .filter((contact) => {
        if (currentUserIsPrivate || contact.is_private) {
          return contact.is_following && contact.follows_me;
        }
        return contact.is_following || contact.follows_me;
      });

    return res.json({ contacts });
  } catch (err) {
    next(err);
  }
});

// GET /api/messages/:userId - fetch conversation history and mark incoming messages as seen
router.get('/:userId', authenticate, async (req, res, next) => {
  try {
    await ensureMessagesTable();
    const currentUserId = req.user.user_id;
    const targetUserId = parsePositiveInt(req.params.userId);

    if (!targetUserId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    if (targetUserId === currentUserId) {
      return res.status(400).json({ error: 'You cannot open a chat with yourself.' });
    }

    const [users] = await pool.execute(
      'SELECT user_id, full_name, username, profile_picture FROM users WHERE user_id = ? LIMIT 1',
      [targetUserId]
    );
    if (users.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const chatCheck = await checkCanChat(currentUserId, targetUserId);
    if (!chatCheck.allowed) {
      return res.status(403).json({ error: chatCheck.error });
    }

    // Mark messages sent by targetUserId to currentUserId as seen
    await pool.execute(
      `UPDATE messages
       SET seen_at = CURRENT_TIMESTAMP
       WHERE sender_id = ? AND receiver_id = ? AND seen_at IS NULL`,
      [targetUserId, currentUserId]
    );

    const [messages] = await pool.execute(
      `SELECT m.message_id, m.sender_id, m.receiver_id, m.message_text, m.created_at, m.seen_at
       FROM messages m
       WHERE (m.sender_id = ? AND m.receiver_id = ?)
          OR (m.sender_id = ? AND m.receiver_id = ?)
       ORDER BY m.created_at ASC, m.message_id ASC`,
      [currentUserId, targetUserId, targetUserId, currentUserId]
    );

    return res.json({ partner: users[0], messages });
  } catch (err) {
    next(err);
  }
});

// POST /api/messages/:userId - send a message to a follower/following user
router.post('/:userId', authenticate, async (req, res, next) => {
  try {
    await ensureMessagesTable();
    const currentUserId = req.user.user_id;
    const targetUserId = parsePositiveInt(req.params.userId);

    if (!targetUserId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    if (targetUserId === currentUserId) {
      return res.status(400).json({ error: 'You cannot send a message to yourself.' });
    }

    const messageText = req.body.message_text;
    if (!isNonEmptyString(messageText)) {
      return res.status(400).json({ error: 'Message text is required.' });
    }

    const trimmed = messageText.trim();
    if (trimmed.length > 2000) {
      return res.status(400).json({ error: 'Message must be 2000 characters or fewer.' });
    }

    const [users] = await pool.execute(
      'SELECT user_id FROM users WHERE user_id = ? LIMIT 1',
      [targetUserId]
    );
    if (users.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const chatCheck = await checkCanChat(currentUserId, targetUserId);
    if (!chatCheck.allowed) {
      return res.status(403).json({ error: chatCheck.error });
    }

    const [result] = await pool.execute(
      'INSERT INTO messages (sender_id, receiver_id, message_text) VALUES (?, ?, ?)',
      [currentUserId, targetUserId, trimmed]
    );

    const [rows] = await pool.execute(
      'SELECT message_id, sender_id, receiver_id, message_text, created_at, seen_at FROM messages WHERE message_id = ?',
      [result.insertId]
    );

    return res.status(201).json({ message: rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
