// Showcase Garage: a Symptom Check added to a repair order ("Add to RO-…" at the end of the check,
// showcase-symptom-check.js) shows in that repair order's detail, under Work requested. Read from
// sessionStorage, like the rest of the prototype's in-session state.
// Also handles ?ro=<vehicle id> ("View in Garage"): opens that repair order.
(function () {
  "use strict";

  var FINDINGS_KEY = "showcase-symptom-check-findings";
  // Same sparkle as icon.njk's sparkle.svg: the summary is AI-ranked.
  var SPARKLE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-3 h-3 shrink-0" aria-hidden="true"><path d="M12 2c.44 3.07 1.1 5.24 2.03 6.5C15.06 9.86 16.87 10.7 19.5 11c-2.63.3-4.44 1.14-5.47 2.5-.93 1.26-1.59 3.43-2.03 6.5-.44-3.07-1.1-5.24-2.03-6.5C8.94 12.14 7.13 11.3 4.5 11c2.63-.3 4.44-1.14 5.47-2.5C10.9 7.24 11.56 5.07 12 2Z"/></svg>';

  function esc(text) {
    return String(text).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; });
  }

  var findings = {};
  try { findings = JSON.parse(sessionStorage.getItem(FINDINGS_KEY) || "{}"); } catch (e) {}

  document.querySelectorAll("[data-sc-findings]").forEach(function (el) {
    var f = findings[el.getAttribute("data-sc-findings")];
    if (!f) return;
    el.classList.add("showcase-ai-ui");
    el.innerHTML =
      '<div class="flex items-center justify-between gap-3">' +
        '<p class="text-xs text-base-content/50 flex items-center gap-1.5"><span class="text-primary">' + SPARKLE + "</span>Symptom check</p>" +
        '<p class="text-xs text-base-content/50">Added ' + esc(f.savedAt.replace("Today", "today")) + "</p>" +
      "</div>" +
      "<div>" +
        '<p class="text-xs font-semibold uppercase tracking-wide text-base-content/60 mb-2">Likely causes <span class="font-normal normal-case tracking-normal text-base-content/50">· ' + esc(f.confidence.toLowerCase()) + "</span></p>" +
        '<ol class="showcase-ai-numlist is-tight">' +
          f.causes.map(function (c, i) { return '<li><span class="showcase-ai-num">' + (i + 1) + "</span><span>" + esc(c) + "</span></li>"; }).join("") + "</ol>" +
      "</div>" +
      "<div>" +
        '<p class="text-xs font-semibold uppercase tracking-wide text-base-content/60 mb-2">Check first</p>' +
        '<ol class="showcase-ai-numlist">' +
          f.checks.map(function (c, i) { return '<li><span class="showcase-ai-num">' + (i + 1) + '</span><span><span class="font-medium text-base-content">' + esc(c.short) + ":</span> " + esc(c.check) + "</span></li>"; }).join("") + "</ol>" +
      "</div>" +
      '<details class="group">' +
        '<summary class="text-xs text-base-content/60 hover:text-base-content cursor-pointer list-none [&::-webkit-details-marker]:hidden">' +
          '<span class="group-open:hidden">Show the ' + f.answers.length + " answers</span><span class=\"hidden group-open:inline\">Hide the answers</span></summary>" +
        '<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm mt-2">' +
          f.answers.map(function (a) { return '<dt class="text-base-content/50">' + esc(a.label) + '</dt><dd class="text-base-content">' + esc(a.value) + "</dd>"; }).join("") +
        "</dl>" +
      "</details>" +
      '<p class="text-xs text-base-content/50">Suggestions to narrow things down, not a diagnosis.</p>';
    el.classList.remove("hidden");
    el.classList.add("flex");
  });

  // "View in Garage" from the check: open that repair order (garage.js handles the row click).
  var ro = new URLSearchParams(window.location.search).get("ro");
  if (ro) {
    var row = Array.prototype.filter.call(document.querySelectorAll(".repair-order-row"), function (r) {
      return r.getAttribute("data-vehicle-id") === ro;
    })[0];
    if (row) {
      row.click();
      row.scrollIntoView({ block: "nearest" });
    }
  }
})();
