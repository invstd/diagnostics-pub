(function () {
  "use strict";
  // Showcase Technical Data page (src/showcase/tech-data.njk): category list → content pane,
  // ?cat= deep links, recent-search chips, the vehicle line for Cars/Trucks, and the wiring
  // diagram's zoom / expand / print (the inline counterpart of tech-data-wiring-diagram.js, which
  // works on the shared modal).
  var root = document.querySelector("[data-showcase-tech-data]");
  if (!root) return;

  // ---- Vehicle line: Trucks mode shows the truck the wiring sample was drawn from. ----
  if (localStorage.getItem("automechanika-vehicle-type") === "trucks") {
    var set = function (sel, text) {
      root.querySelectorAll(sel).forEach(function (el) { el.textContent = text; });
    };
    set("[data-tech-data-vehicle-name]", "MAN TGX (2022)");
    set("[data-tech-data-vehicle-detail]", "D2676 · 12.4L");
    set("[data-tech-data-breadcrumb-vehicle]", "MAN TGX (20-24)");
    set("[data-tech-data-breadcrumb-module]", "Door Module (DIOC)");
  }

  // ---- Categories ----
  var tabs = Array.prototype.slice.call(root.querySelectorAll("[data-tech-data-tab]"));
  var panes = Array.prototype.slice.call(root.querySelectorAll("[data-tech-data-pane]"));
  var ids = tabs.map(function (t) { return t.getAttribute("data-tech-data-tab"); });

  function show(id, updateUrl) {
    if (ids.indexOf(id) === -1) id = ids[0];
    tabs.forEach(function (t) {
      var active = t.getAttribute("data-tech-data-tab") === id;
      t.classList.toggle("bg-base-200", active);
      t.setAttribute("aria-selected", active ? "true" : "false");
      if (active && t.scrollIntoView && window.innerWidth < 1024) {
        t.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    });
    panes.forEach(function (p) {
      p.classList.toggle("hidden", p.getAttribute("data-tech-data-pane") !== id);
    });
    if (id !== "wiring") setExpanded(false);
    if (updateUrl) {
      var url = new URL(window.location.href);
      url.searchParams.set("cat", id);
      history.replaceState(null, "", url);
    }
  }

  tabs.forEach(function (t) {
    t.addEventListener("click", function () { show(t.getAttribute("data-tech-data-tab"), true); });
  });
  root.querySelectorAll("[data-tech-data-goto]").forEach(function (chip) {
    chip.addEventListener("click", function () { show(chip.getAttribute("data-tech-data-goto"), true); });
  });

  // ---- Wiring diagram: zoom ----
  var ZOOM_MIN = 1, ZOOM_MAX = 2, ZOOM_STEP = 0.25, zoom = 1;
  var zoomEl = root.querySelector("[data-tech-data-diagram-zoom]");
  var zoomOut = root.querySelector("[data-tech-data-zoom-out]");
  var zoomIn = root.querySelector("[data-tech-data-zoom-in]");
  var zoomLevel = root.querySelector("[data-tech-data-zoom-level]");
  function applyZoom() {
    // Width, not transform: a scaled element keeps its layout size, so the zoomed-in left edge
    // couldn't be scrolled to. A wider box makes the viewport scroll both ways.
    if (zoomEl) zoomEl.style.width = zoom * 100 + "%";
    if (zoomLevel) zoomLevel.textContent = Math.round(zoom * 100) + "%";
    if (zoomOut) zoomOut.disabled = zoom <= ZOOM_MIN;
    if (zoomIn) zoomIn.disabled = zoom >= ZOOM_MAX;
  }
  if (zoomOut) zoomOut.addEventListener("click", function () { zoom = Math.max(ZOOM_MIN, zoom - ZOOM_STEP); applyZoom(); });
  if (zoomIn) zoomIn.addEventListener("click", function () { zoom = Math.min(ZOOM_MAX, zoom + ZOOM_STEP); applyZoom(); });

  // ---- Wiring diagram: expand (an overlay over the page; Escape or the button closes it) ----
  var diagram = root.querySelector("[data-tech-data-diagram]");
  var expandBtn = root.querySelector("[data-tech-data-expand]");
  var expandTip = root.querySelector("[data-tech-data-expand-tip]");
  var expandIcon = root.querySelector("[data-tech-data-expand-icon]");
  var collapseIcon = root.querySelector("[data-tech-data-collapse-icon]");
  function setExpanded(on) {
    if (!diagram) return;
    diagram.classList.toggle("showcase-diagram-expanded", on);
    if (expandIcon) expandIcon.classList.toggle("hidden", on);
    if (collapseIcon) collapseIcon.classList.toggle("hidden", !on);
    if (expandBtn) expandBtn.setAttribute("aria-label", on ? "Collapse" : "Expand");
    if (expandTip) expandTip.setAttribute("data-tip", on ? "Collapse" : "Expand");
  }
  if (expandBtn) {
    expandBtn.addEventListener("click", function () {
      setExpanded(!diagram.classList.contains("showcase-diagram-expanded"));
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && diagram && diagram.classList.contains("showcase-diagram-expanded")) setExpanded(false);
  });

  // ---- Wiring diagram: print only the diagram (showcase.css "Technical Data" print rules) ----
  var printBtn = root.querySelector("[data-tech-data-print]");
  if (printBtn) {
    printBtn.addEventListener("click", function () {
      document.documentElement.classList.add("showcase-print-diagram");
      window.print();
    });
  }
  window.addEventListener("afterprint", function () {
    document.documentElement.classList.remove("showcase-print-diagram");
  });

  applyZoom();
  show(new URLSearchParams(window.location.search).get("cat") || ids[0], false);
})();
