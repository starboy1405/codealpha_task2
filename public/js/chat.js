/**
 * ConnectHub Chat Page
 * Private conversations between followers and following users.
 */
(function () {
  'use strict';

  if (!requireAuth()) return;
  let currentUser = getCurrentUser();
  if (!currentUser || !currentUser.user_id) {
    api.auth.me()
      .then((res) => {
        if (res && res.user) {
          currentUser = res.user;
          setCurrentUser(res.user);
          renderShell('chat');
          renderContacts(searchInputEl.value);
        }
      })
      .catch(() => {});
  }

  renderShell('chat');

  const containerEl = document.getElementById('chat-container');
  const contactsListEl = document.getElementById('chat-contacts-list');
  const searchInputEl = document.getElementById('chat-search-input');
  const placeholderEl = document.getElementById('chat-placeholder');
  const activePaneEl = document.getElementById('chat-active-pane');
  const backBtnEl = document.getElementById('chat-back-btn');
  const partnerLinkEl = document.getElementById('chat-partner-link');
  const partnerAvatarEl = document.getElementById('chat-partner-avatar');
  const partnerNameEl = document.getElementById('chat-partner-name');
  const partnerHandleEl = document.getElementById('chat-partner-handle');
  const messagesEl = document.getElementById('chat-messages');
  const formEl = document.getElementById('chat-form');
  const inputEl = document.getElementById('chat-input');
  const sendBtnEl = document.getElementById('chat-send-btn');

  let contacts = [];
  let activePartnerId = null;
  let lastMessageSignature = '';
  let knownUnreadCounts = new Map();
  let contactsLoadedOnce = false;
  let pollTimer = null;

  function notifyNewMessages(nextContacts) {
    if (!contactsLoadedOnce) {
      nextContacts.forEach((c) => {
        knownUnreadCounts.set(Number(c.user_id), Number(c.unread_count || 0));
      });
      contactsLoadedOnce = true;
      return;
    }

    nextContacts.forEach((c) => {
      const id = Number(c.user_id);
      const nextCount = Number(c.unread_count || 0);
      const prevCount = knownUnreadCounts.get(id) || 0;

      if (id !== Number(activePartnerId) && nextCount > prevCount) {
        const senderName = c.full_name || `@${c.username}`;
        showToast(`New message from ${senderName}`, 'info');
      }
      knownUnreadCounts.set(id, nextCount);
    });
  }

  function renderContacts(filterText = '') {
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? contacts.filter(
          (c) =>
            (c.username || '').toLowerCase().includes(q) ||
            (c.full_name || '').toLowerCase().includes(q)
        )
      : contacts;

    if (contacts.length === 0) {
      contactsListEl.innerHTML = `
        <div style="padding:28px 16px;text-align:center;color:var(--text-secondary);font-size:0.88rem;">
          <p style="margin:0 0 10px;">No followers or following yet.</p>
          <a href="/search.html" class="btn btn-primary btn-sm">Find People</a>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      contactsListEl.innerHTML = `
        <div style="padding:24px 16px;text-align:center;color:var(--text-muted);font-size:0.86rem;">
          No matching contacts.
        </div>
      `;
      return;
    }

    contactsListEl.innerHTML = filtered
      .map((contact) => {
        const isActive = Number(contact.user_id) === Number(activePartnerId);
        const unread = isActive ? 0 : Number(contact.unread_count || 0);
        const relLabel =
          contact.is_following && contact.follows_me
            ? 'Mutual'
            : contact.is_following
              ? 'Following'
              : 'Follower';
        const preview = contact.last_message
          ? `${currentUser && Number(contact.last_sender_id) === Number(currentUser.user_id) ? 'You: ' : ''}${contact.last_message}`
          : `${relLabel} · Say hello!`;

        return `
          <button
            type="button"
            class="chat-contact ${isActive ? 'active' : ''} ${unread > 0 ? 'has-unread' : ''}"
            data-contact-id="${escapeHtml(contact.user_id)}"
          >
            <img
              src="${escapeHtml(getAvatarUrl(contact.profile_picture, contact.username))}"
              alt="${escapeHtml(contact.username)}"
              class="avatar avatar-md"
            />
            <div class="chat-contact-meta">
              <div class="chat-contact-top">
                <span class="chat-contact-name">${escapeHtml(contact.full_name || contact.username)}</span>
                <span class="chat-contact-time">${escapeHtml(contact.last_message_at ? timeAgo(contact.last_message_at) : relLabel)}</span>
              </div>
              <div class="chat-contact-preview-row">
                <span class="chat-contact-preview">${escapeHtml(preview)}</span>
                ${unread > 0 ? `<span class="chat-unread-badge">${unread > 99 ? '99+' : unread}</span>` : ''}
              </div>
            </div>
          </button>
        `;
      })
      .join('');
  }

  function renderMessages(messages, scrollToBottom = false) {
    if (!messages || messages.length === 0) {
      messagesEl.innerHTML = `
        <div style="margin:auto;text-align:center;color:var(--text-muted);font-size:0.9rem;">
          No messages yet. Start the conversation below!
        </div>
      `;
      lastMessageSignature = '';
      return;
    }

    const signature = messages
      .map((m) => `${m.message_id}:${m.seen_at ? '1' : '0'}`)
      .join('|');
    const changed = signature !== lastMessageSignature;
    const isNearBottom =
      messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 80;

    if (!changed && !scrollToBottom) return;

    messagesEl.innerHTML = messages
      .map((msg, idx) => {
        const isSent = Boolean(currentUser && Number(msg.sender_id) === Number(currentUser.user_id));
        const isLast = idx === messages.length - 1;
        const hasSeen = Boolean(msg.seen_at);
        const isSentSeen = isSent && hasSeen;
        let metaHtml = '';

        if (isLast) {
          if (isSent) {
            metaHtml = isSentSeen
              ? `<div class="chat-bubble-time seen">Seen</div>`
              : `<div class="chat-bubble-time">${escapeHtml(timeAgo(msg.created_at))}</div>`;
          } else if (!hasSeen) {
            metaHtml = `<div class="chat-bubble-time">${escapeHtml(timeAgo(msg.created_at))}</div>`;
          }
        }

        return `
          <div class="chat-bubble-row ${isSent ? 'sent' : 'received'}">
            <div class="chat-bubble">${escapeHtml(msg.message_text)}</div>
            ${metaHtml}
          </div>
        `;
      })
      .join('');

    lastMessageSignature = signature;
    if (scrollToBottom || isNearBottom) {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  }

  async function loadContacts(selectFromQuery = false) {
    try {
      const res = await api.messages.getContacts();
      const nextContacts = (res && res.contacts) || [];
      notifyNewMessages(nextContacts);
      contacts = nextContacts;
      renderContacts(searchInputEl.value);

      if (selectFromQuery && !activePartnerId) {
        const params = new URLSearchParams(window.location.search);
        const requestedId = Number(params.get('user'));
        if (requestedId && contacts.some((c) => Number(c.user_id) === requestedId)) {
          await openConversation(requestedId);
        }
      }
    } catch (err) {
      if (!contactsLoadedOnce) {
        contactsListEl.innerHTML = `
          <div style="padding:24px 16px;text-align:center;color:var(--danger);font-size:0.88rem;">
            ${escapeHtml(err.message || 'Could not load contacts.')}
          </div>
        `;
      }
    }
  }

  function setTopbarSwitcherVisible(visible) {
    const shell = document.getElementById('app-shell');
    const switcher = document.getElementById('topbar-account-switcher');
    const menu = document.getElementById('topbar-switcher-menu');
    const btn = document.getElementById('topbar-switcher-btn');
    if (shell) {
      shell.classList.toggle('chat-open', !visible);
    }
    if (!switcher) return;
    switcher.classList.toggle('hidden', !visible);
    if (!visible) {
      switcher.classList.remove('open');
      if (menu) menu.classList.add('hidden');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  }

  async function openConversation(userId) {
    activePartnerId = Number(userId);
    lastMessageSignature = '';
    knownUnreadCounts.set(activePartnerId, 0);
    renderContacts(searchInputEl.value);

    placeholderEl.classList.add('hidden');
    activePaneEl.classList.remove('hidden');
    containerEl.classList.add('mobile-chat-open');
    setTopbarSwitcherVisible(false);

    messagesEl.innerHTML = renderSpinner('Loading messages...');

    try {
      const res = await api.messages.getConversation(activePartnerId);
      const partner = res.partner;
      partnerLinkEl.href = `/profile.html?username=${encodeURIComponent(partner.username)}`;
      partnerAvatarEl.src = getAvatarUrl(partner.profile_picture, partner.username);
      partnerAvatarEl.alt = partner.username;
      partnerNameEl.textContent = partner.full_name || partner.username;
      partnerHandleEl.textContent = `@${partner.username}`;

      renderMessages(res.messages || [], true);
      inputEl.focus();
      await loadContacts(false);
    } catch (err) {
      showToast(err.message || 'Unable to load conversation.', 'error');
      messagesEl.innerHTML = `
        <div style="margin:auto;text-align:center;color:var(--danger);font-size:0.9rem;">
          ${escapeHtml(err.message || 'Unable to load conversation.')}
        </div>
      `;
    }
  }

  async function pollUpdates() {
    if (document.hidden) return;
    try {
      if (activePartnerId) {
        const res = await api.messages.getConversation(activePartnerId);
        renderMessages(res.messages || [], false);
      }
      await loadContacts(false);
    } catch {
      // Silent fail on background refresh
    }
  }

  contactsListEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-contact-id]');
    if (!btn) return;
    openConversation(btn.dataset.contactId);
  });

  searchInputEl.addEventListener('input', () => {
    renderContacts(searchInputEl.value);
  });

  backBtnEl.addEventListener('click', () => {
    containerEl.classList.remove('mobile-chat-open');
    setTopbarSwitcherVisible(true);
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activePartnerId) return;

    const text = inputEl.value.trim();
    if (!text) return;

    setButtonLoading(sendBtnEl, true, '...');
    try {
      await api.messages.send(activePartnerId, text);
      inputEl.value = '';
      const res = await api.messages.getConversation(activePartnerId);
      renderMessages(res.messages || [], true);
      await loadContacts(false);
    } catch (err) {
      showToast(err.message || 'Failed to send message.', 'error');
    } finally {
      setButtonLoading(sendBtnEl, false);
      inputEl.focus();
    }
  });

  window.addEventListener('beforeunload', () => {
    if (pollTimer) clearInterval(pollTimer);
  });

  loadContacts(true);
  pollTimer = setInterval(pollUpdates, 3500);
})();
