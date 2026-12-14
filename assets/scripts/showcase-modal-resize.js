// Smooth height changes for every modal on the page (showcase). Modals switch content by toggling
// `hidden` on their states (searching → connecting → found, tabs, …), so their box used to jump to
// the new height. This glides it there instead, and fades in what just appeared.
//
// Works from the outside: it watches each .modal-box for changes and animates the height, so the
// modals' own scripts stay untouched. Self-contained: to use it in another folder, load this one
// file after the page's modals (e.g. at the end of the folder's app layout).
// Off for people who ask for reduced motion: the modal then resizes instantly, as before.
(function () {
  var DURATION = 320;
  var EASING = "cubic-bezier(0.2, 0, 0, 1)";

  function setup(box) {
    var dialog = box.closest("dialog");
    if (!dialog) return;
    var lastHeight = null; // height as last seen while open; null = just opened
    var running = null;
    var savedOverflow = null; // the box's own overflow while an animation has it hidden

    function isOpen() {
      return dialog.open;
    }

    function wasHidden(m) {
      return m.attributeName === "class" && / hidden( |$)|^hidden( |$)/.test(" " + (m.oldValue || "")) &&
        !m.target.classList.contains("hidden");
    }

    function onChange(mutations) {
      if (!isOpen()) {
        lastHeight = null;
        return;
      }
      // Our own overflow switch on the box itself is not a content change.
      var relevant = mutations.filter(function (m) {
        return !(m.target === box && m.attributeName === "style");
      });
      if (!relevant.length) return;

      var from = lastHeight;
      if (running) {
        from = box.getBoundingClientRect().height; // mid-animation: continue from where it is
        running.cancel();
        running = null;
      }
      var to = box.getBoundingClientRect().height;
      lastHeight = to;
      if (from === null || Math.abs(to - from) < 2) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      // No scrollbar while the box glides. The box's own overflow is saved once, before the first
      // of any back-to-back animations: a cancelled animation's handler fires late (async), so
      // restoring per animation used to turn scrolling back on halfway through the next one and
      // flash a scrollbar (e.g. Connecting → Connecting to vehicle on Quick Connect).
      if (savedOverflow === null) savedOverflow = box.style.overflow;
      box.style.overflow = "hidden";
      running = box.animate([{ height: from + "px" }, { height: to + "px" }], { duration: DURATION, easing: EASING });
      var anim = running;
      anim.onfinish = anim.oncancel = function () {
        if (running !== anim && running) return; // a newer animation owns the box now
        if (running === anim) running = null;
        box.style.overflow = savedOverflow;
        savedOverflow = null;
      };

      // Fade in what just appeared, slightly after the box starts making room for it.
      relevant.filter(wasHidden).forEach(function (m) {
        m.target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 100, easing: "ease-out", fill: "backwards" });
      });
    }

    new MutationObserver(onChange).observe(box, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden"],
      attributeOldValue: true
    });
    // Opening or closing: start fresh, so the modal never animates from its previous visit's size.
    new MutationObserver(function () {
      lastHeight = isOpen() ? box.getBoundingClientRect().height : null;
    }).observe(dialog, { attributes: true, attributeFilter: ["open"] });
  }

  function init() {
    document.querySelectorAll("dialog .modal-box").forEach(setup);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
