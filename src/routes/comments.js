const express = require('express');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { isNonEmptyString, parsePositiveInt } = require('../utils/validators');

const router = express.Router();

// GET /api/comments/post/:postId
router.get('/post/:postId', async (req, res, next) => {
  try {
    const postId = parsePositiveInt(req.params.postId);
    if (!postId) {
      return res.status(400).json({ error: 'Invalid post ID.' });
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

    return res.json({ comments });
  } catch (err) {
    next(err);
  }
});

// POST /api/comments/post/:postId
router.post('/post/:postId', authenticate, async (req, res, next) => {
  try {
    const postId = parsePositiveInt(req.params.postId);
    if (!postId) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const commentText =
      typeof req.body.comment_text === 'string' ? req.body.comment_text.trim() : '';
    if (!isNonEmptyString(commentText)) {
      return res.status(400).json({ error: 'Comment text is required.' });
    }
    if (commentText.length > 1000) {
      return res.status(400).json({ error: 'Comment must be 1000 characters or fewer.' });
    }

    const [postRows] = await pool.execute(
      'SELECT post_id FROM posts WHERE post_id = ? LIMIT 1',
      [postId]
    );
    if (postRows.length === 0) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const [result] = await pool.execute(
      'INSERT INTO comments (post_id, user_id, comment_text) VALUES (?, ?, ?)',
      [postId, req.user.user_id, commentText]
    );

    const [rows] = await pool.execute(
      `SELECT c.comment_id, c.post_id, c.user_id, c.comment_text, c.created_at,
        u.username, u.full_name, u.profile_picture
       FROM comments c
       JOIN users u ON u.user_id = c.user_id
       WHERE c.comment_id = ?
       LIMIT 1`,
      [result.insertId]
    );

    return res.status(201).json({ comment: rows[0] });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/comments/:commentId
router.delete('/:commentId', authenticate, async (req, res, next) => {
  try {
    const commentId = parsePositiveInt(req.params.commentId);
    if (!commentId) {
      return res.status(400).json({ error: 'Invalid comment ID.' });
    }

    const [existing] = await pool.execute(
      'SELECT comment_id, user_id FROM comments WHERE comment_id = ? LIMIT 1',
      [commentId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Comment not found.' });
    }

    if (existing[0].user_id !== req.user.user_id) {
      return res.status(403).json({ error: 'You are not authorized to delete this comment.' });
    }

    await pool.execute('DELETE FROM comments WHERE comment_id = ?', [commentId]);

    return res.json({ message: 'Comment deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
