const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,50}$/;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length <= 120 && EMAIL_REGEX.test(trimmed);
}

function isValidUsername(username) {
  if (typeof username !== 'string') return false;
  return USERNAME_REGEX.test(username.trim());
}

function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 6 && password.length <= 128;
}

function isValidFullName(fullName) {
  if (typeof fullName !== 'string') return false;
  const trimmed = fullName.trim();
  return trimmed.length >= 1 && trimmed.length <= 100;
}

function parsePositiveInt(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

function sanitizePagination(query = {}, defaultLimit = 20, maxLimit = 50) {
  let limit = parseInt(query.limit, 10);
  if (!Number.isFinite(limit) || limit <= 0) {
    limit = defaultLimit;
  }
  limit = Math.min(limit, maxLimit);

  let page = parseInt(query.page, 10);
  if (!Number.isFinite(page) || page <= 0) {
    page = 1;
  }
  const offset = (page - 1) * limit;

  return { limit, offset, page };
}

function validateRegisterInput(body = {}) {
  const full_name = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidFullName(full_name)) {
    return { error: 'Full name is required and must be 1-100 characters.' };
  }
  if (!isValidUsername(username)) {
    return { error: 'Username must be 3-50 characters (letters, numbers, underscores only).' };
  }
  if (!isValidEmail(email)) {
    return { error: 'A valid email address is required.' };
  }
  if (!isValidPassword(password)) {
    return { error: 'Password must be between 6 and 128 characters.' };
  }

  return {
    data: { full_name, username, email, password },
  };
}

module.exports = {
  isNonEmptyString,
  isValidEmail,
  isValidUsername,
  isValidPassword,
  isValidFullName,
  parsePositiveInt,
  sanitizePagination,
  validateRegisterInput,
};
