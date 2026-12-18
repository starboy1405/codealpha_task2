const express = require('express');
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { uploadPostImage } = require('../middleware/upload');
const {
  isNonEmptyString,
  parsePositiveInt,
  sanitizePagination,
} = require('../utils/validators');

const router = express.Router();

const POST_SELECT = `
  SELECT p.post_id, p.user_id, p.content, p.image, p.created_at,
    u.username, u.full_name, u.profile_picture,
    (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.post_id) AS likes_count,
    (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.post_id) AS comments_count,
    EXISTS(
      SELECT 1 FROM likes l2 WHERE l2.post_id = p.post_id AND l2.user_id = ?
    ) AS is_liked
  FROM posts p
  JOIN users u ON u.user_id = p.user_id
`;

function formatPost(row) {
  return {
    ...row,
    is_liked: Boolean(row.is_liked),
  };
}

let privacyColumnPromise = null;

function ensurePrivacyColumn() {
  if (!privacyColumnPromise) {
    privacyColumnPromise = pool
      .execute('ALTER TABLE users ADD COLUMN is_private TINYINT(1) NOT NULL DEFAULT 0')
      .catch((err) => {
        if (err && err.code === 'ER_DUP_FIELDNAME') return;
        privacyColumnPromise = null;
        throw err;
      });
  }
  return privacyColumnPromise;
}

// GET /api/posts?feed=following|explore&page=1&limit=20
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    await ensurePrivacyColumn();
    const currentUserId = req.user ? req.user.user_id : 0;
    const feed = req.query.feed === 'following' && req.user ? 'following' : 'explore';
    const { limit, offset } = sanitizePagination(req.query, 20, 50);

    let rows;
    if (feed === 'following') {
      // Show own posts, posts from followed public accounts, and posts from followed private accounts ONLY when mutually following
      [rows] = await pool.execute(
        `${POST_SELECT}
         WHERE p.user_id = ?
            OR (
              p.user_id IN (SELECT following_id FROM followers WHERE follower_id = ?)
              AND (
                u.is_private = 0
                OR EXISTS (
                  SELECT 1 FROM followers mf
                  WHERE mf.follower_id = p.user_id AND mf.following_id = ?
                )
              )
            )
         ORDER BY p.created_at DESC, p.post_id DESC
         LIMIT ? OFFSET ?`,
        [currentUserId, currentUserId, currentUserId, currentUserId, limit, offset]
      );
    } else {
      // Explore shows public profiles' posts, plus private profiles' posts ONLY when mutually following each other
      [rows] = await pool.execute(
        `${POST_SELECT}
         WHERE u.is_private = 0
            OR (
              EXISTS (SELECT 1 FROM followers mf1 WHERE mf1.follower_id = ? AND mf1.following_id = p.user_id)
              AND EXISTS (SELECT 1 FROM followers mf2 WHERE mf2.follower_id = p.user_id AND mf2.following_id = ?)
            )
         ORDER BY p.created_at DESC, p.post_id DESC
         LIMIT ? OFFSET ?`,
        [currentUserId, currentUserId, currentUserId, limit, offset]
      );
    }

    const posts = rows.map(formatPost);
    return res.json({ posts, feed });
  } catch (err) {
    next(err);
  }
});

// GET /api/posts/user/:userId
router.get('/user/:userId', optionalAuth, async (req, res, next) => {
  try {
    await ensurePrivacyColumn();
    const targetUserId = parsePositiveInt(req.params.userId);
    if (!targetUserId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const currentUserId = req.user ? req.user.user_id : 0;

    // Enforce private account visibility: only self or mutual followers can see private posts
    if (targetUserId !== currentUserId) {
      const [userRows] = await pool.execute(
        `SELECT u.is_private,
          EXISTS(SELECT 1 FROM followers f1 WHERE f1.follower_id = ? AND f1.following_id = u.user_id) AS is_following,
          EXISTS(SELECT 1 FROM followers f2 WHERE f2.follower_id = u.user_id AND f2.following_id = ?) AS follows_me
         FROM users u
         WHERE u.user_id = ?
         LIMIT 1`,
        [currentUserId, currentUserId, targetUserId]
      );

      if (userRows.length === 0) {
        return res.status(404).json({ error: 'User not found.' });
      }

      const target = userRows[0];
      const isMutual = Boolean(target.is_following) && Boolean(target.follows_me);
      if (target.is_private && !isMutual) {
        return res.json({ posts: [], private_restricted: true });
      }
    }

    const [rows] = await pool.execute(
      `${POST_SELECT}
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC, p.post_id DESC`,
      [currentUserId, targetUserId]
    );

    return res.json({ posts: rows.map(formatPost) });
  } catch (err) {
    next(err);
  }
});

// GET /api/posts/:id
router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    await ensurePrivacyColumn();
    const postId = parsePositiveInt(req.params.id);
    if (!postId) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const currentUserId = req.user ? req.user.user_id : 0;
    const [rows] = await pool.execute(
      `${POST_SELECT}
       WHERE p.post_id = ?
       LIMIT 1`,
      [currentUserId, postId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const postAuthorId = rows[0].user_id;
    if (postAuthorId !== currentUserId) {
      const [privRows] = await pool.execute(
        `SELECT u.is_private,
          EXISTS(SELECT 1 FROM followers f1 WHERE f1.follower_id = ? AND f1.following_id = u.user_id) AS is_following,
          EXISTS(SELECT 1 FROM followers f2 WHERE f2.follower_id = u.user_id AND f2.following_id = ?) AS follows_me
         FROM users u WHERE u.user_id = ? LIMIT 1`,
        [currentUserId, currentUserId, postAuthorId]
      );
      if (
        privRows.length > 0 &&
        privRows[0].is_private &&
        !(Boolean(privRows[0].is_following) && Boolean(privRows[0].follows_me))
      ) {
        return res.status(403).json({ error: 'This account is private. Follow each other to view this post.' });
      }
    }

    const [comments] = await pool.execute(
      `SELECT c.comment_id, c.post_id, c.user_id, c.comment_text, c.created_at,
        u.username, u.full_name, u.profile_picture
       FROM comments c
       JOIN users u ON u.user_id = c.user_id
       WHERE c.post_id = ?
       ORDER BY c.created_at ASC, c.comment_id ASC`,
      [postId]
    );

    const post = {
      ...formatPost(rows[0]),
      comments,
    };

    return res.json({ post, comments });
  } catch (err) {
    next(err);
  }
});

// POST /api/posts
router.post(
  '/',
  authenticate,
  uploadPostImage.single('image'),
  async (req, res, next) => {
    try {
      const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
      if (!isNonEmptyString(content)) {
        return res.status(400).json({ error: 'Post content is required.' });
      }
      if (content.length > 2000) {
        return res.status(400).json({ error: 'Post content must be 2000 characters or fewer.' });
      }

      const image = req.file ? `/uploads/posts/${req.file.filename}` : null;

      const [result] = await pool.execute(
        'INSERT INTO posts (user_id, content, image) VALUES (?, ?, ?)',
        [req.user.user_id, content, image]
      );

      const [rows] = await pool.execute(
        `${POST_SELECT}
         WHERE p.post_id = ?
         LIMIT 1`,
        [req.user.user_id, result.insertId]
      );

      return res.status(201).json({ post: formatPost(rows[0]) });
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/posts/:id
router.put('/:id', authenticate, async (req, res, next) => {
  try {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!isNonEmptyString(content)) {
      return res.status(400).json({ error: 'Post content is required.' });
    }
    if (content.length > 2000) {
      return res.status(400).json({ error: 'Post content must be 2000 characters or fewer.' });
    }

    const [existing] = await pool.execute(
      'SELECT post_id, user_id FROM posts WHERE post_id = ? LIMIT 1',
      [postId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (existing[0].user_id !== req.user.user_id) {
      return res.status(403).json({ error: 'You are not authorized to edit this post.' });
    }

    await pool.execute('UPDATE posts SET content = ? WHERE post_id = ?', [content, postId]);

    const [rows] = await pool.execute(
      `${POST_SELECT}
       WHERE p.post_id = ?
       LIMIT 1`,
      [req.user.user_id, postId]
    );

    return res.json({ post: formatPost(rows[0]) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/posts/:id
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const [existing] = await pool.execute(
      'SELECT post_id, user_id, image FROM posts WHERE post_id = ? LIMIT 1',
      [postId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (existing[0].user_id !== req.user.user_id) {
      return res.status(403).json({ error: 'You are not authorized to delete this post.' });
    }

    await pool.execute('DELETE FROM posts WHERE post_id = ?', [postId]);

    if (existing[0].image && existing[0].image.startsWith('/uploads/posts/')) {
      const imagePath = path.join(process.cwd(), existing[0].image);
      fs.unlink(imagePath, () => {});
    }

    return res.json({ message: 'Post deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/posts/:id/like
router.post('/:id/like', authenticate, async (req, res, next) => {
  try {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const [postRows] = await pool.execute(
      'SELECT post_id FROM posts WHERE post_id = ? LIMIT 1',
      [postId]
    );
    if (postRows.length === 0) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const [existingLike] = await pool.execute(
      'SELECT like_id FROM likes WHERE post_id = ? AND user_id = ? LIMIT 1',
      [postId, req.user.user_id]
    );

    let liked;
    if (existingLike.length > 0) {
      await pool.execute(
        'DELETE FROM likes WHERE post_id = ? AND user_id = ?',
        [postId, req.user.user_id]
      );
      liked = false;
    } else {
      await pool.execute(
        'INSERT IGNORE INTO likes (post_id, user_id) VALUES (?, ?)',
        [postId, req.user.user_id]
      );
      liked = true;
    }

    const [countRows] = await pool.execute(
      'SELECT COUNT(*) AS likes_count FROM likes WHERE post_id = ?',
      [postId]
    );

    return res.json({
      liked,
      likes_count: countRows[0].likes_count,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
