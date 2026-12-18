/**
 * ConnectHub Profile Page Script
 */
(function () {
  'use strict';

  if (typeof requireAuth === 'function' && !requireAuth('/login.html')) {
    return;
  }

  let currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  let profileUser = null;
  let userPosts = [];

  const ICONS = {
    heart: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
    heartFilled: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
    comment: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  };

  document.addEventListener('DOMContentLoaded', async () => {
    renderShell('profile');
    initEditProfileModal();
    initFollowListModal();
    initPostDetailModal();

    const params = new URLSearchParams(window.location.search);
    const targetUsername = params.get('username') || (currentUser && currentUser.username);

    if (!targetUsername) {
      window.location.href = '/login.html';
      return;
    }

    await loadProfile(targetUsername);
  });

  async function loadProfile(username) {
    const headerEl = document.getElementById('profile-header-container');
    const postsEl = document.getElementById('profile-posts-container');
    headerEl.innerHTML = renderSpinner('Loading profile...');
    postsEl.innerHTML = '';

    try {
      const res = await api.users.getProfile(username);
      profileUser = res.user;
      document.title = `@${profileUser.username} — ConnectHub`;
      renderProfileHeader();

      postsEl.innerHTML = renderSpinner('Loading posts...');
      const postsRes = await api.posts.getByUser(profileUser.user_id);
      userPosts = (postsRes && postsRes.posts) || [];
      renderPostGrid();
    } catch (err) {
      headerEl.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-state-title">Profile not found</h3>
          <p class="empty-state-text">${escapeHtml(err.message || 'This user could not be loaded.')}</p>
          <a href="/index.html" class="btn btn-primary btn-sm">Back to Home</a>
        </div>
      `;
    }
  }

  function renderProfileHeader() {
    const headerEl = document.getElementById('profile-header-container');
    const u = profileUser;
    const isOwn = Boolean(u.is_own_profile || (currentUser && Number(currentUser.user_id) === Number(u.user_id)));

    headerEl.innerHTML = `
      <div class="card profile-header-card">
        <div class="profile-header-inner">
          <img
            src="${escapeHtml(getAvatarUrl(u.profile_picture, u.username))}"
            alt="${escapeHtml(u.username)}"
            class="avatar avatar-xl"
          >
          <div class="profile-info">
            <div class="profile-top-row">
              <h1 class="profile-username">@${escapeHtml(u.username)}</h1>
              ${
                isOwn
                  ? `<button type="button" id="open-edit-profile-btn" class="btn btn-secondary btn-sm">Edit Profile</button>`
                  : `<button
                      type="button"
                      id="profile-follow-btn"
                      class="btn ${u.is_following ? 'btn-secondary' : 'btn-primary'} btn-sm"
                    >
                      ${u.is_following ? 'Following' : 'Follow'}
                    </button>
                    <a
                      href="/chat.html?user=${encodeURIComponent(u.user_id)}"
                      id="profile-message-btn"
                      class="btn btn-secondary btn-sm ${u.is_following && u.follows_me ? '' : 'hidden'}"
                    >
                      Message
                    </a>`
              }
            </div>

            <div class="profile-stats">
              <span class="profile-stat"><strong>${Number(u.posts_count || 0)}</strong> posts</span>
              <button type="button" class="profile-stat-btn" id="view-followers-btn">
                <strong id="profile-followers-count">${Number(u.followers_count || 0)}</strong> followers
              </button>
              <button type="button" class="profile-stat-btn" id="view-following-btn">
                <strong>${Number(u.following_count || 0)}</strong> following
              </button>
            </div>

            <div class="profile-fullname">${escapeHtml(u.full_name || '')}</div>
            ${u.bio ? `<div class="profile-bio">${escapeHtml(u.bio)}</div>` : ''}
          </div>
        </div>
      </div>
    `;

    const editBtn = document.getElementById('open-edit-profile-btn');
    if (editBtn) {
      editBtn.addEventListener('click', openEditProfileModal);
    }

    const followBtn = document.getElementById('profile-follow-btn');
    if (followBtn) {
      followBtn.addEventListener('click', handleToggleProfileFollow);
    }

    const followersBtn = document.getElementById('view-followers-btn');
    if (followersBtn) {
      followersBtn.addEventListener('click', () => openFollowListModal('followers'));
    }

    const followingBtn = document.getElementById('view-following-btn');
    if (followingBtn) {
      followingBtn.addEventListener('click', () => openFollowListModal('following'));
    }
  }

  async function handleToggleProfileFollow() {
    const btn = document.getElementById('profile-follow-btn');
    if (!btn || !profileUser) return;

    const wasFollowing = Boolean(profileUser.is_following);
    btn.disabled = true;

    try {
      const res = wasFollowing
        ? await api.users.unfollow(profileUser.user_id)
        : await api.users.follow(profileUser.user_id);

      profileUser.is_following = Boolean(res.following);
      profileUser.followers_count = Number(res.followers_count);

      btn.textContent = profileUser.is_following ? 'Following' : 'Follow';
      btn.className = `btn ${profileUser.is_following ? 'btn-secondary' : 'btn-primary'} btn-sm`;
      const countEl = document.getElementById('profile-followers-count');
      if (countEl) {
        countEl.textContent = String(profileUser.followers_count);
      }
      const messageBtn = document.getElementById('profile-message-btn');
      if (messageBtn) {
        const isMutual = Boolean(profileUser.is_following && profileUser.follows_me);
        messageBtn.classList.toggle('hidden', !isMutual);
      }
    } catch (err) {
      showToast(err.message || 'Action failed.', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function renderPostGrid() {
    const postsEl = document.getElementById('profile-posts-container');

    const isPrivateBlocked =
      profileUser &&
      profileUser.is_private &&
      !profileUser.is_own_profile &&
      !(profileUser.is_following && profileUser.follows_me);

    if (isPrivateBlocked) {
      postsEl.innerHTML = `
        <div class="empty-state">
          <div style="margin-bottom:10px;color:var(--text-muted);">
            <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
            </svg>
          </div>
          <h3 class="empty-state-title">This account is private</h3>
          <p class="empty-state-text">Follow each other to see @${escapeHtml(profileUser.username)}'s posts.</p>
        </div>
      `;
      return;
    }

    if (!userPosts || userPosts.length === 0) {
      postsEl.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-state-title">No posts yet</h3>
          <p class="empty-state-text">When @${escapeHtml(profileUser.username)} shares posts, they will appear here.</p>
        </div>
      `;
      return;
    }

    postsEl.innerHTML = `
      <div class="profile-grid">
        ${userPosts
          .map(
            (post) => `
          <div class="profile-grid-item" data-open-post="${post.post_id}" tabindex="0" role="button" aria-label="View post">
            ${
              post.image
                ? `<img src="${escapeHtml(post.image)}" alt="Post image" loading="lazy">`
                : `<div class="profile-grid-text-tile">${escapeHtml(post.content.slice(0, 140))}${post.content.length > 140 ? '…' : ''}</div>`
            }
            <div class="profile-grid-overlay">
              <span style="display:inline-flex;align-items:center;gap:6px;">${ICONS.heartFilled} ${Number(post.likes_count || 0)}</span>
              <span style="display:inline-flex;align-items:center;gap:6px;">${ICONS.comment} ${Number(post.comments_count || 0)}</span>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;

    postsEl.querySelectorAll('[data-open-post]').forEach((tile) => {
      const open = () => openPostDetailModal(Number(tile.dataset.openPost));
      tile.addEventListener('click', open);
      tile.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     Edit Profile Modal
     ------------------------------------------------------------------------ */

  let selectedAvatarFile = null;

  function initEditProfileModal() {
    const modal = document.getElementById('edit-profile-modal');
    const form = document.getElementById('edit-profile-form');
    const fileInput = document.getElementById('edit-profile-picture');
    const previewImg = document.getElementById('edit-avatar-preview');
    const saveBtn = document.getElementById('edit-profile-save-btn');

    function closeModal() {
      selectedAvatarFile = null;
      fileInput.value = '';
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }

    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close-edit-profile]')) {
        closeModal();
      }
    });

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        showToast('Avatar image must be 5MB or smaller.', 'error');
        fileInput.value = '';
        return;
      }
      selectedAvatarFile = file;
      const reader = new FileReader();
      reader.onload = (e) => {
        previewImg.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const full_name = document.getElementById('edit-full-name').value.trim();
      const username = document.getElementById('edit-username').value.trim();
      const bio = document.getElementById('edit-bio').value.trim();

      if (!full_name) {
        showToast('Full name is required.', 'error');
        return;
      }
      if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
        showToast('Username must be 3–50 characters (letters, numbers, underscores).', 'error');
        return;
      }

      setButtonLoading(saveBtn, true, 'Saving...');

      try {
        const formData = new FormData();
        formData.append('full_name', full_name);
        formData.append('username', username);
        formData.append('bio', bio);
        if (selectedAvatarFile) {
          formData.append('profile_picture', selectedAvatarFile);
        }

        const res = await api.users.updateProfile(formData);
        if (res && res.user) {
          profileUser = { ...profileUser, ...res.user, is_own_profile: true };
          currentUser = res.user;
          setCurrentUser(res.user);
          renderShell('profile');
          renderProfileHeader();

          const url = new URL(window.location.href);
          url.searchParams.set('username', res.user.username);
          window.history.replaceState({}, '', url.toString());

          showToast('Profile updated!', 'success');
          closeModal();
        }
      } catch (err) {
        showToast(err.message || 'Could not update profile.', 'error');
      } finally {
        setButtonLoading(saveBtn, false);
      }
    });
  }

  function openEditProfileModal() {
    if (!profileUser) return;
    const modal = document.getElementById('edit-profile-modal');
    document.getElementById('edit-avatar-preview').src = getAvatarUrl(
      profileUser.profile_picture,
      profileUser.username
    );
    document.getElementById('edit-full-name').value = profileUser.full_name || '';
    document.getElementById('edit-username').value = profileUser.username || '';
    document.getElementById('edit-bio').value = profileUser.bio || '';

    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
  }

  /* ------------------------------------------------------------------------
     Followers / Following Modal
     ------------------------------------------------------------------------ */

  function initFollowListModal() {
    const modal = document.getElementById('follow-list-modal');
    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close-follow-modal]')) {
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden', 'true');
      }
    });
  }

  async function openFollowListModal(type) {
    if (!profileUser) return;
    const modal = document.getElementById('follow-list-modal');
    const titleEl = document.getElementById('follow-list-title');
    const bodyEl = document.getElementById('follow-list-body');

    titleEl.textContent = type === 'followers' ? 'Followers' : 'Following';
    bodyEl.innerHTML = renderSpinner('Loading...');
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');

    try {
      const res =
        type === 'followers'
          ? await api.users.getFollowers(profileUser.user_id)
          : await api.users.getFollowing(profileUser.user_id);

      const list = (type === 'followers' ? res.followers : res.following) || [];
      if (list.length === 0) {
        bodyEl.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted);">No ${type} yet.</div>`;
        return;
      }

      bodyEl.innerHTML = `
        <div class="user-list">
          ${list
            .map((u) => {
              const isSelf = currentUser && Number(currentUser.user_id) === Number(u.user_id);
              const href = `/profile.html?username=${encodeURIComponent(u.username)}`;
              return `
                <div class="user-card" style="padding:10px 4px;border-bottom:1px solid var(--border-color);">
                  <a href="${href}" class="user-card-left">
                    <img src="${escapeHtml(getAvatarUrl(u.profile_picture, u.username))}" alt="${escapeHtml(u.username)}" class="avatar">
                    <div class="user-card-info">
                      <div class="user-card-name">@${escapeHtml(u.username)}</div>
                      <div class="user-card-sub">${escapeHtml(u.full_name || '')}</div>
                    </div>
                  </a>
                  ${
                    isSelf
                      ? ''
                      : `<button
                          type="button"
                          class="btn ${u.is_following ? 'btn-secondary' : 'btn-primary'} btn-sm"
                          data-modal-follow="${u.user_id}"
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

      bodyEl.querySelectorAll('[data-modal-follow]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const targetId = Number(btn.dataset.modalFollow);
          const isFollowing = btn.dataset.following === 'true';
          btn.disabled = true;
          try {
            const followRes = isFollowing
              ? await api.users.unfollow(targetId)
              : await api.users.follow(targetId);
            const nextState = Boolean(followRes.following);
            btn.dataset.following = String(nextState);
            btn.textContent = nextState ? 'Following' : 'Follow';
            btn.className = `btn ${nextState ? 'btn-secondary' : 'btn-primary'} btn-sm`;
          } catch (err) {
            showToast(err.message || 'Action failed.', 'error');
          } finally {
            btn.disabled = false;
          }
        });
      });
    } catch (err) {
      bodyEl.innerHTML = `<div style="color:var(--danger);padding:16px;">${escapeHtml(err.message || 'Failed to load list.')}</div>`;
    }
  }

  /* ------------------------------------------------------------------------
     Post Detail Modal
     ------------------------------------------------------------------------ */

  function initPostDetailModal() {
    const modal = document.getElementById('post-detail-modal');
    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close-post-detail]')) {
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden', 'true');
      }
    });
  }

  async function openPostDetailModal(postId) {
    const modal = document.getElementById('post-detail-modal');
    const bodyEl = document.getElementById('post-detail-body');
    const titleEl = document.getElementById('post-detail-title');

    titleEl.textContent = `@${profileUser ? profileUser.username : 'Post'}`;
    bodyEl.innerHTML = renderSpinner('Loading post...');
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');

    try {
      const res = await api.posts.getById(postId);
      const post = res.post;
      const comments = res.comments || post.comments || [];
      renderPostDetailBody(post, comments);
    } catch (err) {
      bodyEl.innerHTML = `<div style="color:var(--danger);padding:16px;">${escapeHtml(err.message || 'Could not load post.')}</div>`;
    }
  }

  function renderPostDetailBody(post, comments) {
    const bodyEl = document.getElementById('post-detail-body');
    const profileHref = `/profile.html?username=${encodeURIComponent(post.username)}`;

    bodyEl.innerHTML = `
      <div class="post-header" style="padding:0 0 14px;">
        <div class="post-author">
          <a href="${profileHref}">
            <img src="${escapeHtml(getAvatarUrl(post.profile_picture, post.username))}" alt="${escapeHtml(post.username)}" class="avatar">
          </a>
          <div class="post-author-info">
            <a href="${profileHref}" class="post-author-name">@${escapeHtml(post.username)}</a>
            <div class="post-meta">${escapeHtml(post.full_name || '')} · ${escapeHtml(timeAgo(post.created_at))}</div>
          </div>
        </div>
      </div>

      ${
        post.image
          ? `<div class="post-image-wrap" style="border-radius:var(--radius-md);margin-bottom:14px;">
              <img src="${escapeHtml(post.image)}" alt="Post image">
            </div>`
          : ''
      }

      <div style="font-size:0.98rem;line-height:1.55;white-space:pre-wrap;margin-bottom:14px;">${escapeHtml(post.content)}</div>

      <div class="post-actions" style="padding-bottom:12px;border-bottom:1px solid var(--border-color);">
        <button
          type="button"
          id="detail-like-btn"
          class="post-action-btn ${post.is_liked ? 'liked' : ''}"
          aria-pressed="${Boolean(post.is_liked)}"
        >
          ${post.is_liked ? ICONS.heartFilled : ICONS.heart}
          <span id="detail-likes-count">${Number(post.likes_count || 0)}</span>
        </button>
        <span class="post-action-btn" style="cursor:default;">
          ${ICONS.comment}
          <span id="detail-comments-count">${comments.length}</span>
        </span>
      </div>

      <div class="comments-section" style="border-top:none;">
        <div id="detail-comments-list" style="display:flex;flex-direction:column;gap:10px;">
          ${
            comments.length === 0
              ? '<div data-no-comments style="font-size:0.86rem;color:var(--text-muted);">No comments yet.</div>'
              : comments.map(buildDetailCommentHtml).join('')
          }
        </div>
        <form id="detail-comment-form" class="comment-form" style="margin-top:8px;">
          <input type="text" id="detail-comment-input" class="form-input" placeholder="Write a comment..." maxlength="1000" required>
          <button type="submit" id="detail-comment-submit" class="btn btn-primary btn-sm">Post</button>
        </form>
      </div>
    `;

    document.getElementById('detail-like-btn').addEventListener('click', async () => {
      const likeBtn = document.getElementById('detail-like-btn');
      try {
        const res = await api.posts.toggleLike(post.post_id);
        const liked = Boolean(res.liked);
        const count = Number(res.likes_count || 0);
        likeBtn.classList.toggle('liked', liked);
        likeBtn.setAttribute('aria-pressed', String(liked));
        likeBtn.innerHTML = `${liked ? ICONS.heartFilled : ICONS.heart}<span id="detail-likes-count">${count}</span>`;

        const cached = userPosts.find((p) => Number(p.post_id) === Number(post.post_id));
        if (cached) {
          cached.is_liked = liked;
          cached.likes_count = count;
          renderPostGrid();
        }
      } catch (err) {
        showToast(err.message || 'Failed to update like.', 'error');
      }
    });

    document.getElementById('detail-comment-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('detail-comment-input');
      const submitBtn = document.getElementById('detail-comment-submit');
      const text = input.value.trim();
      if (!text) return;

      setButtonLoading(submitBtn, true, '...');
      try {
        const res = await api.comments.create(post.post_id, text);
        if (res && res.comment) {
          const listEl = document.getElementById('detail-comments-list');
          const emptyHint = listEl.querySelector('[data-no-comments]');
          if (emptyHint) emptyHint.remove();
          listEl.insertAdjacentHTML('beforeend', buildDetailCommentHtml(res.comment));
          input.value = '';

          const countEl = document.getElementById('detail-comments-count');
          countEl.textContent = String(Number(countEl.textContent || 0) + 1);

          const cached = userPosts.find((p) => Number(p.post_id) === Number(post.post_id));
          if (cached) {
            cached.comments_count = Number(cached.comments_count || 0) + 1;
            renderPostGrid();
          }
        }
      } catch (err) {
        showToast(err.message || 'Could not add comment.', 'error');
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });

    bodyEl.onclick = async (e) => {
      const delBtn = e.target.closest('[data-detail-delete-comment]');
      if (!delBtn) return;
      const commentId = Number(delBtn.dataset.detailDeleteComment);
      delBtn.disabled = true;
      try {
        await api.comments.delete(commentId);
        const item = delBtn.closest('.comment-item');
        if (item) item.remove();
        const countEl = document.getElementById('detail-comments-count');
        countEl.textContent = String(Math.max(0, Number(countEl.textContent || 0) - 1));
        const cached = userPosts.find((p) => Number(p.post_id) === Number(post.post_id));
        if (cached) {
          cached.comments_count = Math.max(0, Number(cached.comments_count || 0) - 1);
          renderPostGrid();
        }
        showToast('Comment deleted.', 'info');
      } catch (err) {
        showToast(err.message || 'Could not delete comment.', 'error');
        delBtn.disabled = false;
      }
    };
  }

  function buildDetailCommentHtml(comment) {
    const isOwner = currentUser && Number(comment.user_id) === Number(currentUser.user_id);
    const href = `/profile.html?username=${encodeURIComponent(comment.username)}`;
    return `
      <div class="comment-item" data-comment-id="${comment.comment_id}">
        <a href="${href}">
          <img src="${escapeHtml(getAvatarUrl(comment.profile_picture, comment.username))}" alt="${escapeHtml(comment.username)}" class="avatar avatar-sm">
        </a>
        <div class="comment-bubble">
          <div class="comment-header">
            <a href="${href}" class="comment-author">@${escapeHtml(comment.username)}</a>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="comment-time">${escapeHtml(timeAgo(comment.created_at))}</span>
              ${
                isOwner
                  ? `<button type="button" class="btn-ghost" data-detail-delete-comment="${comment.comment_id}" style="color:var(--danger);font-size:0.75rem;padding:2px 4px;">Delete</button>`
                  : ''
              }
            </div>
          </div>
          <div class="comment-text">${escapeHtml(comment.comment_text)}</div>
        </div>
      </div>
    `;
  }
})();
