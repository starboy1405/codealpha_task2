/**
 * ConnectHub Registration Page Script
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

    const form = document.getElementById('register-form');
    const fullNameInput = document.getElementById('full_name');
    const usernameInput = document.getElementById('username');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const confirmPasswordInput = document.getElementById('confirm_password');

    const fullNameError = document.getElementById('full-name-error');
    const usernameError = document.getElementById('username-error');
    const emailError = document.getElementById('email-error');
    const passwordError = document.getElementById('password-error');
    const confirmPasswordError = document.getElementById('confirm-password-error');
    const submitBtn = document.getElementById('register-submit-btn');

    function clearErrors() {
      fullNameError.textContent = '';
      usernameError.textContent = '';
      emailError.textContent = '';
      passwordError.textContent = '';
      confirmPasswordError.textContent = '';
    }

    [
      [fullNameInput, fullNameError],
      [usernameInput, usernameError],
      [emailInput, emailError],
      [passwordInput, passwordError],
      [confirmPasswordInput, confirmPasswordError],
    ].forEach(([input, errorEl]) => {
      input.addEventListener('input', () => {
        errorEl.textContent = '';
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors();

      const full_name = fullNameInput.value.trim();
      const username = usernameInput.value.trim();
      const email = emailInput.value.trim();
      const password = passwordInput.value;
      const confirmPassword = confirmPasswordInput.value;

      let hasError = false;

      if (!full_name || full_name.length > 100) {
        fullNameError.textContent = 'Full name must be 1–100 characters.';
        hasError = true;
      }

      if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
        usernameError.textContent = 'Username must be 3–50 characters (letters, numbers, underscores).';
        hasError = true;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        emailError.textContent = 'Please enter a valid email address.';
        hasError = true;
      }

      if (password.length < 6) {
        passwordError.textContent = 'Password must be at least 6 characters.';
        hasError = true;
      }

      if (confirmPassword !== password) {
        confirmPasswordError.textContent = 'Passwords do not match.';
        hasError = true;
      }

      if (hasError) return;

      setButtonLoading(submitBtn, true, 'Creating account...');

      try {
        const res = await api.auth.register({
          full_name,
          username,
          email,
          password,
          is_sub_account: isAddingAccount,
        });
        if (!res || !res.token || !res.user) {
          throw new Error('Unexpected response from server.');
        }

        setAuth(res.token, res.user, {
          replaceAll: !isAddingAccount,
          addedVia: 'register',
        });
        showToast('Account created! Welcome to ConnectHub.', 'success', 1500);
        setTimeout(() => {
          window.location.href = '/index.html';
        }, 400);
      } catch (err) {
        showToast(err.message || 'Registration failed.', 'error');
        setButtonLoading(submitBtn, false);
      }
    });
  });
})();
