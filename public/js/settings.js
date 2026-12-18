/**
 * ConnectHub Settings Page
 * Account details, Dark Mode toggle, and Log out option.
 */
(function () {
  'use strict';

  if (!requireAuth()) return;
  const currentUser = getCurrentUser();

  renderShell('settings');

  const profileLinkEl = document.getElementById('settings-profile-link');
  const avatarEl = document.getElementById('settings-avatar');
  const displayNameEl = document.getElementById('settings-display-name');
  const displayEmailEl = document.getElementById('settings-display-email');
  const displayJoinedEl = document.getElementById('settings-display-joined');

  const formEl = document.getElementById('settings-account-form');
  const fullNameEl = document.getElementById('settings-full-name');
  const usernameEl = document.getElementById('settings-username');
  const emailEl = document.getElementById('settings-email');
  const bioEl = document.getElementById('settings-bio');
  const saveBtnEl = document.getElementById('settings-save-btn');

  const darkModeToggleEl = document.getElementById('settings-dark-mode-toggle');
  const darkModeStatusEl = document.getElementById('dark-mode-status');
  const privateToggleEl = document.getElementById('settings-private-toggle');
  const privacyStatusEl = document.getElementById('privacy-status');
  const logoutBtnEl = document.getElementById('settings-logout-btn');
  const deleteAccountBtnEl = document.getElementById('settings-delete-account-btn');

  function populateUser(user) {
    if (!user) return;
    avatarEl.src = getAvatarUrl(user.profile_picture, user.username);
    avatarEl.alt = user.username || 'User';
    displayNameEl.textContent = user.full_name || user.username;
    displayEmailEl.textContent = `@${user.username} · ${user.email || ''}`;
    if (user.created_at) {
      const joinedDate = new Date(user.created_at).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      });
      displayJoinedEl.textContent = `Joined ${joinedDate}`;
    }
    profileLinkEl.href = `/profile.html?username=${encodeURIComponent(user.username)}`;
    fullNameEl.value = user.full_name || '';
    usernameEl.value = user.username || '';
    emailEl.value = user.email || '';
    bioEl.value = user.bio || '';
    syncPrivacyToggle(Boolean(user.is_private));
  }

  function syncPrivacyToggle(isPrivate) {
    if (!privateToggleEl || !privacyStatusEl) return;
    privateToggleEl.checked = Boolean(isPrivate);
    privacyStatusEl.textContent = isPrivate
      ? 'Your account is Private and hidden from Explore.'
      : 'Your account is Public and visible in Explore.';
  }

  function syncThemeToggle() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    darkModeToggleEl.checked = isDark;
    darkModeStatusEl.textContent = isDark
      ? 'Dark mode is currently on.'
      : 'Light mode is currently on.';
  }

  async function loadAccount() {
    populateUser(currentUser);
    try {
      const res = await api.auth.me();
      if (res && res.user) {
        setCurrentUser(res.user);
        populateUser(res.user);
      }
    } catch (err) {
      showToast(err.message || 'Could not refresh account details.', 'error');
    }
  }

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const full_name = fullNameEl.value.trim();
    const username = usernameEl.value.trim();
    const bio = bioEl.value.trim();

    if (!full_name || !username) {
      showToast('Full name and username are required.', 'error');
      return;
    }

    setButtonLoading(saveBtnEl, true, 'Saving...');
    try {
      const res = await api.users.updateProfile({ full_name, username, bio });
      if (res && res.user) {
        setCurrentUser(res.user);
        populateUser(res.user);
        renderShell('settings');
      }
      showToast('Account details updated.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update account details.', 'error');
    } finally {
      setButtonLoading(saveBtnEl, false);
    }
  });

  if (privateToggleEl) {
    privateToggleEl.addEventListener('change', async () => {
      const nextPrivate = Boolean(privateToggleEl.checked);
      privateToggleEl.disabled = true;
      try {
        const res = await api.users.updatePrivacy(nextPrivate);
        if (res && res.user) {
          setCurrentUser(res.user);
          syncPrivacyToggle(Boolean(res.user.is_private));
        } else {
          syncPrivacyToggle(nextPrivate);
        }
        showToast(
          nextPrivate ? 'Account set to Private.' : 'Account set to Public.',
          'success'
        );
      } catch (err) {
        syncPrivacyToggle(!nextPrivate);
        showToast(err.message || 'Failed to update privacy setting.', 'error');
      } finally {
        privateToggleEl.disabled = false;
      }
    });
  }

  darkModeToggleEl.addEventListener('change', () => {
    toggleTheme();
    syncThemeToggle();
  });

  // Keep toggle in sync if user clicks the topbar theme icon
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle-theme]')) {
      setTimeout(syncThemeToggle, 0);
    }
  });

  logoutBtnEl.addEventListener('click', () => {
    confirmLogout();
  });

  const deleteRowEl = document.getElementById('settings-delete-row');

  if (deleteRowEl && typeof canDeleteActiveAccount === 'function') {
    const allowed = canDeleteActiveAccount();
    deleteRowEl.classList.toggle('hidden', !allowed);
  }

  if (deleteAccountBtnEl) {
    deleteAccountBtnEl.addEventListener('click', async () => {
      const activeUser = getCurrentUser();
      if (!activeUser || !activeUser.user_id) return;

      const label = activeUser.username ? `@${activeUser.username}` : 'this account';
      if (!window.confirm(`Permanently delete ${label}? This cannot be undone.`)) {
        return;
      }

      setButtonLoading(deleteAccountBtnEl, true, 'Deleting...');
      try {
        await api.users.deleteAccount(activeUser.user_id);
        const result = removeSavedAccount(activeUser.user_id);
        showToast(`Deleted ${label}.`, 'success', 1500);
        setTimeout(() => {
          if (result && result.switchedTo) {
            window.location.href = '/index.html';
          } else {
            window.location.href = '/login.html';
          }
        }, 300);
      } catch (err) {
        showToast(err.message || 'Failed to delete account.', 'error');
        setButtonLoading(deleteAccountBtnEl, false);
      }
    });
  }

  syncThemeToggle();
  loadAccount();
})();
