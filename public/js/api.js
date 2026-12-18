/**
 * ConnectHub API Client
 * Provides apiFetch() and structured resource helpers for auth, users, posts, comments, and notifications.
 */
(function (global) {
  'use strict';

  const API_BASE = '/api';
  const TOKEN_KEY = 'connecthub_token';
  const USER_KEY = 'connecthub_user';

  /**
   * Core fetch wrapper with automatic Bearer token injection, FormData/JSON handling,
   * clean error throwing, and 401 redirect handling.
   *
   * @param {string} endpoint - Path relative to /api (e.g. '/posts?feed=following')
   * @param {RequestInit & { skipAuthRedirect?: boolean }} [options]
   * @returns {Promise<any>}
   */
  async function apiFetch(endpoint, options = {}) {
    const { skipAuthRedirect = false, headers: customHeaders = {}, body, ...rest } = options;

    const url = endpoint.startsWith('http')
      ? endpoint
      : `${API_BASE}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

    const headers = { ...customHeaders };
    const token = localStorage.getItem(TOKEN_KEY);

    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    let finalBody = body;
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

    if (!isFormData && body !== undefined && body !== null && typeof body === 'object') {
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      finalBody = JSON.stringify(body);
    }

    const response = await fetch(url, {
      ...rest,
      headers,
      body: finalBody,
    });

    const contentType = response.headers.get('content-type') || '';
    let data = null;

    if (response.status !== 204) {
      if (contentType.includes('application/json')) {
        data = await response.json().catch(() => null);
      } else {
        const text = await response.text().catch(() => '');
        data = text ? { message: text } : null;
      }
    }

    if (!response.ok) {
      const isAuthRoute = endpoint.startsWith('/auth/login') || endpoint.startsWith('/auth/register');

      if (response.status === 401 && !skipAuthRedirect && !isAuthRoute) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        const currentPath = window.location.pathname || '';
        if (!currentPath.endsWith('/login.html') && !currentPath.endsWith('/register.html')) {
          window.location.href = '/login.html';
        }
      }

      const message = (data && (data.error || data.message)) || `Request failed (${response.status})`;
      const err = new Error(message);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  const api = {
    auth: {
      register(payload) {
        return apiFetch('/auth/register', { method: 'POST', body: payload, skipAuthRedirect: true });
      },
      login(payload) {
        return apiFetch('/auth/login', { method: 'POST', body: payload, skipAuthRedirect: true });
      },
      me() {
        return apiFetch('/auth/me', { method: 'GET' });
      },
    },

    users: {
      search(query) {
        const q = encodeURIComponent(query || '');
        return apiFetch(`/users/search?q=${q}`, { method: 'GET' });
      },
      getProfile(username) {
        return apiFetch(`/users/${encodeURIComponent(username)}`, { method: 'GET' });
      },
      updateProfile(formDataOrObj) {
        return apiFetch('/users/profile', { method: 'PUT', body: formDataOrObj });
      },
      updatePrivacy(is_private) {
        return apiFetch('/users/privacy', { method: 'PUT', body: { is_private: Boolean(is_private) } });
      },
      deleteAccount(userId) {
        return apiFetch(`/users/${encodeURIComponent(userId)}`, { method: 'DELETE' });
      },
      follow(userId) {
        return apiFetch(`/users/${encodeURIComponent(userId)}/follow`, { method: 'POST' });
      },
      unfollow(userId) {
        return apiFetch(`/users/${encodeURIComponent(userId)}/follow`, { method: 'DELETE' });
      },
      getFollowers(userId) {
        return apiFetch(`/users/${encodeURIComponent(userId)}/followers`, { method: 'GET' });
      },
      getFollowing(userId) {
        return apiFetch(`/users/${encodeURIComponent(userId)}/following`, { method: 'GET' });
      },
    },

    posts: {
      getFeed(feedType = 'following') {
        const feed = encodeURIComponent(feedType);
        return apiFetch(`/posts?feed=${feed}`, { method: 'GET' });
      },
      getByUser(userId) {
        return apiFetch(`/posts/user/${encodeURIComponent(userId)}`, { method: 'GET' });
      },
      getById(postId) {
        return apiFetch(`/posts/${encodeURIComponent(postId)}`, { method: 'GET' });
      },
      create(formDataOrObj) {
        return apiFetch('/posts', { method: 'POST', body: formDataOrObj });
      },
      update(postId, content) {
        return apiFetch(`/posts/${encodeURIComponent(postId)}`, {
          method: 'PUT',
          body: { content },
        });
      },
      delete(postId) {
        return apiFetch(`/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
      },
      toggleLike(postId) {
        return apiFetch(`/posts/${encodeURIComponent(postId)}/like`, { method: 'POST' });
      },
    },

    comments: {
      getByPost(postId) {
        return apiFetch(`/comments/post/${encodeURIComponent(postId)}`, { method: 'GET' });
      },
      create(postId, comment_text) {
        return apiFetch(`/comments/post/${encodeURIComponent(postId)}`, {
          method: 'POST',
          body: { comment_text },
        });
      },
      delete(commentId) {
        return apiFetch(`/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
      },
    },

    notifications: {
      list() {
        return apiFetch('/notifications', { method: 'GET', skipAuthRedirect: true });
      },
    },

    messages: {
      getContacts() {
        return apiFetch('/messages/contacts', { method: 'GET' });
      },
      getConversation(userId) {
        return apiFetch(`/messages/${encodeURIComponent(userId)}`, { method: 'GET' });
      },
      send(userId, message_text) {
        return apiFetch(`/messages/${encodeURIComponent(userId)}`, {
          method: 'POST',
          body: { message_text },
        });
      },
    },
  };

  global.API_BASE = API_BASE;
  global.apiFetch = apiFetch;
  global.api = api;
})(window);
