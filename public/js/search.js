/**
 * ConnectHub Search Page Script
 */
(function () {
  'use strict';

  if (typeof requireAuth === 'function' && !requireAuth('/login.html')) {
    return;
  }

  const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  let debounceTimer = null;

  document.addEventListener('DOMContentLoaded', () => {
    renderShell('search');

    const form = document.getElementById('search-form');
    const input = document.getElementById('search-input');

    renderInitialPrompt();

    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get('q');
    if (initialQuery && initialQuery.trim()) {
      input.value = initialQuery.trim();
      performSearch(initialQuery.trim());
    }

    input.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      const q = input.value.trim();
      if (!q) {
        renderInitialPrompt();
        return;
      }
      debounceTimer = setTimeout(() => {
        performSearch(q);
      }, 300);
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      clearTimeout(debounceTimer);
      const q = input.value.trim();
      if (!q) {
        renderInitialPrompt();
        return;
      }
      performSearch(q);
    });
  });

  function renderInitialPrompt() {
    const container = document.getElementById('search-results');
    container.innerHTML = `
      <div class="empty-state">
        <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <h3 class="empty-state-title">Find people on CircleNet</h3>
        <p class="empty-state-text" style="margin-bottom:0;">
          Type a username or full name above to discover accounts and follow them.
        </p>
      </div>
    `;
  }

  async function performSearch(query) {
    const container = document.getElementById('search-results');
    container.innerHTML = renderSpinner('Searching...');

    try {
      const res = await api.users.search(query);
      const users = (res && res.users) || [];
      renderResults(users, query);
    } catch (err) {
      container.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-state-title">Search failed</h3>
          <p class="empty-state-text" style="margin-bottom:0;">${escapeHtml(err.message || 'Please try again.')}</p>
        </div>
      `;
    }
  }

  function renderResults(users, query) {
    const container = document.getElementById('search-results');

    if (users.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-state-title">No users found</h3>
          <p class="empty-state-text" style="margin-bottom:0;">
            No accounts matched "${escapeHtml(query)}". Try another name or username.
          </p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="user-list">
        ${users
        .map((u) => {
          const isSelf = currentUser && Number(currentUser.user_id) === Number(u.user_id);
          const profileHref = `/profile.html?username=${encodeURIComponent(u.username)}`;
          return `
              <div class="card user-card">
                <a href="${profileHref}" class="user-card-left">
                  <img
                    src="${escapeHtml(getAvatarUrl(u.profile_picture, u.username))}"
                    alt="${escapeHtml(u.username)}"
                    class="avatar avatar-md"
                  >
                  <div class="user-card-info">
                    <div class="user-card-name">@${escapeHtml(u.username)}</div>
                    <div class="user-card-sub">${escapeHtml(u.full_name || '')}</div>
                    ${u.bio
              ? `<div class="user-card-sub" style="margin-top:2px;color:var(--text-secondary);">${escapeHtml(u.bio)}</div>`
              : ''
            }
                  </div>
                </a>
                ${isSelf
              ? `<a href="${profileHref}" class="btn btn-secondary btn-sm">View Profile</a>`
              : `<button
                        type="button"
                        class="btn ${u.is_following ? 'btn-secondary' : 'btn-primary'} btn-sm"
                        data-follow-user="${u.user_id}"
                        data-following="${Boolean(u.is_following)}"
                      >
                        ${u.is_following ? 'Following' : 'Follow'}
                      </button>`
            }
              </div>
            `;
        })
        .join('')}
      </div>
    `;

    container.querySelectorAll('[data-follow-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const userId = Number(btn.dataset.followUser);
        const isFollowing = btn.dataset.following === 'true';
        btn.disabled = true;

        try {
          const res = isFollowing
            ? await api.users.unfollow(userId)
            : await api.users.follow(userId);
          const nextState = Boolean(res.following);
          btn.dataset.following = String(nextState);
          btn.textContent = nextState ? 'Following' : 'Follow';
          btn.className = `btn ${nextState ? 'btn-secondary' : 'btn-primary'} btn-sm`;
        } catch (err) {
          showToast(err.message || 'Could not update follow status.', 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }
})();
