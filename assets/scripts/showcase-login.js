// showcase/ copy of diagnostics-platform-login.js (AI Patterns experiment, see src/showcase/PLAN.md).
/**
 * Login (returning user): credentials -> single SMS code w/ inline trust-device -> redirect.
 * Lighter than get-started.js on purpose: no ID verification (account-level, done once ever),
 * no dedicated system-check step (connectivity-check.js handles that quietly in the background).
 */
(function () {
  var card = document.getElementById('login-card');
  if (!card) return;

  function showState(id) {
    card.querySelectorAll('.login-state').forEach(function (el) {
      el.classList.toggle('hidden', el.id !== id);
    });
  }

  // ----- Credentials -----
  var email = document.getElementById('login-email');
  var password = document.getElementById('login-password');
  var loginContinue = document.getElementById('login-continue');

  function updateLoginButton() {
    loginContinue.disabled = email.value.trim().length === 0 || password.value.trim().length === 0;
  }
  [email, password].forEach(function (input) { input.addEventListener('input', updateLoginButton); });

  loginContinue.addEventListener('click', function () {
    loginContinue.disabled = true;
    var label = loginContinue.textContent;
    loginContinue.textContent = 'Signing in…';
    setTimeout(function () {
      loginContinue.textContent = label;
      showState('login-verify');
    }, 600);
  });

  // ----- SMS verify -----
  var codeInput = document.getElementById('login-code-input');
  var verifyContinue = document.getElementById('login-verify-continue');
  var resendBtn = document.getElementById('login-resend');

  codeInput.addEventListener('input', function () {
    verifyContinue.disabled = codeInput.value.trim().length === 0;
  });

  resendBtn.addEventListener('click', function () {
    resendBtn.disabled = true;
    resendBtn.textContent = 'Code resent';
    setTimeout(function () {
      resendBtn.disabled = false;
      resendBtn.textContent = 'Resend code';
    }, 1500);
  });

  verifyContinue.addEventListener('click', function () {
    verifyContinue.disabled = true;
    var label = verifyContinue.textContent;
    verifyContinue.textContent = 'Verifying…';
    setTimeout(function () {
      // Session-level (not device-level): lets welcome.njk skip straight to Quick Connect
      // next time this device opens the app, instead of showing Login/Create account again.
      if (typeof localStorage !== 'undefined') localStorage.setItem('air-session-active', '1');
      var base = (card.getAttribute('data-base-path')) || '/';
      // Quick switch: a mechanic who wasn't signed in today came here from the lock screen.
      // Mark them signed in, make them the current mechanic, and go back to the locked page.
      var qs = new URLSearchParams(window.location.search);
      var qsMechanic = qs.get('mechanic');
      var qsReturn = qs.get('return');
      if (qsMechanic) {
        try {
          var signed = JSON.parse(sessionStorage.getItem('showcase-signed-in') || 'null') || { christer: '07:02', david: '07:15', mikael: '07:41' };
          var now = new Date();
          signed[qsMechanic] = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
          sessionStorage.setItem('showcase-signed-in', JSON.stringify(signed));
          sessionStorage.setItem('showcase-mechanic', qsMechanic);
          sessionStorage.removeItem('showcase-locked');
        } catch (e) {}
        if (qsReturn && qsReturn.charAt(0) === '/' && qsReturn.charAt(1) !== '/') { window.location.href = qsReturn; return; }
      }
      // Forked from login.js — this copy only ever runs on showcase/ pages, so the
      // folder is hardcoded rather than pattern-matched from the URL (see "Important decisions"
      // #2 in the showcase task).
      window.location.href = base + 'showcase/';
    }, 700);
  });

  showState('login-credentials');
})();
