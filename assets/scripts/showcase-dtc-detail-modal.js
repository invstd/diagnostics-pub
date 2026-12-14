// SHOWCASE COPY of dtc-detail-modal.js (13 Dec 2026): AI Assist as an open panel with ranked cause
// rows (bar + share) that expand into the component test / breakdown. See src/showcase/PLAN.md.
// DTC drill-down modal — populates dtc-detail-modal.njk from window.AutocomDtcLibrary at click
// time. See that file's header comment for the overall shape/intent.
(function () {
  const dialog = document.getElementById('dtc-detail-dialog');
  if (!dialog) return;

  const codeEl = dialog.querySelector('[data-dtc-code]');
  const titleEl = dialog.querySelector('[data-dtc-code-title]');
  const tagsEl = dialog.querySelector('[data-dtc-tags]');
  const summaryEl = dialog.querySelector('[data-dtc-summary]');
  const ecuRow = dialog.querySelector('[data-dtc-ecu-row]');
  const ecuEl = dialog.querySelector('[data-dtc-ecu]');
  const categoryRow = dialog.querySelector('[data-dtc-category-row]');
  const categoryEl = dialog.querySelector('[data-dtc-category]');
  const statusRow = dialog.querySelector('[data-dtc-status-row]');
  const statusEl = dialog.querySelector('[data-dtc-status]');
  const detailsEl = dialog.querySelector('[data-dtc-details]');
  const statusNoteEl = dialog.querySelector('[data-dtc-status-note]');
  const statusNoteTextEl = dialog.querySelector('[data-dtc-status-note-text]');
  const freezeFrameBody = dialog.querySelector('[data-dtc-freeze-frame-body]');
  const additionalInfoWrap = dialog.querySelector('[data-dtc-additional-info-wrap]');
  const additionalInfoBody = dialog.querySelector('[data-dtc-additional-info-body]');
  const causesList = dialog.querySelector('[data-dtc-causes-list]');
  const aiSection = dialog.querySelector('[data-dtc-ai]');
  const summaryWrap = dialog.querySelector('[data-dtc-summary-wrap]');
  const causesWrap = dialog.querySelector('[data-dtc-causes-wrap]');
  const referenceValuesWrap = dialog.querySelector('[data-dtc-reference-values-wrap]');
  const referenceValuesList = dialog.querySelector('[data-dtc-reference-values-list]');
  const notesWrap = dialog.querySelector('[data-dtc-notes-wrap]');
  const notesList = dialog.querySelector('[data-dtc-notes-list]');

  // Accordion: plain show/hide, no daisyUI radio/checkbox collapse needed for a handful of sections.
  dialog.querySelectorAll('[data-accordion-toggle]').forEach(function (toggle) {
    toggle.addEventListener('click', function () {
      const section = toggle.closest('[data-accordion]');
      const content = section.querySelector('[data-accordion-content]');
      const chevron = toggle.querySelector('svg');
      const isOpen = !content.classList.contains('hidden');
      content.classList.toggle('hidden', isOpen);
      if (chevron) chevron.style.transform = isOpen ? '' : 'rotate(180deg)';
    });
  });

  function connectorDiagramSvg(pinCount, highlightPins) {
    const spacing = 28;
    const width = spacing * (pinCount - 1) + 40;
    const highlighted = new Set(highlightPins || []);
    let pins = '';
    for (let i = 0; i < pinCount; i++) {
      const pinNum = i + 1;
      const x = 20 + i * spacing;
      const isHighlighted = highlighted.has(pinNum);
      pins += '<g>' +
        '<circle cx="' + x + '" cy="34" r="7" fill="none" stroke="currentColor" stroke-width="2" class="' + (isHighlighted ? 'text-primary' : 'text-base-content/40') + '"/>' +
        '<text x="' + x + '" y="52" text-anchor="middle" font-size="9" fill="currentColor" class="' + (isHighlighted ? 'text-primary font-semibold' : 'text-base-content/50') + '">' + pinNum + '</text>' +
        '</g>';
    }
    return '<svg viewBox="0 0 ' + width + ' 56" class="w-full h-auto text-base-content" aria-hidden="true">' +
      '<path d="M6 8 H' + (width - 6) + ' L' + (width - 14) + ' 42 H14 Z" fill="none" stroke="currentColor" stroke-width="2" class="text-base-content/20"/>' +
      pins +
      '</svg>';
  }

  // Active/Pending = current in some form → error/warning-toned; Stored/Intermittent/Unknown =
  // historical or unconfirmed → neutral. Matches the severity language used everywhere else in
  // this app (see diagnostics-dashboard.js's badge classes).
  const STATUS_BADGE_CLASS = {
    Active: 'badge-error',
    Pending: 'badge-warning',
    Intermittent: 'badge-warning',
    Stored: 'badge-ghost',
    Unknown: 'badge-ghost'
  };

  function renderKeyValueRows(tbody, rows) {
    tbody.innerHTML = '';
    (rows || []).forEach(function (r) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td class="text-base-content/60">' + r.label + '</td>' +
        '<td class="font-medium">' + r.value + '</td>';
      tbody.appendChild(tr);
    });
  }

  function renderFreezeFrame(fields) {
    freezeFrameBody.innerHTML = '';
    (fields || []).forEach(function (f) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td class="text-base-content/60">' + f.label + '</td>' +
        '<td class="font-medium">' + f.value + '</td>' +
        '<td class="text-base-content/50">' + (f.unit || '') + '</td>';
      freezeFrameBody.appendChild(tr);
    });
  }

  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  // Component test, inside its cause row: short checklist, connector, expected result, pinout.
  function componentTestHtml(test) {
    return '<div class="flex flex-col gap-3">' +
      '<p class="text-xs text-base-content/60">' + esc(test.subtitle || test.title) + '</p>' +
      '<ul class="showcase-ai-checklist !mt-0">' + (test.steps || []).map(function (st) {
        return '<li><label><input type="checkbox" class="checkbox checkbox-xs" /><span>' + esc(st) + '</span></label></li>';
      }).join('') + '</ul>' +
      '<div class="flex justify-center"><div class="w-48">' + connectorDiagramSvg(test.pinCount, test.highlightPins) + '</div></div>' +
      '<p class="showcase-dtc-expect"><span class="font-semibold text-base-content">Expected: ' + esc(test.expectedRange) + '.</span> Otherwise: ' + esc(test.failMessage) + '</p>' +
      '<table class="showcase-ai-table"><thead><tr><th>Pin</th><th>Signal</th></tr></thead><tbody>' +
        (test.pinout || []).map(function (p) {
          const on = (test.highlightPins || []).includes(p.pin);
          return '<tr' + (on ? ' class="is-on"' : '') + '><th scope="row">' + p.pin + '</th><td>' + esc(p.label) + '</td></tr>';
        }).join('') +
      '</tbody></table>' +
    '</div>';
  }

  function breakdownHtml(cause) {
    return '<div><p class="showcase-dtc-ai-label">Within ' + esc(cause.name.toLowerCase()) + '</p>' +
      '<table class="showcase-ai-table showcase-dtc-breakdown"><tbody>' + cause.breakdown.map(function (b) {
        return '<tr><th scope="row">' + esc(b.name) + '</th><td class="text-right">' + b.percent + '%</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  const CHEVRON = '<svg class="w-4 h-4 shrink-0 showcase-dtc-cause-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  // Ranked rows: number, cause, a bar for its share of repairs, the share in grey. A cause with a
  // component test or a finer breakdown expands in place (one open at a time).
  function renderCauses(causes) {
    causesList.innerHTML = '';
    const list = causes || [];
    causesWrap.classList.toggle('hidden', !list.length);
    list.forEach(function (cause, i) {
      const expandable = !!(cause.componentTest || (cause.breakdown && cause.breakdown.length));
      const top = i === 0 && list.length > 1 && cause.faultFrequency > list[1].faultFrequency;
      const item = document.createElement('div');
      item.className = 'showcase-dtc-cause';
      item.innerHTML =
        '<' + (expandable ? 'button type="button" aria-expanded="false"' : 'div') + ' class="showcase-dtc-cause-row">' +
          '<span class="showcase-ai-num">' + (i + 1) + '</span>' +
          '<span class="flex-1 min-w-0">' +
            '<span class="flex items-baseline justify-between gap-3">' +
              '<span class="text-sm font-medium text-base-content text-left">' + esc(cause.name) +
                (top ? ' <span class="showcase-dtc-top">Most likely</span>' : '') + '</span>' +
              '<span class="text-xs text-base-content/55 shrink-0">' + cause.faultFrequency + '%</span>' +
            '</span>' +
            '<span class="showcase-dtc-bar"><i style="width:' + Math.max(2, Math.min(100, cause.faultFrequency)) + '%"></i></span>' +
            (expandable ? '<span class="block text-xs text-base-content/55 mt-1 text-left">' + (cause.componentTest ? 'Component test' : 'Breakdown') + '</span>' : '') +
          '</span>' +
          (expandable ? CHEVRON : '<span class="w-4 shrink-0"></span>') +
        '</' + (expandable ? 'button' : 'div') + '>' +
        (expandable ? '<div class="showcase-dtc-cause-detail hidden">' +
          (cause.componentTest ? componentTestHtml(cause.componentTest) : '') +
          (cause.breakdown && cause.breakdown.length ? breakdownHtml(cause) : '') +
        '</div>' : '');
      if (expandable) {
        const btn = item.querySelector('.showcase-dtc-cause-row');
        const detail = item.querySelector('.showcase-dtc-cause-detail');
        btn.addEventListener('click', function () {
          const open = detail.classList.contains('hidden');
          causesList.querySelectorAll('.showcase-dtc-cause').forEach(function (other) {
            const d = other.querySelector('.showcase-dtc-cause-detail');
            const b = other.querySelector('button.showcase-dtc-cause-row');
            if (d) d.classList.add('hidden');
            if (b) b.setAttribute('aria-expanded', 'false');
            other.classList.remove('is-open');
          });
          if (open) {
            detail.classList.remove('hidden');
            btn.setAttribute('aria-expanded', 'true');
            item.classList.add('is-open');
            item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
      }
      causesList.appendChild(item);
    });
  }

  function renderReferenceValues(referenceValues) {
    if (!referenceValues || !referenceValues.length) {
      referenceValuesWrap.classList.add('hidden');
      return;
    }
    referenceValuesWrap.classList.remove('hidden');
    referenceValuesList.innerHTML = '';
    referenceValues.forEach(function (cond) {
      const section = document.createElement('div');
      section.className = 'border border-base-200 rounded-box overflow-hidden';
      const flagged = !!(cond.hasData && cond.hasIssue);
      section.innerHTML =
        '<button type="button" class="w-full flex items-center justify-between px-3 py-2 text-sm font-medium text-base-content cursor-pointer" data-ref-toggle>' +
          '<span>' + cond.condition + '</span>' +
          '<span class="flex items-center gap-2">' +
            (flagged ? '<span class="badge badge-error badge-xs">!</span>' : '') +
            '<svg class="w-4 h-4 shrink-0 text-base-content/50 transition-transform" data-ref-chevron viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>' +
          '</span>' +
        '</button>' +
        '<div class="hidden px-3 pb-3 flex flex-col" data-ref-content></div>';
      const content = section.querySelector('[data-ref-content]');
      if (cond.hasData && cond.params && cond.params.length) {
        cond.params.forEach(function (p) {
          const row = document.createElement('div');
          row.className = 'flex items-center justify-between gap-3 py-2 border-b border-base-200 last:border-b-0 text-sm';
          row.innerHTML =
            '<span class="min-w-0">' +
              '<span class="block text-base-content">' + p.label + '</span>' +
              (p.sublabel ? '<span class="block text-xs text-base-content/50">' + p.sublabel + '</span>' : '') +
            '</span>' +
            '<span class="text-right shrink-0">' +
              '<span class="inline-flex items-baseline gap-1.5">' +
                (p.status ? '<span class="badge badge-error badge-outline badge-xs">' + p.status + '</span>' : '') +
                '<span class="font-semibold text-error">' + p.value + '</span>' +
              '</span>' +
              (p.normalRange ? '<span class="block text-xs text-base-content/50">' + p.normalRange + '</span>' : '') +
            '</span>';
          content.appendChild(row);
        });
      } else {
        content.innerHTML = '<p class="text-xs text-base-content/50 py-2">No reference data recorded for this condition.</p>';
      }
      const toggle = section.querySelector('[data-ref-toggle]');
      const chevron = section.querySelector('[data-ref-chevron]');
      toggle.addEventListener('click', function () {
        const isOpen = !content.classList.contains('hidden');
        content.classList.toggle('hidden', isOpen);
        chevron.style.transform = isOpen ? '' : 'rotate(180deg)';
      });
      referenceValuesList.appendChild(section);
    });
  }

  function renderNotes(notes) {
    if (!notes || !notes.length) {
      notesWrap.classList.add('hidden');
      return;
    }
    notesWrap.classList.remove('hidden');
    notesList.innerHTML = '';
    notes.forEach(function (n) {
      const card = document.createElement('div');
      card.className = 'border border-base-200 rounded-box p-3';
      card.innerHTML =
        '<div class="flex items-center justify-between gap-2 mb-1">' +
          '<span class="flex items-center gap-1 text-sm font-medium text-base-content">' +
            n.author +
            (n.verified ? '<svg class="w-3.5 h-3.5 text-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Verified"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>' : '') +
          '</span>' +
          '<span class="text-xs text-base-content/50 shrink-0">' + n.timestamp + '</span>' +
        '</div>' +
        '<p class="text-sm text-base-content/80 mb-2">' + n.text + '</p>' +
        '<div class="flex items-center gap-4 text-xs text-base-content/60">' +
          '<span class="flex items-center gap-1">▲ ' + n.upvotes + '</span>' +
          '<span class="flex items-center gap-1">▽ ' + n.downvotes + '</span>' +
        '</div>';
      notesList.appendChild(card);
    });
  }

  window.openDtcDetailModal = function (code, systemId) {
    // Vehicle-type-scoped, same as diagnostics-dashboard.js's getDtcLibraryForVehicleType — Cars
    // and Trucks can both have an "engine" systemId that isn't the same real system.
    const isTrucksMode = localStorage.getItem('automechanika-vehicle-type') === 'trucks';
    const library = (window.AutocomDtcLibrary || {})[isTrucksMode ? 'trucks' : 'cars'] || {};
    const entries = library[systemId] || [];
    const entry = entries.find(function (e) { return e.code === code; });
    if (!entry) return;

    codeEl.textContent = entry.code;
    titleEl.textContent = entry.title;
    tagsEl.innerHTML = '';
    (entry.tags || []).forEach(function (tag) {
      const span = document.createElement('span');
      span.className = tag.variant ? `badge badge-sm badge-${tag.variant}` : 'badge badge-sm badge-outline';
      span.textContent = tag.label;
      tagsEl.appendChild(span);
    });

    if (entry.ecu) { ecuEl.textContent = entry.ecu; ecuRow.classList.remove('hidden'); } else { ecuRow.classList.add('hidden'); }
    if (entry.systemCategory) { categoryEl.textContent = entry.systemCategory; categoryRow.classList.remove('hidden'); } else { categoryRow.classList.add('hidden'); }
    if (entry.status) {
      statusEl.textContent = entry.status;
      statusEl.className = 'badge badge-sm ' + (STATUS_BADGE_CLASS[entry.status] || 'badge-ghost');
      statusRow.classList.remove('hidden');
    } else { statusRow.classList.add('hidden'); }
    if (entry.details) { detailsEl.textContent = entry.details; detailsEl.classList.remove('hidden'); } else { detailsEl.classList.add('hidden'); }
    if (entry.statusNote) {
      statusNoteTextEl.textContent = entry.statusNote;
      statusNoteEl.classList.remove('hidden');
    } else { statusNoteEl.classList.add('hidden'); }

    summaryEl.textContent = entry.summary || '';
    summaryWrap.classList.toggle('hidden', !entry.summary);

    renderFreezeFrame(entry.freezeFrame);
    if (entry.additionalInfo && entry.additionalInfo.length) {
      renderKeyValueRows(additionalInfoBody, entry.additionalInfo);
      additionalInfoWrap.classList.remove('hidden');
    } else {
      additionalInfoWrap.classList.add('hidden');
    }
    renderCauses(entry.causes);
    renderReferenceValues(entry.referenceValues);
    renderNotes(entry.notes);
    aiSection.classList.toggle('hidden', !entry.summary && !(entry.causes || []).length);

    // All sections start collapsed, matching the source app's default state.
    dialog.querySelectorAll('[data-accordion-content]').forEach(function (c) { c.classList.add('hidden'); });
    dialog.querySelectorAll('[data-accordion-toggle] svg').forEach(function (svg) { svg.style.transform = ''; });

    dialog.showModal();
  };
})();
