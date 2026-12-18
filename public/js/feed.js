/**
 * ConnectHub Home Feed Script
 */
(function () {
  'use strict';

  if (typeof requireAuth === 'function' && !requireAuth('/login.html')) {
    return;
  }

  let currentFeed = 'following';
  let currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  let postsCache = [];
  let editingPostId = null;

  const ICONS = {
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
    heartFilled: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
  };

  document.addEventListener('DOMContentLoaded', async () => {
    renderShell('home');

    // Sync fresh user profile in background
    try {
      const meRes = await api.auth.me();
      if (meRes && meRes.user) {
        currentUser = meRes.user;
        setCurrentUser(meRes.user);
      }
    } catch {
      // Handled by apiFetch or fallback to cached user
    }

    initComposer();
    renderAsideProfile();
    initFeedTabs();
    initEditModal();
    await loadFeed(currentFeed);
  });

  function renderAsideProfile() {
    const card = document.getElementById('aside-profile-card');
    if (!card || !currentUser) return;

    const profileHref = `/profile.html?username=${encodeURIComponent(currentUser.username)}`;
    card.innerHTML = `
      <a href="${profileHref}" style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
        <img src="${escapeHtml(getAvatarUrl(currentUser.profile_picture, currentUser.username))}" alt="${escapeHtml(currentUser.username)}" class="avatar avatar-md">
        <div style="min-width:0;flex:1;">
          <div style="font-weight:700;font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(currentUser.full_name || currentUser.username)}</div>
          <div style="font-size:0.82rem;color:var(--text-muted);">@${escapeHtml(currentUser.username)}</div>
        </div>
      </a>
      <div style="display:flex;justify-content:space-between;font-size:0.82rem;color:var(--text-secondary);border-top:1px solid var(--border-color);padding-top:12px;">
        <span><strong style="color:var(--text-primary);">${Number(currentUser.posts_count || 0)}</strong> posts</span>
        <span><strong style="color:var(--text-primary);">${Number(currentUser.followers_count || 0)}</strong> followers</span>
        <span><strong style="color:var(--text-primary);">${Number(currentUser.following_count || 0)}</strong> following</span>
      </div>
    `;
  }

  function initComposer() {
    const avatarEl = document.getElementById('composer-avatar');
    if (avatarEl && currentUser) {
      avatarEl.src = getAvatarUrl(currentUser.profile_picture, currentUser.username);
    }

    const form = document.getElementById('create-post-form');
    const contentInput = document.getElementById('composer-content');
    const imageInput = document.getElementById('composer-image');
    const previewWrap = document.getElementById('composer-preview');
    const previewImg = document.getElementById('composer-preview-img');
    const removeImgBtn = document.getElementById('composer-remove-img');
    const submitBtn = document.getElementById('composer-submit-btn');

    let selectedFile = null;

    function clearImagePreview() {
      selectedFile = null;
      imageInput.value = '';
      previewImg.src = '';
      previewWrap.classList.add('hidden');
    }

    imageInput.addEventListener('change', () => {
      const file = imageInput.files && imageInput.files[0];
      if (!file) {
        clearImagePreview();
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast('Image must be 5MB or smaller.', 'error');
        clearImagePreview();
        return;
      }
      selectedFile = file;
      const reader = new FileReader();
      reader.onload = (e) => {
        previewImg.src = e.target.result;
        previewWrap.classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });

    removeImgBtn.addEventListener('click', clearImagePreview);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const content = contentInput.value.trim();
      if (!content) {
        showToast('Please write something before posting.', 'error');
        return;
      }

      setButtonLoading(submitBtn, true, 'Posting...');

      try {
        const formData = new FormData();
        formData.append('content', content);
        if (selectedFile) {
          formData.append('image', selectedFile);
        }

        const res = await api.posts.create(formData);
        if (res && res.post) {
          postsCache.unshift(res.post);
          renderFeedPosts(postsCache);
          contentInput.value = '';
          clearImagePreview();
          showToast('Post published!', 'success');
        }
      } catch (err) {
        showToast(err.message || 'Could not create post.', 'error');
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });
  }

  function initFeedTabs() {
    const tabs = document.querySelectorAll('[data-feed-tab]');
    tabs.forEach((tab) => {
      tab.addEventListener('click', async () => {
        const nextFeed = tab.dataset.feedTab;
        if (nextFeed === currentFeed) return;

        currentFeed = nextFeed;
        tabs.forEach((t) => {
          const isActive = t.dataset.feedTab === currentFeed;
          t.classList.toggle('active', isActive);
          t.setAttribute('aria-selected', String(isActive));
        });

        await loadFeed(currentFeed);
      });
    });
  }

  async function loadFeed(feedType) {
    const container = document.getElementById('feed-posts');
    container.innerHTML = renderSpinner('Loading posts...');

    try {
      const res = await api.posts.getFeed(feedType);
      postsCache = (res && res.posts) || [];
      renderFeedPosts(postsCache);
    } catch (err) {
      container.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-state-title">Unable to load feed</h3>
          <p class="empty-state-text">${escapeHtml(err.message || 'Please try again later.')}</p>
          <button type="button" class="btn btn-primary btn-sm" id="retry-feed-btn">Retry</button>
        </div>
      `;
      const retryBtn = document.getElementById('retry-feed-btn');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => loadFeed(currentFeed));
      }
    }
  }

  function renderFeedPosts(posts) {
    const container = document.getElementById('feed-posts');

    if (!posts || posts.length === 0) {
      if (currentFeed === 'following') {
        container.innerHTML = `
          <div class="empty-state">
            <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
            <h3 class="empty-state-title">Your Following feed is empty</h3>
            <p class="empty-state-text">
              Follow people or switch to Explore to see posts from the ConnectHub community.
            </p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" id="switch-explore-btn">Browse Explore</button>
              <a href="/search.html" class="btn btn-secondary btn-sm">Find People</a>
            </div>
          </div>
        `;
        const switchBtn = document.getElementById('switch-explore-btn');
        if (switchBtn) {
          switchBtn.addEventListener('click', () => {
            const exploreTab = document.querySelector('[data-feed-tab="explore"]');
            if (exploreTab) exploreTab.click();
          });
        }
      } else {
        container.innerHTML = `
          <div class="empty-state">
            <h3 class="empty-state-title">No posts yet</h3>
            <p class="empty-state-text">Be the first to share something with the community!</p>
          </div>
        `;
      }
      return;
    }

    container.innerHTML = posts.map(buildPostCardHtml).join('');
  }

  function buildPostCardHtml(post) {
    const isOwner = currentUser && Number(post.user_id) === Number(currentUser.user_id);
    const profileHref = `/profile.html?username=${encodeURIComponent(post.username)}`;
    const avatarUrl = getAvatarUrl(post.profile_picture, post.username);

    return `
      <article class="card post-card" data-post-id="${post.post_id}">
        <div class="post-header">
          <div class="post-author">
            <a href="${profileHref}">
              <img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(post.username)}" class="avatar">
            </a>
            <div class="post-author-info">
              <a href="${profileHref}" class="post-author-name">@${escapeHtml(post.username)}</a>
              <div class="post-meta">${escapeHtml(post.full_name || '')} · ${escapeHtml(timeAgo(post.created_at))}</div>
            </div>
          </div>
          ${
            isOwner
              ? `<div class="post-menu-actions">
                  <button type="button" class="icon-btn" data-edit-post="${post.post_id}" aria-label="Edit post" title="Edit post">${ICONS.edit}</button>
                  <button type="button" class="icon-btn" data-delete-post="${post.post_id}" aria-label="Delete post" title="Delete post" style="color:var(--danger);">${ICONS.trash}</button>
                </div>`
              : ''
          }
        </div>

        <div class="post-content" data-post-content>${escapeHtml(post.content)}</div>

        ${
          post.image
            ? `<div class="post-image-wrap">
                <img src="${escapeHtml(post.image)}" alt="Post attachment" loading="lazy">
              </div>`
            : ''
        }

        <div class="post-footer">
          <div class="post-actions">
            <button
              type="button"
              class="post-action-btn ${post.is_liked ? 'liked' : ''}"
              data-like-post="${post.post_id}"
              aria-pressed="${Boolean(post.is_liked)}"
            >
              ${post.is_liked ? ICONS.heartFilled : ICONS.heart}
              <span data-likes-count>${Number(post.likes_count || 0)}</span>
            </button>
            <button
              type="button"
              class="post-action-btn"
              data-toggle-comments="${post.post_id}"
              aria-expanded="false"
            >
              ${ICONS.comment}
              <span data-comments-count>${Number(post.comments_count || 0)}</span>
            </button>
          </div>

          <div class="comments-section hidden" data-comments-section="${post.post_id}">
            <div class="comments-list" data-comments-list="${post.post_id}"></div>
            <form class="comment-form" data-comment-form="${post.post_id}">
              <input
                type="text"
                class="form-input"
                placeholder="Write a comment..."
                maxlength="1000"
                required
              >
              <button type="submit" class="btn btn-primary btn-sm">Post</button>
            </form>
          </div>
        </div>
      </article>
    `;
  }

  function buildCommentHtml(comment) {
    const isOwner = currentUser && Number(comment.user_id) === Number(currentUser.user_id);
    const profileHref = `/profile.html?username=${encodeURIComponent(comment.username)}`;
    return `
      <div class="comment-item" data-comment-id="${comment.comment_id}">
        <a href="${profileHref}">
          <img src="${escapeHtml(getAvatarUrl(comment.profile_picture, comment.username))}" alt="${escapeHtml(comment.username)}" class="avatar avatar-sm">
        </a>
        <div class="comment-bubble">
          <div class="comment-header">
            <a href="${profileHref}" class="comment-author">@${escapeHtml(comment.username)}</a>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="comment-time">${escapeHtml(timeAgo(comment.created_at))}</span>
              ${
                isOwner
                  ? `<button type="button" class="btn-ghost" data-delete-comment="${comment.comment_id}" style="color:var(--danger);font-size:0.75rem;padding:2px 4px;" aria-label="Delete comment">Delete</button>`
                  : ''
              }
            </div>
          </div>
          <div class="comment-text">${escapeHtml(comment.comment_text)}</div>
        </div>
      </div>
    `;
  }

  // Event delegation for feed post interactions
  document.addEventListener('click', async (e) => {
    const likeBtn = e.target.closest('[data-like-post]');
    if (likeBtn) {
      const postId = Number(likeBtn.dataset.likePost);
      await handleToggleLike(postId, likeBtn);
      return;
    }

    const commentToggleBtn = e.target.closest('[data-toggle-comments]');
    if (commentToggleBtn) {
      const postId = Number(commentToggleBtn.dataset.toggleComments);
      await handleToggleComments(postId, commentToggleBtn);
      return;
    }

    const editBtn = e.target.closest('[data-edit-post]');
    if (editBtn) {
      const postId = Number(editBtn.dataset.editPost);
      openEditModal(postId);
      return;
    }

    const deletePostBtn = e.target.closest('[data-delete-post]');
    if (deletePostBtn) {
      const postId = Number(deletePostBtn.dataset.deletePost);
      await handleDeletePost(postId);
      return;
    }

    const deleteCommentBtn = e.target.closest('[data-delete-comment]');
    if (deleteCommentBtn) {
      const commentId = Number(deleteCommentBtn.dataset.deleteComment);
      const card = deleteCommentBtn.closest('[data-post-id]');
      const postId = card ? Number(card.dataset.postId) : null;
      await handleDeleteComment(commentId, postId, deleteCommentBtn);
    }
  });

  document.addEventListener('submit', async (e) => {
    const commentForm = e.target.closest('[data-comment-form]');
    if (!commentForm) return;
    e.preventDefault();

    const postId = Number(commentForm.dataset.commentForm);
    const input = commentForm.querySelector('input');
    const submitBtn = commentForm.querySelector('button[type="submit"]');
    const text = input.value.trim();
    if (!text) return;

    setButtonLoading(submitBtn, true, '...');
    try {
      const res = await api.comments.create(postId, text);
      if (res && res.comment) {
        const listEl = document.querySelector(`[data-comments-list="${postId}"]`);
        const emptyHint = listEl.querySelector('[data-no-comments]');
        if (emptyHint) emptyHint.remove();
        listEl.insertAdjacentHTML('beforeend', buildCommentHtml(res.comment));
        input.value = '';

        const post = postsCache.find((p) => Number(p.post_id) === postId);
        if (post) {
          post.comments_count = Number(post.comments_count || 0) + 1;
        }
        const countEl = document.querySelector(`[data-post-id="${postId}"] [data-comments-count]`);
        if (countEl) {
          countEl.textContent = String(Number(countEl.textContent || 0) + 1);
        }
      }
    } catch (err) {
      showToast(err.message || 'Could not add comment.', 'error');
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  async function handleToggleLike(postId, btn) {
    try {
      const res = await api.posts.toggleLike(postId);
      const liked = Boolean(res.liked);
      const count = Number(res.likes_count || 0);

      btn.classList.toggle('liked', liked);
      btn.setAttribute('aria-pressed', String(liked));
      btn.innerHTML = `${liked ? ICONS.heartFilled : ICONS.heart}<span data-likes-count>${count}</span>`;

      const post = postsCache.find((p) => Number(p.post_id) === postId);
      if (post) {
        post.is_liked = liked;
        post.likes_count = count;
      }
    } catch (err) {
      showToast(err.message || 'Failed to update like.', 'error');
    }
  }

  async function handleToggleComments(postId, btn) {
    const section = document.querySelector(`[data-comments-section="${postId}"]`);
    const listEl = document.querySelector(`[data-comments-list="${postId}"]`);
    if (!section || !listEl) return;

    const willOpen = section.classList.contains('hidden');
    section.classList.toggle('hidden', !willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));

    if (willOpen && !listEl.dataset.loaded) {
      listEl.innerHTML = renderSpinner('Loading comments...');
      try {
        const res = await api.comments.getByPost(postId);
        const comments = (res && res.comments) || [];
        listEl.dataset.loaded = 'true';
        if (comments.length === 0) {
          listEl.innerHTML = '<div data-no-comments style="font-size:0.84rem;color:var(--text-muted);padding:4px 0;">No comments yet. Be the first!</div>';
        } else {
          listEl.innerHTML = comments.map(buildCommentHtml).join('');
        }
      } catch (err) {
        listEl.innerHTML = `<div style="font-size:0.84rem;color:var(--danger);">${escapeHtml(err.message || 'Failed to load comments.')}</div>`;
      }
    }
  }

  async function handleDeleteComment(commentId, postId, btn) {
    btn.disabled = true;
    try {
      await api.comments.delete(commentId);
      const item = btn.closest('.comment-item');
      if (item) item.remove();

      if (postId) {
        const countEl = document.querySelector(`[data-post-id="${postId}"] [data-comments-count]`);
        if (countEl) {
          countEl.textContent = String(Math.max(0, Number(countEl.textContent || 0) - 1));
        }
      }
      showToast('Comment deleted.', 'info');
    } catch (err) {
      showToast(err.message || 'Could not delete comment.', 'error');
      btn.disabled = false;
    }
  }

  async function handleDeletePost(postId) {
    if (!window.confirm('Delete this post? This action cannot be undone.')) {
      return;
    }

    try {
      await api.posts.delete(postId);
      postsCache = postsCache.filter((p) => Number(p.post_id) !== postId);
      renderFeedPosts(postsCache);
      showToast('Post deleted.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not delete post.', 'error');
    }
  }

  function initEditModal() {
    const modal = document.getElementById('edit-post-modal');
    const form = document.getElementById('edit-post-form');
    const textarea = document.getElementById('edit-post-textarea');
    const saveBtn = document.getElementById('edit-post-save-btn');

    function closeModal() {
      editingPostId = null;
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }

    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close-edit-modal]')) {
        closeModal();
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!editingPostId) return;

      const content = textarea.value.trim();
      if (!content) {
        showToast('Post content cannot be empty.', 'error');
        return;
      }

      setButtonLoading(saveBtn, true, 'Saving...');
      try {
        const res = await api.posts.update(editingPostId, content);
        const updatedContent = (res && res.post && res.post.content) || content;

        const post = postsCache.find((p) => Number(p.post_id) === editingPostId);
        if (post) post.content = updatedContent;

        const contentEl = document.querySelector(`[data-post-id="${editingPostId}"] [data-post-content]`);
        if (contentEl) {
          contentEl.textContent = updatedContent;
        }

        showToast('Post updated!', 'success');
        closeModal();
      } catch (err) {
        showToast(err.message || 'Could not update post.', 'error');
      } finally {
        setButtonLoading(saveBtn, false);
      }
    });
  }

  function openEditModal(postId) {
    const post = postsCache.find((p) => Number(p.post_id) === postId);
    if (!post) return;

    editingPostId = postId;
    const modal = document.getElementById('edit-post-modal');
    const textarea = document.getElementById('edit-post-textarea');
    textarea.value = post.content || '';
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    textarea.focus();
  }
})();
