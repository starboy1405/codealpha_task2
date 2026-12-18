/**
 * ConnectHub Login Page Script
 */
(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const isAddingAccount = params.get('addAccount') === '1';

  if (
    !isAddingAccount &&
    typeof redirectIfAuthenticated === 'function' &&
    redirectIfAuthenticated('/index.html')
  ) {
    return;
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (typeof initTheme === 'function') {
      initTheme();
    }

    const themeBtn = document.getElementById('auth-theme-toggle');
    if (themeBtn && typeof toggleTheme === 'function') {
      themeBtn.addEventListener('click', toggleTheme);
    }

    const form = document.getElementById('login-form');
    const identifierInput = document.getElementById('identifier');
    const passwordInput = document.getElementById('password');
    const identifierError = document.getElementById('identifier-error');
    const passwordError = document.getElementById('password-error');
    const submitBtn = document.getElementById('login-submit-btn');

    function clearErrors() {
      identifierError.textContent = '';
      passwordError.textContent = '';
    }

    identifierInput.addEventListener('input', () => {
      identifierError.textContent = '';
    });
    passwordInput.addEventListener('input', () => {
      passwordError.textContent = '';
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors();

      const identifier = identifierInput.value.trim();
      const password = passwordInput.value;
      let hasError = false;

      if (!identifier) {
        identifierError.textContent = 'Please enter your username or email.';
        hasError = true;
      }

      if (!password) {
        passwordError.textContent = 'Please enter your password.';
        hasError = true;
      }

      if (hasError) return;

      setButtonLoading(submitBtn, true, 'Signing in...');

      try {
        const res = await api.auth.login({ identifier, password });
        if (!res || !res.token || !res.user) {
          throw new Error('Unexpected response from server.');
        }

        setAuth(res.token, res.user, {
          replaceAll: !isAddingAccount,
          addedVia: isAddingAccount ? 'add' : 'login',
        });
        showToast('Welcome back! Redirecting...', 'success', 1500);
        setTimeout(() => {
          window.location.href = '/index.html';
        }, 400);
      } catch (err) {
        if (err && err.data && Array.isArray(err.data.accounts) && err.data.accounts.length > 0) {
          const handles = err.data.accounts.map((a) => `@${a.username}`).join(', ');
          identifierError.textContent = `Please sign in with one of these usernames: ${handles}`;
        }
        showToast(err.message || 'Failed to sign in.', 'error');
        setButtonLoading(submitBtn, false);
      }
    });
  });
})();
