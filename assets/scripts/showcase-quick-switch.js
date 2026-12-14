/*
  Quick switch with PIN (showcase only; loaded by layouts/showcase-app.njk).

  The problem it answers: the Secure Gateway wants every mechanic in their own account (who did
  which fix), but signing in is slow with greasy hands, so workshops share one account, keep it
  alive by nudging the mouse, and tape the password to the device. Here each mechanic signs in
  with the full password once a day on this device; after that, switching is: lock, tap your
  name, 4-digit PIN.

  - Settings → "Quick switch with PIN": on/off + lock after inactivity (never / 1 min / 5 min /
    15 s for demos). Keys: localStorage showcase-quick-switch ("off" = off), showcase-lock-after.
  - Profile menu → "Switch mechanic" locks right away (the reliable demo trigger).
  - Lock screen (a modal <dialog>, so it sits above any open dialog): the page stays visible,
    blurred; "Who's working?" lists the mechanics signed in today; a PIN pad (large keys, submits
    at 4 digits, 3 tries then the password); someone not signed in today goes to the full login;
    "Use face" is a concept-only note. A function that is running (battery check, ADAS
    calibration, ECU test, live data recording, system scan) keeps running and is shown on the
    lock screen with its progress.
  - Attribution: sidebar profile, Secure Gateway "Unlocked · as <name>", and every live-session
    event records who ran it (AutocomLiveSession.append is wrapped, the shared file is untouched).
  - The lock survives a page change (sessionStorage showcase-locked), e.g. when the battery check
    finishes and opens its report while the screen is locked.
  Demo PIN for everyone: 1234 (shown on the PIN pad with a Demo marker).
*/
(function () {
  "use strict";

  var BASE = (window.location.pathname.match(/^(.*?\/)showcase\//) || [null, "/"])[1];
  var MECHANICS = [
    { id: "christer", name: "Christer Savefors", photo: "assets/images/tinkerer.png" },
    { id: "david", name: "David Ramm", photo: "assets/images/pragmatic-follower.png" },
    { id: "mikael", name: "Mikael Berg", photo: "assets/images/risk-owner.png" },
    { id: "anna", name: "Anna Lindqvist", photo: null }
  ];
  // Who signed in with their password on this device today (and when). Anna hasn't yet, so the
  // demo can show the full sign-in path too.
  var DEFAULT_SIGNED_IN = { christer: "07:02", david: "07:15", mikael: "07:41" };
  var DEMO_PIN = "1234";
  var MAX_TRIES = 3;
  var KEY = {
    on: "showcase-quick-switch",
    after: "showcase-lock-after",
    who: "showcase-mechanic",
    signed: "showcase-signed-in",
    locked: "showcase-locked"
  };

  // ---------- state ----------
  function enabled() { return localStorage.getItem(KEY.on) !== "off"; }
  function lockAfterMs() {
    var v = localStorage.getItem(KEY.after) || "300";
    return v === "never" ? 0 : parseInt(v, 10) * 1000;
  }
  function byId(id) { return MECHANICS.filter(function (m) { return m.id === id; })[0] || null; }
  function signedIn() {
    try { return JSON.parse(sessionStorage.getItem(KEY.signed) || "null") || DEFAULT_SIGNED_IN; }
    catch (e) { return DEFAULT_SIGNED_IN; }
  }
  function markSignedIn(id) {
    var s = signedIn();
    var d = new Date();
    s[id] = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    sessionStorage.setItem(KEY.signed, JSON.stringify(s));
  }
  function current() { return byId(sessionStorage.getItem(KEY.who)) || MECHANICS[0]; }
  function setCurrent(id) { sessionStorage.setItem(KEY.who, id); }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function initials(name) { return name.split(" ").map(function (p) { return p.charAt(0); }).join("").slice(0, 2); }
  function avatarHtml(m, cls) {
    return m.photo
      ? '<img class="showcase-qs-avatar ' + (cls || "") + '" src="' + BASE + m.photo + '" alt="" />'
      : '<span class="showcase-qs-avatar is-initials ' + (cls || "") + '" aria-hidden="true">' + esc(initials(m.name)) + "</span>";
  }

  var SVG = {
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>',
    face: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1"/><path d="M9.5 16a3.5 3.5 0 0 0 5 0"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  };

  // ---------- attribution: sidebar, Secure Gateway, live session ----------
  function applyIdentity() {
    var m = current();
    document.querySelectorAll("[data-qs-profile-name]").forEach(function (el) { el.textContent = m.name; });
    document.querySelectorAll("[data-qs-profile-avatar]").forEach(function (el) { el.innerHTML = avatarHtml(m); });
    document.querySelectorAll("[data-qs-menu]").forEach(function (el) { el.classList.toggle("hidden", !enabled()); });
    // Secure Gateway: the name lives in the badge's hover text only (the sidebar profile already
    // shows who's working; a visible "as <name>" beside the badge was too long).
    document.querySelectorAll(".security-gateway-indicator .badge").forEach(function (badge) {
      if (/unlocked/i.test(badge.textContent)) badge.title = "Unlocked with " + m.name + "'s account";
      else badge.removeAttribute("title");
    });
    document.dispatchEvent(new CustomEvent("showcase:mechanic", { detail: { mechanic: m } }));
  }

  function wrapLiveSession() {
    var LS = window.AutocomLiveSession;
    if (!LS || LS.__qsWrapped) return;
    var orig = LS.append;
    LS.append = function (vehicleId) {
      var rec = orig.apply(this, arguments);
      if (rec && rec.events && rec.events[0]) {
        rec.events[0].by = current().name;
        try { localStorage.setItem(LS.storageKey(vehicleId), JSON.stringify(rec)); } catch (e) {}
      }
      return rec;
    };
    LS.__qsWrapped = true;
  }

  // ---------- what's running behind the lock ----------
  function text(sel) { var el = document.querySelector(sel); return el ? el.textContent.trim() : ""; }
  function visible(el) { return !!el && !el.classList.contains("hidden") && el.getClientRects().length > 0; }
  function runningNow() {
    var bms = document.getElementById("battery-soh-dialog");
    if (bms && bms.open && visible(document.getElementById("battery-soh-progress-status"))) {
      return { title: "Battery State of Health", status: text("#battery-soh-progress-status") };
    }
    var adas = document.getElementById("adas-calibration-dialog");
    if (adas && adas.open && visible(document.getElementById("adas-calibration-state-progress"))) {
      return { title: "ADAS calibration", status: text("#adas-calibration-progress-status") };
    }
    var fp = document.querySelector("[data-ecu-function-progress]");
    if (visible(fp) && visible(fp.querySelector("[data-ecu-function-progress-spinner]"))) {
      return { title: text("[data-ecu-function-title]") || "Function", status: text("[data-ecu-function-progress-text]") };
    }
    var live = document.querySelector('[data-live][data-mode="running"]');
    if (live) return { title: "Live data recording", status: "Recording · " + text("[data-live-timer]") };
    var scan = document.querySelector('[data-scan-status][data-mode="scanning"]');
    if (visible(scan)) {
      var bar = scan.querySelector("[data-scan-status-bar]");
      return { title: "System scan", status: text("[data-scan-status-text]"), pct: bar ? parseFloat(bar.style.width) : null };
    }
    return null;
  }

  // ---------- lock screen ----------
  var dlg, views, peopleEl, dotsEl, msgEl, pinWho, signinWho, signinLink, runEl, faceNote;
  var chosen = null, entered = "", tries = 0, lastRun = null, runTimer = null;

  function contextLine() {
    var p = new URLSearchParams(window.location.search);
    var parts = [];
    var veh = [p.get("brand"), p.get("model")].filter(Boolean).join(" ");
    if (veh) parts.push(veh);
    var h1 = document.querySelector("main h1");
    if (h1 && h1.textContent.trim() && h1.textContent.trim() !== veh) parts.push(h1.textContent.trim());
    return parts.length ? parts.join(" · ") : (document.title.split("|")[0].trim() || "this screen");
  }

  function build() {
    dlg = document.createElement("dialog");
    dlg.className = "showcase-lock";
    dlg.id = "showcase-lock";
    dlg.setAttribute("aria-labelledby", "showcase-lock-title");
    var keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map(function (k) {
      if (!k) return '<span aria-hidden="true"></span>';
      if (k === "del") return '<button type="button" class="showcase-lock-key is-del" data-lock-key="del" aria-label="Delete">' + SVG.del + "</button>";
      return '<button type="button" class="showcase-lock-key" data-lock-key="' + k + '">' + k + "</button>";
    }).join("");
    dlg.innerHTML =
      '<div class="showcase-lock-panel">' +
        '<p class="showcase-lock-context"><span class="showcase-lock-context-icon">' + SVG.lock + '</span><span>Locked · <span data-lock-context></span></span></p>' +
        '<div class="showcase-lock-running hidden" data-lock-running role="status" aria-live="polite">' +
          '<span class="showcase-spinner" data-lock-run-spinner aria-hidden="true"></span>' +
          '<span class="showcase-lock-run-check hidden" data-lock-run-check>' + SVG.check + "</span>" +
          '<span class="min-w-0 flex-1"><span class="showcase-lock-run-title" data-lock-run-title></span>' +
          '<span class="showcase-lock-run-status" data-lock-run-status></span>' +
          '<span class="showcase-lock-run-track hidden" data-lock-run-track><i data-lock-run-bar></i></span></span>' +
        "</div>" +
        // Who's working
        '<section class="showcase-lock-view" data-lock-view="who">' +
          '<h2 id="showcase-lock-title" class="showcase-lock-title">Who\'s working?</h2>' +
          '<p class="showcase-lock-sub">Tap your name, then enter your PIN. The work on this screen stays as it is.</p>' +
          '<div class="showcase-lock-people" data-lock-people></div>' +
          '<button type="button" class="showcase-lock-face" data-lock-face>' + SVG.face + "<span>Use face</span></button>" +
          '<p class="showcase-lock-face-note hidden" data-lock-face-note>Concept: on a tablet or phone with a camera, looking at the screen would pick you. Not part of this prototype; use your PIN.</p>' +
        "</section>" +
        // PIN
        '<section class="showcase-lock-view" data-lock-view="pin" hidden>' +
          '<button type="button" class="showcase-lock-back" data-lock-back>' + SVG.back + "<span>Not you?</span></button>" +
          '<div class="showcase-lock-who" data-lock-pin-who></div>' +
          '<div class="showcase-lock-dots" data-lock-dots aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
          '<p class="showcase-lock-msg" data-lock-msg aria-live="polite">Enter your PIN</p>' +
          '<div class="showcase-lock-keys">' + keys + "</div>" +
          '<p class="showcase-lock-demo"><span class="badge badge-sm badge-secondary">Demo</span> PIN for everyone: 1234</p>' +
        "</section>" +
        // Not signed in today
        '<section class="showcase-lock-view" data-lock-view="signin" hidden>' +
          '<button type="button" class="showcase-lock-back" data-lock-back>' + SVG.back + "<span>Back</span></button>" +
          '<div class="showcase-lock-who" data-lock-signin-who></div>' +
          '<p class="showcase-lock-sub">Not signed in on this device today. The first sign-in of the day uses your password, so the Secure Gateway knows it\'s really you. After that, your PIN is enough.</p>' +
          '<a class="btn btn-primary btn-block mt-2" data-lock-signin>Sign in with password</a>' +
        "</section>" +
      "</div>";
    document.body.appendChild(dlg);

    views = {};
    dlg.querySelectorAll("[data-lock-view]").forEach(function (v) { views[v.getAttribute("data-lock-view")] = v; });
    peopleEl = dlg.querySelector("[data-lock-people]");
    dotsEl = dlg.querySelector("[data-lock-dots]");
    msgEl = dlg.querySelector("[data-lock-msg]");
    pinWho = dlg.querySelector("[data-lock-pin-who]");
    signinWho = dlg.querySelector("[data-lock-signin-who]");
    signinLink = dlg.querySelector("[data-lock-signin]");
    runEl = dlg.querySelector("[data-lock-running]");
    faceNote = dlg.querySelector("[data-lock-face-note]");

    dlg.addEventListener("cancel", function (e) {
      e.preventDefault(); // Escape never unlocks; on the PIN pad it goes back to the list
      if (!views.who.hidden) return;
      show("who");
    });
    dlg.addEventListener("click", function (e) {
      var person = e.target.closest("[data-lock-person]");
      if (person) return pick(person.getAttribute("data-lock-person"));
      if (e.target.closest("[data-lock-back]")) return show("who");
      if (e.target.closest("[data-lock-face]")) { faceNote.classList.toggle("hidden"); return; }
      var key = e.target.closest("[data-lock-key]");
      if (key) press(key.getAttribute("data-lock-key"));
    });
    dlg.addEventListener("keydown", function (e) {
      if (views.pin.hidden) return;
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === "Backspace") { e.preventDefault(); press("del"); }
    });
  }

  function renderPeople() {
    var s = signedIn();
    var cur = current();
    peopleEl.innerHTML = MECHANICS.map(function (m) {
      var since = s[m.id];
      return '<button type="button" class="showcase-lock-person' + (since ? "" : " is-out") + '" data-lock-person="' + m.id + '">' +
        avatarHtml(m, "is-lg") +
        '<span class="showcase-lock-person-name">' + esc(m.name) + "</span>" +
        '<span class="showcase-lock-person-meta">' + (since ? (m.id === cur.id ? "Was working · " : "Signed in ") + since : "Not signed in today") + "</span>" +
      "</button>";
    }).join("");
  }

  function show(name) {
    Object.keys(views).forEach(function (k) { views[k].hidden = k !== name; });
    if (name === "who") {
      chosen = null;
      faceNote.classList.add("hidden");
      var first = peopleEl.querySelector("[data-lock-person]");
      if (first) first.focus();
    }
  }

  function whoHtml(m) {
    return avatarHtml(m, "is-lg") + '<span class="showcase-lock-person-name">' + esc(m.name) + "</span>";
  }

  function pick(id) {
    var m = byId(id);
    if (!m) return;
    chosen = m;
    if (!signedIn()[id]) {
      signinWho.innerHTML = whoHtml(m);
      var ret = window.location.pathname + window.location.search;
      signinLink.href = BASE + "showcase/login/?mechanic=" + encodeURIComponent(id) + "&return=" + encodeURIComponent(ret);
      show("signin");
      signinLink.focus();
      return;
    }
    pinWho.innerHTML = whoHtml(m);
    entered = "";
    tries = 0;
    paintDots();
    msgEl.textContent = "Enter your PIN";
    msgEl.classList.remove("is-error");
    show("pin");
    var k = views.pin.querySelector('[data-lock-key="1"]');
    if (k) k.focus();
  }

  function paintDots() {
    dotsEl.querySelectorAll("i").forEach(function (d, i) { d.classList.toggle("is-on", i < entered.length); });
  }

  function press(k) {
    if (!chosen || tries >= MAX_TRIES) return;
    if (k === "del") { entered = entered.slice(0, -1); paintDots(); return; }
    if (entered.length >= 4) return;
    entered += k;
    paintDots();
    if (entered.length === 4) setTimeout(check, 120);
  }

  function check() {
    if (entered === DEMO_PIN) { unlock(chosen); return; }
    tries++;
    entered = "";
    dotsEl.classList.remove("is-shake"); void dotsEl.offsetWidth; dotsEl.classList.add("is-shake");
    setTimeout(paintDots, 260);
    msgEl.classList.add("is-error");
    if (tries >= MAX_TRIES) {
      msgEl.innerHTML = 'Too many tries. <a class="link" href="' + BASE + "showcase/login/?mechanic=" + chosen.id + "&return=" +
        encodeURIComponent(window.location.pathname + window.location.search) + '">Sign in with your password</a>';
    } else {
      msgEl.textContent = "Wrong PIN. " + (MAX_TRIES - tries) + (MAX_TRIES - tries === 1 ? " try" : " tries") + " left.";
    }
  }

  function paintRunning() {
    var r = runningNow();
    var spinner = runEl.querySelector("[data-lock-run-spinner]");
    var done = runEl.querySelector("[data-lock-run-check]");
    var track = runEl.querySelector("[data-lock-run-track]");
    if (r) {
      lastRun = r;
      runEl.classList.remove("hidden", "is-done");
      spinner.classList.remove("hidden");
      done.classList.add("hidden");
      runEl.querySelector("[data-lock-run-title]").textContent = r.title + " · keeps running";
      runEl.querySelector("[data-lock-run-status]").textContent = r.status || "";
      var hasPct = typeof r.pct === "number" && !isNaN(r.pct);
      track.classList.toggle("hidden", !hasPct);
      if (hasPct) track.querySelector("[data-lock-run-bar]").style.width = Math.max(2, Math.min(100, r.pct)) + "%";
    } else if (lastRun) {
      runEl.classList.remove("hidden");
      runEl.classList.add("is-done");
      spinner.classList.add("hidden");
      done.classList.remove("hidden");
      track.classList.add("hidden");
      runEl.querySelector("[data-lock-run-title]").textContent = lastRun.title + " · finished";
      runEl.querySelector("[data-lock-run-status]").textContent = "Done while the screen was locked.";
    } else {
      runEl.classList.add("hidden");
    }
  }

  function lock() {
    if (!enabled() || isLocked()) return;
    if (!dlg) build();
    document.querySelectorAll(".automechanika-sidebar details[open]").forEach(function (d) { d.removeAttribute("open"); });
    sessionStorage.setItem(KEY.locked, "1");
    dlg.querySelector("[data-lock-context]").textContent = contextLine();
    lastRun = null;
    renderPeople();
    paintRunning();
    runTimer = setInterval(paintRunning, 400);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    dlg.showModal();
    show("who");
  }

  function isLocked() { return !!(dlg && dlg.open); }

  function unlock(m) {
    var before = current();
    var running = runningNow();
    setCurrent(m.id);
    sessionStorage.removeItem(KEY.locked);
    clearInterval(runTimer);
    dlg.classList.add("is-leaving");
    setTimeout(function () {
      dlg.classList.remove("is-leaving");
      dlg.close();
      applyIdentity();
      var msg = m.id === before.id ? "Welcome back, " + m.name.split(" ")[0] : "Now working as " + m.name;
      if (m.id !== before.id && running) msg += " · " + running.title + " keeps running";
      toast(msg);
      lastActivity = Date.now();
    }, 160);
  }

  // ---------- toast ----------
  var toastEl, toastTimer;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "showcase-qs-toast";
      toastEl.setAttribute("role", "status");
      document.body.appendChild(toastEl);
    }
    toastEl.innerHTML = avatarHtml(current()) + "<span>" + esc(msg) + "</span>";
    toastEl.classList.remove("is-on"); void toastEl.offsetWidth; toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-on"); }, 3600);
  }

  // ---------- inactivity ----------
  var lastActivity = Date.now();
  ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(function (ev) {
    window.addEventListener(ev, function () { if (!isLocked()) lastActivity = Date.now(); }, { capture: true, passive: true });
  });
  setInterval(function () {
    var ms = lockAfterMs();
    if (!enabled() || !ms || isLocked() || document.hidden) return;
    if (Date.now() - lastActivity >= ms) lock();
  }, 1000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) lastActivity = Date.now(); });

  // ---------- wiring ----------
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-qs-lock]");
    if (!btn) return;
    e.preventDefault();
    lock();
  });
  // Settings changed in another tab, or on the Settings page itself.
  window.addEventListener("storage", function (e) { if (e.key === KEY.on) applyIdentity(); });

  window.ShowcaseQuickSwitch = {
    mechanics: MECHANICS,
    current: current,
    signedIn: signedIn,
    markSignedIn: markSignedIn,
    setCurrent: setCurrent,
    enabled: enabled,
    lock: lock,
    refresh: applyIdentity,
    avatarHtml: avatarHtml
  };

  wrapLiveSession();
  applyIdentity();
  if (enabled() && sessionStorage.getItem(KEY.locked) === "1") lock_restore();
  document.addEventListener("DOMContentLoaded", function () { wrapLiveSession(); applyIdentity(); });

  function lock_restore() {
    sessionStorage.removeItem(KEY.locked); // lock() sets it again
    lock();
  }
})();
