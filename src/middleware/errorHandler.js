const multer = require('multer');

function getErrorCode(err) {
  if (err && err.code) {
    return err.code;
  }
  if (err && Array.isArray(err.errors) && err.errors.length > 0 && err.errors[0].code) {
    return err.errors[0].code;
  }
  return null;
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File size exceeds the 5MB limit.' });
    }
    return res.status(400).json({ error: err.message || 'File upload error.' });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON payload.' });
  }

  const code = getErrorCode(err);

  if (code === 'ECONNREFUSED') {
    console.error('Database connection error:', err.message);
    return res.status(503).json({
      error: 'Database connection refused. Make sure MySQL is running.'
    });
  }

  if (code === 'ER_ACCESS_DENIED_ERROR') {
    console.error('Database auth error:', err.message);
    return res.status(500).json({
      error: 'Database authentication failed. Check DB_USER and DB_PASSWORD in .env.'
    });
  }

  if (code === 'ER_BAD_DB_ERROR' || code === 'ER_NO_SUCH_TABLE') {
    console.error('Database schema error:', err.message);
    return res.status(500).json({
      error: 'Database or tables not initialized. Run `npm run db:init`.'
    });
  }

  if (err.message && err.message.includes('secretOrPrivateKey')) {
    console.error('JWT configuration error:', err.message);
    return res.status(500).json({
      error: 'Server authentication configuration error: JWT_SECRET is not set in .env.'
    });
  }

  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error('Unhandled server error:', err);
  }

  const message = status >= 500 && !err.expose
    ? 'Internal server error.'
    : (err.message || 'An unexpected error occurred.');

  return res.status(status).json({ error: message });
}

module.exports = errorHandler;
