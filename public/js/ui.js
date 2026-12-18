/**
 * ConnectHub Shared UI System
 * Theme management, toasts, loading helpers, logout modal, shell navigation,
 * notifications polling, HTML escaping, relative time, and SVG avatar fallback.
 */
(function (global) {
  'use strict';

  const THEME_KEY = 'connecthub_theme';
  const LAST_SEEN_NOTIF_KEY = 'connecthub_last_seen_notif';
  let notificationPollTimer = null;
  let chatUnreadPollTimer = null;
  let cachedNotifications = [];

  /* ------------------------------------------------------------------------
     Theme Management
     ------------------------------------------------------------------------ */

  /**
   * Initializes theme from localStorage or system preference.
   * @returns {'light' | 'dark'}
   */
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark =
      global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    updateThemeIcons(theme);
    return theme;
  }

  /**
   * Toggles between light and dark theme and persists to localStorage.
   * @returns {'light' | 'dark'}
   */
  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(THEME_KEY, next);
    updateThemeIcons(next);
    return next;
  }

  function updateThemeIcons(theme) {
    const label = theme === 'dark' ? 'Light mode' : 'Dark mode';
    document.querySelectorAll('[data-theme-label]').forEach((el) => {
      el.textContent = label;
    });
    document.querySelectorAll('[data-theme-icon]').forEach((el) => {
      el.innerHTML = theme === 'dark' ? ICONS.sun : ICONS.moon;
    });
  }

  /* ------------------------------------------------------------------------
     Utilities: escapeHtml, timeAgo, getAvatarUrl
     ------------------------------------------------------------------------ */

  /**
   * Escapes HTML special characters to prevent XSS.
   * @param {unknown} value
   * @returns {string}
   */
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Formats a date/timestamp into a concise relative string (e.g. "5m ago").
   * @param {string | number | Date} dateInput
   * @returns {string}
   */
  function timeAgo(dateInput) {
    if (!dateInput) return '';
    const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    const ts = date.getTime();
    if (Number.isNaN(ts)) return '';

    const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (seconds < 45) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return `${weeks}w ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /**
   * Returns a valid avatar URL or a deterministic SVG data URI fallback.
   * @param {string | null | undefined} path
   * @param {string} [username='User']
   * @returns {string}
   */
  function getAvatarUrl(path, username = 'User') {
    if (path && typeof path === 'string' && path.trim()) {
      const trimmed = path.trim();
      if (
        trimmed.startsWith('http://') ||
        trimmed.startsWith('https://') ||
        trimmed.startsWith('data:') ||
        trimmed.startsWith('/')
      ) {
        return trimmed;
      }
      return `/${trimmed}`;
    }

    const name = String(username || 'U').trim();
    const initial = escapeHtml((name[0] || 'U').toUpperCase());
    const palette = ['#4f46e5', '#7c3aed', '#db2777', '#0284c7', '#059669', '#d97706'];
    let hash = 0;
    for (let i = 0; i < name.length; i += 1) {
      hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    }
    const bg = palette[hash % palette.length];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="60" fill="${bg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Inter,system-ui,sans-serif" font-size="52" font-weight="700">${initial}</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  /* ------------------------------------------------------------------------
     Toast Notifications & Loading Helpers
     ------------------------------------------------------------------------ */

  function ensureToastContainer() {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      container.setAttribute('aria-live', 'polite');
      document.body.appendChild(container);
    }
    return container;
  }

  /**
   * Displays a temporary toast notification.
   * @param {string} message
   * @param {'info' | 'success' | 'error'} [type='info']
   * @param {number} [duration=3500]
   */
  function showToast(message, type = 'info', duration = 3500) {
    const container = ensureToastContainer();
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'opacity 180ms ease, transform 180ms ease';
      setTimeout(() => toast.remove(), 200);
    }, duration);
  }

  /**
   * Returns HTML for a centered loading spinner block.
   * @param {string} [label='Loading...']
   * @returns {string}
   */
  function renderSpinner(label = 'Loading...') {
    return `<div class="spinner-wrap"><div class="spinner" aria-hidden="true"></div><span>${escapeHtml(label)}</span></div>`;
  }

  /**
   * Toggles loading state on a button element, preserving original label.
   * @param {HTMLButtonElement | null} button
   * @param {boolean} isLoading
   * @param {string} [loadingText='Please wait...']
   */
  function setButtonLoading(button, isLoading, loadingText = 'Please wait...') {
    if (!button) return;
    if (isLoading) {
      if (!button.dataset.originalHtml) {
        button.dataset.originalHtml = button.innerHTML;
      }
      button.disabled = true;
      button.innerHTML = `<span class="spinner spinner-sm" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`;
    } else {
      button.disabled = false;
      if (button.dataset.originalHtml) {
        button.innerHTML = button.dataset.originalHtml;
        delete button.dataset.originalHtml;
      }
    }
  }

  /* ------------------------------------------------------------------------
     Logout Confirmation Modal
     ------------------------------------------------------------------------ */

  /**
   * Opens a confirmation modal for logging out; clears auth and redirects on confirm.
   */
  function confirmLogout() {
    const existing = document.getElementById('logout-confirm-modal');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'logout-confirm-modal';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="logout-modal-title">
        <div class="modal-header">
          <h3 id="logout-modal-title" class="modal-title">Log out of CircleNet?</h3>
          <button type="button" class="icon-btn" data-close-modal aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <p style="margin:0;color:var(--text-secondary);">You can sign back in anytime with your username or email.</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="button" class="btn btn-danger" id="confirm-logout-btn">Log out</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-close-modal]')) {
        backdrop.remove();
      }
    });

    backdrop.querySelector('#confirm-logout-btn').addEventListener('click', () => {
      if (notificationPollTimer) {
        clearInterval(notificationPollTimer);
        notificationPollTimer = null;
      }
      if (chatUnreadPollTimer) {
        clearInterval(chatUnreadPollTimer);
        chatUnreadPollTimer = null;
      }

      const activeUser = typeof global.getCurrentUser === 'function' ? global.getCurrentUser() : null;
      if (activeUser && activeUser.user_id && typeof global.removeSavedAccount === 'function') {
        const result = global.removeSavedAccount(activeUser.user_id);
        if (result && result.switchedTo) {
          window.location.href = '/index.html';
          return;
        }
        window.location.href = '/login.html';
        return;
      }

      if (typeof global.clearAuth === 'function') {
        global.clearAuth();
      } else {
        localStorage.removeItem('connecthub_token');
        localStorage.removeItem('connecthub_user');
      }
      window.location.href = '/login.html';
    });

    document.body.appendChild(backdrop);
  }

  /* ------------------------------------------------------------------------
     Shared Navigation Shell & Notifications
     ------------------------------------------------------------------------ */

  const ICONS = {
    logo: '<img src="/images/circlenet-logo.jpg" alt="CircleNet" class="brand-logo-img" />',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V9.5z"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>',
    profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  };

  const PAGE_TITLES = {
    home: 'Home Feed',
    feed: 'Home Feed',
    chat: 'Chat',
    search: 'Search People',
    profile: 'Profile',
    settings: 'Settings',
  };

  /**
   * Renders the shared navigation shell (left sidebar, topbar, mobile bottom nav,
   * theme toggle, and notifications dropdown with 25s polling).
   * Preserves existing #main-content inside #app-shell.
   *
   * @param {'home' | 'feed' | 'search' | 'profile'} [activePage='home']
   */
  function renderShell(activePage = 'home') {
    const shell = document.getElementById('app-shell');
    if (!shell) return;

    const currentUser = typeof global.getCurrentUser === 'function' ? global.getCurrentUser() : null;
    const isLoggedIn = Boolean(typeof global.getToken === 'function' ? global.getToken() : localStorage.getItem('connecthub_token'));
    const theme = initTheme();
    const themeIcon = theme === 'dark' ? ICONS.sun : ICONS.moon;
    const themeLabel = theme === 'dark' ? 'Light mode' : 'Dark mode';

    const profileHref = currentUser && currentUser.username
      ? `/profile.html?username=${encodeURIComponent(currentUser.username)}`
      : '/profile.html';

    const isHome = activePage === 'home' || activePage === 'feed';
    const isSearch = activePage === 'search';
    const isSettings = activePage === 'settings';
    const showAccountSwitcher = isLoggedIn && (activePage === 'chat' || activePage === 'profile') && currentUser;
    const pageTitle = PAGE_TITLES[activePage] || 'CircleNet';

    shell.classList.toggle('page-search', isSearch);
    shell.classList.toggle('page-settings', isSettings);

    // Remove previously injected shell chrome if re-rendered
    shell.querySelectorAll('.sidebar, .topbar, .bottom-nav').forEach((el) => el.remove());

    const sidebar = document.createElement('aside');
    sidebar.className = 'sidebar';
    sidebar.innerHTML = `
      ${isHome
        ? `<a href="/index.html" class="sidebar-brand">
              <span class="brand-logo">${ICONS.logo}</span>
              <span class="brand-name">CircleNet</span>
            </a>`
        : ''
      }
      <nav class="sidebar-nav" aria-label="Primary">
        <a href="/index.html" class="nav-item ${activePage === 'home' || activePage === 'feed' ? 'active' : ''}">
          ${ICONS.home}
          <span class="nav-label">Home</span>
        </a>
        <a href="/chat.html" class="nav-item ${activePage === 'chat' ? 'active' : ''}">
          <span class="nav-icon-wrap">
            ${ICONS.chat}
            <span class="badge-count hidden" data-chat-unread-badge>0</span>
          </span>
          <span class="nav-label">Chat</span>
        </a>
        <a href="/search.html" class="nav-item ${activePage === 'search' ? 'active' : ''}">
          ${ICONS.search}
          <span class="nav-label">Search</span>
        </a>
        <a href="${profileHref}" class="nav-item ${activePage === 'profile' ? 'active' : ''}">
          ${ICONS.profile}
          <span class="nav-label">Profile</span>
        </a>
      </nav>
      <div class="sidebar-footer">
        ${currentUser
        ? `<a href="${profileHref}" class="sidebar-user">
                <img src="${escapeHtml(getAvatarUrl(currentUser.profile_picture, currentUser.username))}" alt="${escapeHtml(currentUser.username)}" class="avatar avatar-sm">
                <div class="sidebar-user-meta">
                  <div class="sidebar-user-name">${escapeHtml(currentUser.full_name || currentUser.username)}</div>
                  <div class="sidebar-user-handle">@${escapeHtml(currentUser.username)}</div>
                </div>
              </a>`
        : `<a href="/login.html" class="nav-item">${ICONS.profile}<span class="nav-label">Sign in</span></a>`
      }
      </div>
    `;

    const topbar = document.createElement('header');
    topbar.className = 'topbar';
    topbar.innerHTML = `
      ${isHome
        ? `<center><a href="/index.html" class="topbar-mobile-brand">
              <span class="brand-logo" style="width:30px;height:30px;">${ICONS.logo}</span>
              <span class="brand-name">CircleNet</span>
            </a></center>`
        : ''
      }
      ${showAccountSwitcher
        ? `<div class="topbar-switcher" id="topbar-account-switcher">
              <button
                type="button"
                class="topbar-switcher-btn"
                id="topbar-switcher-btn"
                aria-haspopup="listbox"
                aria-expanded="false"
              >
                <span class="topbar-switcher-name">@${escapeHtml(currentUser.username)}</span>
                <svg class="topbar-switcher-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </button>
              <div class="topbar-switcher-menu hidden" id="topbar-switcher-menu" role="listbox" aria-label="Switch account"></div>
            </div>`
        : `<div class="topbar-title">${escapeHtml(pageTitle)}</div>`
      }
      <div class="topbar-actions">
        ${isLoggedIn && isHome
        ? `<button type="button" class="icon-btn" id="notifications-toggle-btn" aria-label="Notifications" aria-expanded="false">
                ${ICONS.bell}
                <span class="badge-count hidden" id="notifications-badge">0</span>
              </button>
              <div class="notifications-panel hidden" id="notifications-panel" role="region" aria-label="Notifications">
                <div class="notifications-header">
                  <span>Notifications</span>
                  <button type="button" class="btn btn-ghost btn-sm" id="notifications-mark-read-btn">Mark all read</button>
                </div>
                <div class="notifications-list" id="notifications-list">
                  ${renderSpinner('Loading notifications...')}
                </div>
              </div>`
        : ''
      }
        ${isLoggedIn && activePage === 'profile'
        ? `<a href="/settings.html" class="icon-btn" aria-label="Settings" title="Settings">
                ${ICONS.settings}
              </a>`
        : ''
      }
      </div>
    `;

    const bottomNav = document.createElement('nav');
    bottomNav.className = 'bottom-nav';
    bottomNav.setAttribute('aria-label', 'Mobile Navigation');
    bottomNav.innerHTML = `
      <a href="/index.html" class="bottom-nav-item ${activePage === 'home' || activePage === 'feed' ? 'active' : ''}">
        ${ICONS.home}
        <span>Home</span>
      </a>
      <a href="/chat.html" class="bottom-nav-item ${activePage === 'chat' ? 'active' : ''}">
        <span class="nav-icon-wrap">
          ${ICONS.chat}
          <span class="badge-count hidden" data-chat-unread-badge>0</span>
        </span>
        <span>Chat</span>
      </a>
      <a href="/search.html" class="bottom-nav-item ${activePage === 'search' ? 'active' : ''}">
        ${ICONS.search}
        <span>Search</span>
      </a>
      <a href="${profileHref}" class="bottom-nav-item ${activePage === 'profile' ? 'active' : ''}">
        ${ICONS.profile}
        <span>Profile</span>
      </a>
    `;

    shell.prepend(topbar);
    shell.prepend(sidebar);
    shell.appendChild(bottomNav);

    // Wire events
    shell.querySelectorAll('[data-toggle-theme]').forEach((btn) => {
      btn.addEventListener('click', toggleTheme);
    });
    shell.querySelectorAll('[data-logout-trigger]').forEach((btn) => {
      btn.addEventListener('click', confirmLogout);
    });

    if (showAccountSwitcher) {
      setupTopbarAccountSwitcher(activePage, currentUser);
    }

    if (isLoggedIn && isHome) {
      setupNotificationsPanel();
    } else if (notificationPollTimer) {
      clearInterval(notificationPollTimer);
      notificationPollTimer = null;
    }

    if (isLoggedIn) {
      setupChatUnreadBadge();
    } else if (chatUnreadPollTimer) {
      clearInterval(chatUnreadPollTimer);
      chatUnreadPollTimer = null;
    }
  }

  function setupTopbarAccountSwitcher(activePage, currentUser) {
    const wrapper = document.getElementById('topbar-account-switcher');
    const toggleBtn = document.getElementById('topbar-switcher-btn');
    const menuEl = document.getElementById('topbar-switcher-menu');
    if (!wrapper || !toggleBtn || !menuEl) return;

    function renderMenu() {
      const saved = typeof global.getSavedAccounts === 'function' ? global.getSavedAccounts() : [];
      const currentId = Number(currentUser.user_id);
      const others = saved.filter((a) => a && a.user && Number(a.user.user_id) !== currentId);

      const itemsHtml = others
        .map((entry) => {
          const u = entry.user;
          return `
            <button
              type="button"
              class="topbar-switcher-item"
              role="option"
              data-switch-user-id="${escapeHtml(u.user_id)}"
              data-switch-username="${escapeHtml(u.username || '')}"
            >
              <img
                src="${escapeHtml(getAvatarUrl(u.profile_picture, u.username))}"
                alt="${escapeHtml(u.username)}"
                class="avatar avatar-sm"
              />
              <div class="topbar-switcher-item-meta">
                <div class="topbar-switcher-item-name">${escapeHtml(u.full_name || u.username)}</div>
                <div class="topbar-switcher-item-handle">@${escapeHtml(u.username)}</div>
              </div>
            </button>
          `;
        })
        .join('');

      menuEl.innerHTML = `
        ${others.length > 0
          ? itemsHtml
          : `<div class="topbar-switcher-empty">No other saved accounts.</div>`
        }
        <a href="/login.html?addAccount=1" class="topbar-switcher-add">+ Add existing account</a>
        <a href="/register.html?addAccount=1" class="topbar-switcher-add" style="border-top:none;margin-top:0;">+ Create new account</a>
      `;
    }

    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = menuEl.classList.contains('hidden');
      if (willOpen) {
        renderMenu();
      }
      menuEl.classList.toggle('hidden', !willOpen);
      toggleBtn.setAttribute('aria-expanded', String(willOpen));
      wrapper.classList.toggle('open', willOpen);
    });

    menuEl.addEventListener('click', (e) => {
      const item = e.target.closest('[data-switch-user-id]');
      if (!item) return;
      const targetId = item.dataset.switchUserId;
      const targetUsername = item.dataset.switchUsername;
      if (typeof global.switchAccount === 'function' && global.switchAccount(targetId)) {
        if (activePage === 'profile' && targetUsername) {
          window.location.href = `/profile.html?username=${encodeURIComponent(targetUsername)}`;
        } else {
          window.location.href = '/chat.html';
        }
      }
    });

    document.addEventListener('click', (e) => {
      if (!menuEl.classList.contains('hidden') && !wrapper.contains(e.target)) {
        menuEl.classList.add('hidden');
        toggleBtn.setAttribute('aria-expanded', 'false');
        wrapper.classList.remove('open');
      }
    });
  }

  function getLastSeenNotifTime() {
    const raw = localStorage.getItem(LAST_SEEN_NOTIF_KEY);
    if (!raw) return 0;
    const num = Number(raw);
    if (!Number.isNaN(num) && num > 0) return num;
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  function markNotificationsSeen() {
    localStorage.setItem(LAST_SEEN_NOTIF_KEY, String(Date.now()));
    updateNotificationBadge(cachedNotifications);
    renderNotificationsList(cachedNotifications);
  }

  function updateNotificationBadge(items) {
    const badge = document.getElementById('notifications-badge');
    if (!badge) return;
    const lastSeen = getLastSeenNotifTime();
    const unreadCount = items.filter((n) => {
      const t = Date.parse(n.created_at);
      return !Number.isNaN(t) && t > lastSeen;
    }).length;

    if (unreadCount > 0) {
      badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function formatNotificationText(item) {
    const actor = item.actor || {};
    const username = escapeHtml(actor.username || 'Someone');
    if (item.type === 'like') {
      return `<strong>@${username}</strong> liked your post`;
    }
    if (item.type === 'comment') {
      const snippet = item.comment_text ? `: "${escapeHtml(item.comment_text.slice(0, 60))}"` : '';
      return `<strong>@${username}</strong> commented on your post${snippet}`;
    }
    if (item.type === 'follow') {
      return `<strong>@${username}</strong> started following you`;
    }
    return `<strong>@${username}</strong> interacted with you`;
  }

  function renderNotificationsList(items) {
    const listEl = document.getElementById('notifications-list');
    if (!listEl) return;

    if (!items || items.length === 0) {
      listEl.innerHTML = `<div style="padding:28px 16px;text-align:center;color:var(--text-muted);font-size:0.88rem;">No notifications yet.</div>`;
      return;
    }

    const lastSeen = getLastSeenNotifTime();
    listEl.innerHTML = items
      .map((item) => {
        const actor = item.actor || {};
        const isUnread = Date.parse(item.created_at) > lastSeen;
        const href = actor.username
          ? `/profile.html?username=${encodeURIComponent(actor.username)}`
          : '/index.html';
        return `
          <a href="${href}" class="notification-item ${isUnread ? 'unread' : ''}">
            <img src="${escapeHtml(getAvatarUrl(actor.profile_picture, actor.username))}" alt="${escapeHtml(actor.username || 'user')}" class="avatar avatar-sm">
            <div class="notification-body">
              <div>${formatNotificationText(item)}</div>
              <div class="notification-time">${escapeHtml(timeAgo(item.created_at))}</div>
            </div>
          </a>
        `;
      })
      .join('');
  }

  async function fetchNotifications() {
    if (!global.api || !global.api.notifications) return;
    try {
      const res = await global.api.notifications.list();
      const items = Array.isArray(res) ? res : (res && res.notifications) || [];
      cachedNotifications = items;
      updateNotificationBadge(items);
      const panel = document.getElementById('notifications-panel');
      if (panel && !panel.classList.contains('hidden')) {
        renderNotificationsList(items);
      }
    } catch {
      // Silent fail on background polling
    }
  }

  async function fetchChatUnreadCount() {
    if (!global.api || !global.api.messages || document.hidden) return;
    try {
      const res = await global.api.messages.getContacts();
      const contacts = (res && res.contacts) || [];
      const totalUnread = contacts.reduce((sum, c) => sum + Number(c.unread_count || 0), 0);
      document.querySelectorAll('[data-chat-unread-badge]').forEach((badge) => {
        if (totalUnread > 0) {
          badge.textContent = totalUnread > 99 ? '99+' : String(totalUnread);
          badge.classList.remove('hidden');
        } else {
          badge.classList.add('hidden');
        }
      });
    } catch {
      // Silent fail on background polling
    }
  }

  function setupChatUnreadBadge() {
    fetchChatUnreadCount();
    if (chatUnreadPollTimer) clearInterval(chatUnreadPollTimer);
    chatUnreadPollTimer = setInterval(fetchChatUnreadCount, 10000);
  }

  function setupNotificationsPanel() {
    const toggleBtn = document.getElementById('notifications-toggle-btn');
    const panel = document.getElementById('notifications-panel');
    const markReadBtn = document.getElementById('notifications-mark-read-btn');
    if (!toggleBtn || !panel) return;

    toggleBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const willOpen = panel.classList.contains('hidden');
      panel.classList.toggle('hidden', !willOpen);
      toggleBtn.setAttribute('aria-expanded', String(willOpen));

      if (willOpen) {
        await fetchNotifications();
        renderNotificationsList(cachedNotifications);
        markNotificationsSeen();
      }
    });

    if (markReadBtn) {
      markReadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        markNotificationsSeen();
      });
    }

    document.addEventListener('click', (e) => {
      if (!panel.classList.contains('hidden') && !panel.contains(e.target) && !toggleBtn.contains(e.target)) {
        panel.classList.add('hidden');
        toggleBtn.setAttribute('aria-expanded', 'false');
      }
    });

    fetchNotifications();
    if (notificationPollTimer) clearInterval(notificationPollTimer);
    notificationPollTimer = setInterval(fetchNotifications, 25000);
  }

  // Initialize theme immediately on script load to avoid flash
  initTheme();

  const UI = {
    initTheme,
    toggleTheme,
    showToast,
    renderSpinner,
    setButtonLoading,
    confirmLogout,
    renderShell,
    escapeHtml,
    timeAgo,
    getAvatarUrl,
  };

  global.UI = UI;
  global.initTheme = initTheme;
  global.toggleTheme = toggleTheme;
  global.showToast = showToast;
  global.renderSpinner = renderSpinner;
  global.setButtonLoading = setButtonLoading;
  global.confirmLogout = confirmLogout;
  global.renderShell = renderShell;
  global.escapeHtml = escapeHtml;
  global.timeAgo = timeAgo;
  global.getAvatarUrl = getAvatarUrl;
})(window);
