const express = require('express');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// GET /api/notifications
router.get('/', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.user_id;

    const [rows] = await pool.execute(
      `SELECT * FROM (
        SELECT 'like' AS type,
          u.user_id AS actor_id,
          u.username AS actor_username,
          u.full_name AS actor_full_name,
          u.profile_picture AS actor_profile_picture,
          p.post_id,
          LEFT(p.content, 80) AS post_preview,
          NULL AS comment_text,
          l.created_at
        FROM likes l
        JOIN posts p ON p.post_id = l.post_id
        JOIN users u ON u.user_id = l.user_id
        WHERE p.user_id = ? AND l.user_id != ?

        UNION ALL

        SELECT 'comment' AS type,
          u.user_id AS actor_id,
          u.username AS actor_username,
          u.full_name AS actor_full_name,
          u.profile_picture AS actor_profile_picture,
          p.post_id,
          LEFT(p.content, 80) AS post_preview,
          LEFT(c.comment_text, 120) AS comment_text,
          c.created_at
        FROM comments c
        JOIN posts p ON p.post_id = c.post_id
        JOIN users u ON u.user_id = c.user_id
        WHERE p.user_id = ? AND c.user_id != ?

        UNION ALL

        SELECT 'follow' AS type,
          u.user_id AS actor_id,
          u.username AS actor_username,
          u.full_name AS actor_full_name,
          u.profile_picture AS actor_profile_picture,
          NULL AS post_id,
          NULL AS post_preview,
          NULL AS comment_text,
          f.created_at
        FROM followers f
        JOIN users u ON u.user_id = f.follower_id
        WHERE f.following_id = ?
      ) AS notifications
      ORDER BY created_at DESC
      LIMIT 30`,
      [userId, userId, userId, userId, userId]
    );

    const notifications = rows.map((row) => ({
      type: row.type,
      actor: {
        user_id: row.actor_id,
        username: row.actor_username,
        full_name: row.actor_full_name,
        profile_picture: row.actor_profile_picture,
      },
      post_id: row.post_id,
      post_preview: row.post_preview,
      comment_text: row.comment_text,
      created_at: row.created_at,
    }));

    return res.json({ notifications });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
