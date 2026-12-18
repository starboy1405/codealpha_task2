/**
 * ConnectHub Authentication & Session Helpers
 * Manages JWT token, cached user profile, and multiple saved accounts in localStorage.
 */
(function (global) {
  'use strict';

  const TOKEN_KEY = 'connecthub_token';
  const USER_KEY = 'connecthub_user';
  const ACCOUNTS_KEY = 'connecthub_accounts';

  /**
   * Returns the stored JWT token or null.
   * @returns {string | null}
   */
  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  /**
   * Returns the list of saved accounts [{ token, user }].
   * @returns {Array<{ token: string, user: object }>}
   */
  function getSavedAccounts() {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    let list = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          list = parsed.filter((a) => a && a.token && a.user && a.user.user_id);
        }
      } catch {
        localStorage.removeItem(ACCOUNTS_KEY);
      }
    }

    // Ensure currently active session is included even if saved before multi-account support
    const currentToken = getToken();
    const currentUser = getCurrentUser();
    if (
      currentToken &&
      currentUser &&
      currentUser.user_id &&
      !list.some((a) => Number(a.user.user_id) === Number(currentUser.user_id))
    ) {
      list.unshift({ token: currentToken, user: currentUser });
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
    }

    return list;
  }

  /**
   * Saves or updates an account entry in connecthub_accounts.
   * @param {string} token
   * @param {object} user
   */
  function saveAccount(token, user, addedVia) {
    if (!token || !user || !user.user_id) return;
    const list = getSavedAccounts();
    const idx = list.findIndex((a) => Number(a.user.user_id) === Number(user.user_id));
    if (idx >= 0) {
      list[idx] = { token, user, addedVia: addedVia || list[idx].addedVia || 'login' };
    } else {
      list.push({ token, user, addedVia: addedVia || 'login' });
    }
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
  }

  /**
   * Returns true if the active account can show Delete Account
   * (hidden when logged in via "Add existing account").
   * @returns {boolean}
   */
  function canDeleteActiveAccount() {
    const activeUser = getCurrentUser();
    if (!activeUser || !activeUser.user_id) return false;
    const entry = getSavedAccounts().find(
      (a) => Number(a.user.user_id) === Number(activeUser.user_id)
    );
    return !entry || entry.addedVia !== 'add';
  }

  /**
   * Switches the active session to a saved account by user_id.
   * @param {number | string} userId
   * @returns {boolean} True if switched successfully
   */
  function switchAccount(userId) {
    const list = getSavedAccounts();
    const target = list.find((a) => Number(a.user.user_id) === Number(userId));
    if (!target) return false;
    localStorage.setItem(TOKEN_KEY, target.token);
    localStorage.setItem(USER_KEY, JSON.stringify(target.user));
    return true;
  }

  /**
   * Removes a saved account by user_id. If it was active, switches to another saved account
   * or clears the active session if none remain.
   * @param {number | string} userId
   * @returns {{ switchedTo: object | null, remaining: number }}
   */
  function removeSavedAccount(userId) {
    const activeUser = getCurrentUser();
    const list = getSavedAccounts().filter((a) => Number(a.user.user_id) !== Number(userId));
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));

    if (activeUser && Number(activeUser.user_id) === Number(userId)) {
      if (list.length > 0) {
        const next = list[0];
        localStorage.setItem(TOKEN_KEY, next.token);
        localStorage.setItem(USER_KEY, JSON.stringify(next.user));
        return { switchedTo: next.user, remaining: list.length };
      }
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      return { switchedTo: null, remaining: 0 };
    }

    return { switchedTo: activeUser, remaining: list.length };
  }

  /**
   * Persists the JWT token and user object to localStorage and saves to accounts list.
   * When replaceAll is true (fresh standalone login/register), clears any previous
   * user's saved accounts so only this main account is visible until more are added.
   * @param {string} token
   * @param {object} user
   * @param {{ replaceAll?: boolean }} [options]
   */
  function setAuth(token, user, options = {}) {
    const { replaceAll = false, addedVia = 'login' } = options;
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    }
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    }
    if (token && user) {
      if (replaceAll) {
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([{ token, user, addedVia }]));
      } else {
        saveAccount(token, user, addedVia);
      }
    }
  }

  /**
   * Updates only the cached user object (e.g. after editing profile) and syncs saved accounts.
   * @param {object} user
   */
  function setCurrentUser(user) {
    if (!user) return;
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    const token = getToken();
    if (token && user.user_id) {
      saveAccount(token, user);
    }
  }

  /**
   * Clears authentication state for the active account from localStorage.
   * Removes the active account from saved accounts; if another account remains,
   * caller can switch or stay logged out.
   */
  function clearAuth() {
    const activeUser = getCurrentUser();
    if (activeUser && activeUser.user_id) {
      const list = getSavedAccounts().filter(
        (a) => Number(a.user.user_id) !== Number(activeUser.user_id)
      );
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  /**
   * Returns the cached current user object, or null if absent/invalid.
   * @returns {object | null}
   */
  function getCurrentUser() {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      localStorage.removeItem(USER_KEY);
      return null;
    }
  }

  /**
   * Guards protected pages: redirects to login if no token is stored.
   * @param {string} [redirectTo='/login.html']
   * @returns {boolean} True if authenticated, false if redirecting
   */
  function requireAuth(redirectTo = '/login.html') {
    if (!getToken()) {
      window.location.href = redirectTo;
      return false;
    }
    return true;
  }

  /**
   * Guards guest-only pages (login/register): redirects to feed if already logged in.
   * @param {string} [redirectTo='/index.html']
   * @returns {boolean} True if redirecting, false otherwise
   */
  function redirectIfAuthenticated(redirectTo = '/index.html') {
    if (getToken()) {
      window.location.href = redirectTo;
      return true;
    }
    return false;
  }

  const Auth = {
    getToken,
    getSavedAccounts,
    saveAccount,
    canDeleteActiveAccount,
    switchAccount,
    removeSavedAccount,
    setAuth,
    setCurrentUser,
    clearAuth,
    getCurrentUser,
    requireAuth,
    redirectIfAuthenticated,
  };

  global.Auth = Auth;
  global.getToken = getToken;
  global.getSavedAccounts = getSavedAccounts;
  global.saveAccount = saveAccount;
  global.canDeleteActiveAccount = canDeleteActiveAccount;
  global.switchAccount = switchAccount;
  global.removeSavedAccount = removeSavedAccount;
  global.setAuth = setAuth;
  global.setCurrentUser = setCurrentUser;
  global.clearAuth = clearAuth;
  global.getCurrentUser = getCurrentUser;
  global.requireAuth = requireAuth;
  global.redirectIfAuthenticated = redirectIfAuthenticated;
})(window);
