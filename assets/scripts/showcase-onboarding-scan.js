// Showcase: the Demo Tutorial's "Perform the full system scan" step gets out of the way while the
// scan runs. On a laptop the tutorial drawer (320px, on the right) used to cover the Systems list,
// so the mechanic missed the results the step is all about.
//
// When a scan starts during that step (from the drawer's button or the page's own), the drawer
// slides away and a small pill by the help button says "Step 3 of 3 · Scanning…" (click it to open
// the drawer again). When the scan finishes the drawer slides back with "You're all set!" and the
// confetti; if the scan is stopped it comes back on the same step so it can be run again.
//
// Works from the outside: the shared onboarding-drawer.js is untouched. It closes and opens the
// drawer through its own buttons (close button, help button) and wraps the two hooks the dashboard
// calls when a scan finishes. Load after onboarding-drawer.js.
(function () {
  var DEMO_KEY = "launchpad-onboarding-demo";
  var STEP_KEY = "launchpad-onboarding-step";
  var SCAN_STEP = 2; // 0-based: "Perform the full system scan"
  var SLIDE_MS = 220; // the drawer's own slide (duration-200) plus a frame

  var drawer = document.getElementById("onboarding-right-drawer");
  var status = document.querySelector("[data-scan-status]");
  var fab = document.getElementById("onboarding-help-fab");
  if (!drawer || !status || !fab) return; // only on the diagnostics dashboard

  var steppedAside = false; // we closed the drawer for this scan
  var reopenedAt = 0;
  var pill = null;

  function demoStep() {
    if (sessionStorage.getItem(DEMO_KEY) !== "1") return -1;
    var n = parseInt(sessionStorage.getItem(STEP_KEY), 10);
    return isNaN(n) ? 0 : n;
  }
  function drawerOpen() { return drawer.classList.contains("translate-x-0"); }
  function scanning() { return status.dataset.mode === "scanning"; }

  function closeDrawer() {
    var btn = document.getElementById("onboarding-drawer-close");
    if (btn && drawerOpen()) btn.click();
  }
  function openDrawer() {
    // The help button toggles the drawer and re-renders the current step.
    if (!drawerOpen()) { fab.click(); reopenedAt = Date.now(); }
  }

  function makePill() {
    pill = document.createElement("button");
    pill.type = "button";
    pill.className = "showcase-tour-pill";
    pill.setAttribute("aria-label", "Tutorial step 3 of 3: scanning. Open the tutorial");
    pill.innerHTML = '<span class="showcase-spinner showcase-spinner--sm" aria-hidden="true"></span>' +
      '<span>Step 3 of 3 · <span class="showcase-tour-pill-strong">Scanning…</span></span>';
    pill.addEventListener("click", function () { openDrawer(); syncInlineButton(); syncPill(); });
    document.body.appendChild(pill);
  }

  function syncPill() {
    var show = steppedAside && scanning() && !drawerOpen() && demoStep() === SCAN_STEP;
    if (show && !pill) makePill();
    if (pill) pill.classList.toggle("is-on", show);
  }

  // Opened mid-scan, the drawer re-renders its "Scan all systems" button as if nothing were running.
  function syncInlineButton() {
    var b = document.getElementById("onboarding-drawer-scan-inline");
    if (!b || !scanning()) return;
    b.disabled = true;
    b.classList.add("btn-disabled");
    b.innerHTML = '<span class="loading loading-spinner loading-sm"></span> Scanning...';
  }

  // Scan started or stopped.
  new MutationObserver(function () {
    if (scanning()) {
      if (demoStep() === SCAN_STEP && drawerOpen() && !steppedAside) {
        steppedAside = true;
        syncInlineButton(); // started from the page's own Scan button: the drawer's says so too
        // Let the drawer's button show "Scanning…" for a moment, so the hand-off reads as one.
        setTimeout(function () { if (scanning()) closeDrawer(); syncPill(); }, 450);
      }
    } else if (steppedAside) {
      // Stopped before the end (a finished scan is handled in onboardingAdvanceAfterScan below).
      steppedAside = false;
      if (demoStep() === SCAN_STEP) openDrawer();
    }
    syncPill();
  }).observe(status, { attributes: true, attributeFilter: ["data-mode"] });

  // Closed or opened by hand while scanning: the pill follows.
  new MutationObserver(syncPill).observe(drawer, { attributes: true, attributeFilter: ["class"] });

  // Scan finished: the dashboard moves the tutorial to "You're all set!" and right after fires the
  // confetti from the drawer's Finish button. Bring the drawer back first and hold the confetti
  // until it has slid in, so it comes from the button and not from off-screen.
  var advance = window.onboardingAdvanceAfterScan;
  window.onboardingAdvanceAfterScan = function () {
    var wasAside = steppedAside;
    steppedAside = false;
    if (typeof advance === "function") advance.apply(this, arguments);
    if (wasAside) openDrawer();
    syncPill();
  };
  var confetti = window.onboardingFireConfettiFromFinishButton;
  if (typeof confetti === "function") {
    window.onboardingFireConfettiFromFinishButton = function () {
      var self = this, args = arguments;
      var wait = Math.max(0, SLIDE_MS - (Date.now() - reopenedAt));
      if (wait) setTimeout(function () { confetti.apply(self, args); }, wait);
      else confetti.apply(self, args);
    };
  }
})();

// Showcase: "See the options" is optional. Under the step's "See the options" button sits a quieter
// "Skip to the scan", which moves the tutorial straight to "Perform the full system scan" (the
// shared drawer only offered the options tour to get there).
(function () {
  var STEP_KEY = "launchpad-onboarding-step";
  var OPTIONS_STEP = 1, SCAN_STEP = 2; // 0-based
  var stepEl = document.getElementById("onboarding-drawer-step");
  var fab = document.getElementById("onboarding-help-fab");
  if (!stepEl || !fab) return;

  function addSkip() {
    var see = document.getElementById("onboarding-drawer-see-options-inline");
    if (!see || document.getElementById("showcase-drawer-skip-options")) return;
    var skip = document.createElement("button");
    skip.type = "button";
    skip.id = "showcase-drawer-skip-options";
    skip.className = "btn btn-ghost btn-block mt-2";
    skip.textContent = "Skip to the scan";
    skip.addEventListener("click", function () {
      if (parseInt(sessionStorage.getItem(STEP_KEY), 10) !== OPTIONS_STEP) return;
      sessionStorage.setItem(STEP_KEY, String(SCAN_STEP));
      // Re-render through the drawer's own code: the help button closes it, then opens it on the
      // current step (same frame, so nothing visibly moves). That also lifts the step's dim and
      // highlights the Scan button, as finishing the options tour does.
      fab.click();
      fab.click();
    });
    see.insertAdjacentElement("afterend", skip);
  }

  new MutationObserver(addSkip).observe(stepEl, { childList: true });
  addSkip();
})();
