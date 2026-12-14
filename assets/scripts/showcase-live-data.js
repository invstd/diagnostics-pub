// Showcase: Live Data tab on the ECU detail page (ecu-detail.njk, [data-live]).
//
// Modelled on the real app's staging build (system-ecu/<id>/real-time-data/live-view/grid|list|graph):
// parameter list on the left (tick to add, max 5), Grid / List / Graph on the right, a readout bar
// (Mark, Save snapshot, session timer, Stop, Pause/Resume). The graph view stacks one chart per
// parameter (own colour, fixed physical scale with labels, time axis, soft fill, live dot); Merge
// overlays them on one chart (each scaled to its own range) with a value table; the time window is
// 10 sec / 1 min / All data.
//
// Values are simulated (same parameters as data-lists-library.js) but behave like signals, not
// noise: a shared engine-load profile (idle, part load, a blip now and then) drives the
// load-coupled parameters together (rpm, air flow, boost, pedal, rail pressure…), temperatures and
// levels drift slowly, the rest wander smoothly. Sampled at 4 Hz; drawn every frame so the graphs
// scroll smoothly instead of jumping.
(function () {
  const root = document.querySelector('[data-live]');
  if (!root) return;

  const params = new URLSearchParams(window.location.search);
  const systemId = params.get('systemId') || '';
  const vehicleId = params.get('vehicleId') || '';
  const isTrucksMode = localStorage.getItem('automechanika-vehicle-type') === 'trucks';
  const library = ((window.AutocomDataListsLibrary || {})[isTrucksMode ? 'trucks' : 'cars'] || {})[systemId] || [];
  if (!library.length) return;

  // This system has curated parameters: the live view replaces the old "View Live Data" button
  // (modal) and the static parameter list.
  root.classList.remove('hidden');
  ['[data-ecu-live-data-available]', '[data-ecu-pid-groups]', '[data-ecu-live-data-empty]'].forEach(function (sel) {
    const el = document.querySelector(sel);
    if (el) el.classList.add('hidden');
  });

  const MAX = 5;
  const SAMPLE_MS = 250;
  const MAX_POINTS = 4 * 60 * 10; // 10 minutes of history per parameter
  const COLORS = ['var(--live-c1)', 'var(--live-c2)', 'var(--live-c3)', 'var(--live-c4)', 'var(--live-c5)'];

  const el = {
    search: root.querySelector('[data-live-search]'),
    params: root.querySelector('[data-live-params]'),
    count: root.querySelector('[data-live-count]'),
    deselect: root.querySelector('[data-live-deselect]'),
    viewBtns: root.querySelectorAll('[data-live-view-btn]'),
    graphTools: root.querySelector('[data-live-graph-tools]'),
    merge: root.querySelector('[data-live-merge]'),
    mergeLabel: root.querySelector('[data-live-merge-label]'),
    windowSel: root.querySelector('[data-live-window]'),
    empty: root.querySelector('[data-live-empty]'),
    emptyTitle: root.querySelector('[data-live-empty-title]'),
    emptyText: root.querySelector('[data-live-empty-text]'),
    grid: root.querySelector('[data-live-grid]'),
    list: root.querySelector('[data-live-list]'),
    graphs: root.querySelector('[data-live-graphs]'),
    mark: root.querySelector('[data-live-mark]'),
    snapshot: root.querySelector('[data-live-snapshot]'),
    timer: root.querySelector('[data-live-timer]'),
    stop: root.querySelector('[data-live-stop]'),
    primary: root.querySelector('[data-live-primary]')
  };

  // ---------- Parameter models ----------
  const LOAD_RE = /(crankshaft speed|rpm|engine speed|mass air flow|air flow|boost|manifold|throttle|accelerator pedal|rail pressure|vnt|charging pressure|injection timing|fuel pump duty|torque|dosage|egr)/i;
  const SLOW_RE = /(temperature|level|atmospheric|battery voltage|soot|differential|contamination)/i;

  const models = library.map(function (p, i) {
    const n = p.noise || Math.max(Math.abs(p.base) * 0.05, 0.5);
    const kind0 = p.kind === 'counter' ? 'counter' : LOAD_RE.test(p.label) ? 'load' : SLOW_RE.test(p.label) ? 'slow' : 'wander';
    const kind = kind0;
    const isLoad = kind === 'load';
    let lo = p.base - (isLoad ? 2.4 : 2.5) * n;
    let hi = p.base + (isLoad ? 3.4 : 2.5) * n;
    if (p.base >= 0 && lo < 0) lo = 0;
    if (p.unit === '%') { lo = Math.max(lo, 0); hi = Math.min(hi, 100); }
    const span = hi - lo;
    const decimals = p.kind === 'counter' ? (p.unit === 'count' ? 0 : 1) : span >= 100 ? 0 : span >= 4 ? 1 : 2;
    // Load-coupled parameters each follow the load with their own lag and strength (throttle
    // leads, boost and air flow trail it), so merged lines don't sit exactly on top of each other.
    const lag = /throttle|pedal/i.test(p.label) ? 0.15 : 0.35 + ((i * 0.37) % 1.1);
    const gain = 0.75 + ((i * 0.29) % 0.5);
    return { index: i, label: p.label, unit: p.unit || '', base: p.base, noise: n, kind: kind, lo: lo, hi: hi, decimals: decimals, lag: lag, gain: gain };
  });

  // Shared engine load (0..1): holds a target for a few seconds, then moves to a new one with a
  // first-order lag, so load-coupled signals ramp, settle and step together.
  const load = { value: 0.12, target: 0.12, holdUntil: 2 };
  const LOAD_LEVELS = [0.1, 0.1, 0.3, 0.45, 0.6, 0.9];
  function stepLoad(t) {
    if (t >= load.holdUntil) {
      // A new level that is clearly different from the current one (no invisible "changes").
      const options = LOAD_LEVELS.filter(function (l) { return Math.abs(l - load.target) > 0.2; });
      load.target = options[Math.floor(Math.random() * options.length)];
      load.holdUntil = t + 3 + Math.random() * 5;
    }
    const tau = load.target > load.value ? 0.7 : 1.6; // rises faster than it falls
    load.value += (load.target - load.value) * (SAMPLE_MS / 1000) / tau;
  }

  function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }

  function nextValue(m, s, t) {
    const dt = SAMPLE_MS / 1000;
    if (m.kind === 'counter') {
      return s.value + (m.unit === 'count' ? (Math.random() < 0.004 ? 1 : 0) : 0.02 * dt * (0.5 + Math.random()));
    }
    // Smooth wander (Ornstein–Uhlenbeck): pulled back to 0, nudged by noise.
    const tau = m.kind === 'slow' ? 18 : 2.5;
    const amp = m.kind === 'slow' ? 0.5 : m.kind === 'load' ? 0.12 : 0.7;
    s.ou += (-s.ou / tau) * dt + gauss() * Math.sqrt(dt) * 0.7;
    let v = m.base + s.ou * m.noise * amp;
    if (m.kind === 'load') {
      s.load = s.load == null ? load.value : s.load + (load.value - s.load) * Math.min(1, dt / m.lag);
      v += m.noise * 4.5 * m.gain * (s.load - 0.4);
    }
    v += gauss() * m.noise * (m.kind === 'slow' ? 0.02 : 0.04); // sensor jitter
    if (m.unit === '%') v = Math.min(100, Math.max(0, v));
    if (m.base >= 0) v = Math.max(0, v);
    return v;
  }

  // ---------- State ----------
  let selected = []; // model indices, in selection order
  const series = {}; // model index -> { t: [], v: [], value, min, max, ou, color }
  let view = 'grid';
  let merged = false;
  let windowSec = 10;
  let mode = 'idle'; // idle | running | paused | stopped
  let simT = 0; // seconds of readout
  let lastSampleAt = 0; // performance.now() of the last sample (for smooth scrolling)
  let sampleTimer = null;
  let marks = [];

  function fmt(m, v) {
    if (v == null || isNaN(v)) return '—';
    return v.toLocaleString('en-US', { minimumFractionDigits: m.decimals, maximumFractionDigits: m.decimals });
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }
  function colorFor(idx) {
    const slot = selected.indexOf(idx);
    return series[idx] && series[idx].color || COLORS[(slot < 0 ? 0 : slot) % COLORS.length];
  }
  function freeColor() {
    const used = selected.map(function (i) { return series[i] && series[i].color; });
    return COLORS.find(function (c) { return used.indexOf(c) === -1; }) || COLORS[0];
  }

  // ---------- Parameter list ----------
  function renderParams() {
    const q = (el.search.value || '').toLowerCase();
    el.params.innerHTML = '';
    models.forEach(function (m) {
      if (q && m.label.toLowerCase().indexOf(q) === -1) return;
      const on = selected.indexOf(m.index) !== -1;
      const full = !on && selected.length >= MAX;
      const row = document.createElement('label');
      row.className = 'showcase-live-param' + (on ? ' is-on' : '') + (full ? ' is-full' : '');
      row.innerHTML = '<input type="checkbox" class="checkbox checkbox-xs checkbox-primary" ' + (on ? 'checked ' : '') + (full ? 'disabled ' : '') + '/>' +
        (on ? '<span class="showcase-live-dot" style="--c:' + colorFor(m.index) + '"></span>' : '') +
        '<span class="flex-1 min-w-0 truncate" title="' + m.label + '">' + m.label + '</span>' +
        '<span class="showcase-live-unit">' + m.unit + '</span>';
      row.querySelector('input').addEventListener('change', function (e) { toggleParam(m.index, e.target.checked); });
      el.params.appendChild(row);
    });
  }

  function toggleParam(idx, on) {
    if (on && selected.indexOf(idx) === -1 && selected.length < MAX) {
      series[idx] = { t: [], v: [], value: null, min: null, max: null, ou: 0, color: freeColor() };
      selected.push(idx);
    } else if (!on) {
      selected = selected.filter(function (i) { return i !== idx; });
      delete series[idx];
    }
    if (!selected.length && mode !== 'idle') stopReadout(true);
    renderParams();
    buildViews();
    syncControls();
  }

  // ---------- Readout ----------
  function sample() {
    simT += SAMPLE_MS / 1000;
    stepLoad(simT);
    selected.forEach(function (idx) {
      const m = models[idx], s = series[idx];
      const v = s.value == null ? (m.kind === 'counter' ? m.base : nextValue(m, s, simT)) : nextValue(m, s, simT);
      s.value = v;
      s.min = s.min == null ? v : Math.min(s.min, v);
      s.max = s.max == null ? v : Math.max(s.max, v);
      s.t.push(simT); s.v.push(v);
      if (s.t.length > MAX_POINTS) { s.t.shift(); s.v.shift(); }
    });
    lastSampleAt = performance.now();
    el.timer.textContent = fmtTime(simT);
    updateValues();
  }

  function startReadout() {
    if (mode === 'stopped' || mode === 'idle') {
      simT = 0; marks = [];
      selected.forEach(function (idx) { const c = series[idx].color; series[idx] = { t: [], v: [], value: null, min: null, max: null, ou: 0, color: c }; });
      load.value = 0.12; load.target = 0.12; load.holdUntil = 2;
      buildViews();
    }
    mode = 'running';
    sample();
    sampleTimer = setInterval(sample, SAMPLE_MS);
    syncControls();
  }
  function pauseReadout() {
    clearInterval(sampleTimer); sampleTimer = null;
    mode = 'paused';
    syncControls();
  }
  function stopReadout(silent) {
    clearInterval(sampleTimer); sampleTimer = null;
    mode = selected.length ? 'stopped' : 'idle';
    if (!silent) syncControls();
  }

  el.primary.addEventListener('click', function () {
    if (mode === 'running') pauseReadout(); else startReadout();
  });
  el.stop.addEventListener('click', function () { stopReadout(); });
  el.mark.addEventListener('click', function () {
    if (mode !== 'running' && mode !== 'paused') return;
    marks.push(simT);
    drawGraphs(true);
  });
  el.snapshot.addEventListener('click', function () {
    if (window.AutocomLiveSession && vehicleId) {
      window.AutocomLiveSession.append(vehicleId, { icon: 'chart-line', label: 'Live Data Snapshot', tone: 'neutral', value: selected.length + ' parameters' });
    }
    if (window.AutocomNotifications) {
      window.AutocomNotifications.push('task', 'Live data snapshot saved', selected.length + ' parameters at ' + fmtTime(simT) + ' — logged to this session’s event history.');
    }
  });
  el.deselect.addEventListener('click', function () {
    selected.slice().forEach(function (idx) { toggleParam(idx, false); });
  });
  el.search.addEventListener('input', renderParams);
  const clearBtn = root.querySelector('[data-clear-input]');
  if (clearBtn) clearBtn.addEventListener('click', function () { el.search.value = ''; renderParams(); });

  function syncControls() {
    const has = selected.length > 0;
    const live = mode === 'running' || mode === 'paused';
    el.count.textContent = selected.length;
    el.deselect.disabled = !has;
    el.primary.disabled = !has;
    el.primary.innerHTML = mode === 'running'
      ? '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg> Pause'
      : mode === 'paused'
        ? '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l12-7z"/></svg> Resume'
        : 'Start readout';
    el.stop.classList.toggle('hidden', !live);
    el.mark.disabled = !live;
    el.snapshot.disabled = !live && mode !== 'stopped';
    root.dataset.mode = mode;

    const showEmpty = !has || mode === 'idle';
    el.empty.classList.toggle('hidden', !showEmpty);
    el.emptyTitle.textContent = has ? selected.length + (selected.length === 1 ? ' parameter' : ' parameters') + ' ready' : 'No parameters selected';
    el.emptyText.textContent = has ? 'Start the readout to stream live values from the ECU.' : 'Select parameters to view live data.';
    el.grid.classList.toggle('hidden', showEmpty || view !== 'grid');
    el.list.classList.toggle('hidden', showEmpty || view !== 'list');
    el.graphs.classList.toggle('hidden', showEmpty || view !== 'graph');
    el.graphTools.classList.toggle('invisible', view !== 'graph');
    el.viewBtns.forEach(function (b) {
      const on = b.getAttribute('data-live-view-btn') === view;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    el.merge.setAttribute('aria-pressed', merged ? 'true' : 'false');
    el.mergeLabel.textContent = merged ? 'Split' : 'Merge';
  }

  el.viewBtns.forEach(function (b) {
    b.addEventListener('click', function () { view = b.getAttribute('data-live-view-btn'); syncControls(); drawGraphs(true); });
  });
  el.merge.addEventListener('click', function () { merged = !merged; buildViews(); syncControls(); });
  el.windowSel.addEventListener('change', function () { windowSec = el.windowSel.value === 'all' ? 'all' : Number(el.windowSel.value); drawGraphs(true); });

  // ---------- Grid + List ----------
  function minMaxHtml(m, s) {
    return '<span class="showcase-live-mm"><span aria-label="Max">▲ ' + fmt(m, s.max) + '</span><span aria-label="Min">▼ ' + fmt(m, s.min) + '</span></span>';
  }
  function tableHtml() {
    return '<table class="showcase-live-table"><thead><tr><th>Parameter</th><th class="text-right">Value</th><th class="text-right">Min / Max</th></tr></thead><tbody>' +
      selected.map(function (idx) {
        const m = models[idx];
        return '<tr data-row="' + idx + '"><td><span class="showcase-live-dot" style="--c:' + colorFor(idx) + '"></span>' + m.label + '</td>' +
          '<td class="text-right tabular-nums" data-v></td><td class="text-right tabular-nums" data-mm></td></tr>';
      }).join('') + '</tbody></table>';
  }

  function buildViews() {
    el.grid.innerHTML = selected.map(function (idx) {
      const m = models[idx];
      return '<div class="showcase-live-card" data-card="' + idx + '">' +
        '<div class="flex items-start justify-between gap-2"><p class="showcase-live-name">' + m.label + '</p><span class="showcase-live-dot" style="--c:' + colorFor(idx) + '"></span></div>' +
        '<p class="showcase-live-value"><span data-v>—</span> <span class="showcase-live-u">' + m.unit + '</span></p>' +
        '<div data-mm></div></div>';
    }).join('');
    el.list.innerHTML = tableHtml();
    buildGraphs();
    updateValues();
  }

  function updateValues() {
    selected.forEach(function (idx) {
      const m = models[idx], s = series[idx];
      root.querySelectorAll('[data-card="' + idx + '"], [data-row="' + idx + '"], [data-graph="' + idx + '"]').forEach(function (node) {
        const v = node.querySelector('[data-v]'); if (v) v.textContent = fmt(m, s.value) + (node.hasAttribute('data-row') ? ' ' + m.unit : '');
        const mm = node.querySelector('[data-mm]'); if (mm) mm.innerHTML = s.value == null ? '' : minMaxHtml(m, s);
      });
    });
  }

  // ---------- Graphs ----------
  const NS = 'http://www.w3.org/2000/svg';
  const PAD_R = 40, PAD_B = 20, PAD_T = 8;
  let charts = []; // { idx|null, svg, w, h, uid }
  let chartSeq = 0;

  function niceTicks(lo, hi, count) {
    const raw = (hi - lo) / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(function (k) { return k * mag; }).find(function (s) { return s >= raw; });
    const ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(+v.toFixed(10));
    return ticks;
  }

  function makeChart(container, idx) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'showcase-live-svg');
    svg.innerHTML = '<defs></defs><g data-ygrid></g><g data-xgrid></g><g data-marks></g><g data-lines></g>';
    container.appendChild(svg);
    const chart = { idx: idx, svg: svg, w: 0, h: 0, uid: ++chartSeq };
    const ro = new ResizeObserver(function () {
      chart.w = svg.clientWidth; chart.h = svg.clientHeight;
      svg.setAttribute('viewBox', '0 0 ' + chart.w + ' ' + chart.h);
      drawYGrid(chart);
      drawChart(chart, true);
    });
    ro.observe(svg);
    chart.ro = ro;
    return chart;
  }

  function buildGraphs() {
    charts.forEach(function (c) { c.ro.disconnect(); });
    charts = [];
    el.graphs.innerHTML = '';
    if (!selected.length) return;
    if (merged) {
      const card = document.createElement('div');
      card.className = 'showcase-live-chartcard is-merged';
      el.graphs.appendChild(card);
      const area = document.createElement('div');
      area.className = 'showcase-live-chartarea';
      card.appendChild(area);
      charts.push(makeChart(area, null));
      const tbl = document.createElement('div');
      tbl.innerHTML = tableHtml();
      card.appendChild(tbl);
    } else {
      selected.forEach(function (idx) {
        const m = models[idx];
        const card = document.createElement('div');
        card.className = 'showcase-live-chartcard';
        card.setAttribute('data-graph', idx);
        card.innerHTML = '<div class="showcase-live-charthead"><div class="min-w-0"><p class="showcase-live-name"><span class="showcase-live-dot" style="--c:' + colorFor(idx) + '"></span>' + m.label + '</p><div data-mm></div></div>' +
          '<p class="showcase-live-value is-sm"><span data-v>—</span> <span class="showcase-live-u">' + m.unit + '</span></p></div>';
        const area = document.createElement('div');
        area.className = 'showcase-live-chartarea';
        card.appendChild(area);
        el.graphs.appendChild(card);
        charts.push(makeChart(area, idx));
      });
    }
  }

  function drawYGrid(chart) {
    const g = chart.svg.querySelector('[data-ygrid]');
    if (!chart.w || !chart.h) return;
    const plotH = chart.h - PAD_B - PAD_T, plotW = chart.w - PAD_R;
    let html = '';
    if (chart.idx == null) {
      [0, 0.25, 0.5, 0.75, 1].forEach(function (f) {
        const y = PAD_T + plotH * (1 - f);
        html += '<line class="showcase-live-gridline" x1="0" x2="' + plotW + '" y1="' + y + '" y2="' + y + '"/>';
      });
    } else {
      const m = models[chart.idx];
      niceTicks(m.lo, m.hi, 4).forEach(function (v) {
        const y = PAD_T + plotH * (1 - (v - m.lo) / (m.hi - m.lo));
        html += '<line class="showcase-live-gridline" x1="0" x2="' + plotW + '" y1="' + y + '" y2="' + y + '"/>' +
          '<text class="showcase-live-axis" x="' + (chart.w - 4) + '" y="' + (y + 3.5) + '" text-anchor="end">' + v.toLocaleString('en-US', { maximumFractionDigits: 2 }) + '</text>';
      });
    }
    g.innerHTML = html;
    // Gradient per line (fill under the line fades out downwards).
    const defs = chart.svg.querySelector('defs');
    const ids = chart.idx == null ? selected : [chart.idx];
    defs.innerHTML = '<clipPath id="live-clip-' + chart.uid + '"><rect x="-4" y="0" width="' + (plotW + 8) + '" height="' + chart.h + '"/></clipPath>' + ids.map(function (idx) {
      return '<linearGradient id="live-grad-' + chart.uid + '-' + idx + '" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + colorFor(idx) + '" stop-opacity="' + (chart.idx == null ? 0.07 : 0.22) + '"/><stop offset="1" stop-color="' + colorFor(idx) + '" stop-opacity="0"/></linearGradient>';
    }).join('');
  }

  function viewRange() {
    // Right edge trails the newest sample by one interval and advances smoothly between samples.
    let now = simT;
    if (mode === 'running') now = simT - SAMPLE_MS / 1000 + Math.min(1, (performance.now() - lastSampleAt) / SAMPLE_MS) * SAMPLE_MS / 1000;
    else now = simT - SAMPLE_MS / 1000;
    const span = windowSec === 'all' ? Math.max(10, now) : windowSec;
    return { start: windowSec === 'all' ? 0 : now - span, end: windowSec === 'all' ? Math.max(10, now) : now, now: now };
  }

  function drawChart(chart) {
    if (!chart.w || !chart.h || el.graphs.classList.contains('hidden')) return;
    const r = viewRange();
    const plotW = chart.w - PAD_R, plotH = chart.h - PAD_B - PAD_T;
    const x = function (t) { return (t - r.start) / (r.end - r.start) * plotW; };

    // Time axis: vertical gridlines + mm:ss labels.
    const span = r.end - r.start;
    const step = [2, 5, 10, 15, 30, 60, 120, 300, 600].find(function (s) { return span / s <= 6; }) || 600;
    let xg = '';
    for (let t = Math.ceil(Math.max(0, r.start) / step) * step; t <= r.end; t += step) {
      const px = x(t);
      if (px < 0 || px > plotW) continue;
      xg += '<line class="showcase-live-gridline" x1="' + px + '" x2="' + px + '" y1="' + PAD_T + '" y2="' + (PAD_T + plotH) + '"/>' +
        '<text class="showcase-live-axis" x="' + px + '" y="' + (chart.h - 5) + '" text-anchor="middle">' + fmtTime(t) + '</text>';
    }
    chart.svg.querySelector('[data-xgrid]').innerHTML = xg;

    let mk = '';
    marks.forEach(function (t, i) {
      const px = x(t);
      if (px < 0 || px > plotW) return;
      mk += '<line class="showcase-live-mark" x1="' + px + '" x2="' + px + '" y1="' + PAD_T + '" y2="' + (PAD_T + plotH) + '"/>' +
        '<text class="showcase-live-mark-label" x="' + (px + 4) + '" y="' + (PAD_T + 10) + '">M' + (i + 1) + '</text>';
    });
    chart.svg.querySelector('[data-marks]').innerHTML = mk;

    const ids = chart.idx == null ? selected : [chart.idx];
    let lines = '';
    ids.forEach(function (idx) {
      const m = models[idx], s = series[idx];
      if (!s || s.t.length < 2) return;
      let lo = m.lo, hi = m.hi;
      if (m.kind === 'counter') { // counters climb past any fixed range: follow them
        lo = Math.min.apply(null, s.v); hi = Math.max.apply(null, s.v);
        const pad = Math.max((hi - lo) * 0.2, 0.5); lo -= pad; hi += pad;
      }
      const y = function (v) { return PAD_T + plotH * (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)); };
      // Points inside the window, plus one either side so the line reaches the edges.
      let a = 0; while (a < s.t.length - 1 && s.t[a + 1] < r.start) a++;
      let pts = [];
      let endY = null;
      for (let i = a; i < s.t.length; i++) {
        if (s.t[i] > r.end) {
          const t0 = s.t[i - 1], t1 = s.t[i], f = (r.end - t0) / (t1 - t0);
          const v = s.v[i - 1] + (s.v[i] - s.v[i - 1]) * f;
          pts.push([plotW, y(v)]); endY = y(v);
          break;
        }
        pts.push([x(s.t[i]), y(s.v[i])]);
      }
      if (endY == null && pts.length) endY = pts[pts.length - 1][1];
      if (pts.length < 2) return;
      const d = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join('L');
      const last = pts[pts.length - 1];
      lines += '<path d="' + d + 'L' + last[0].toFixed(1) + ',' + (PAD_T + plotH) + 'L' + pts[0][0].toFixed(1) + ',' + (PAD_T + plotH) + 'Z" fill="url(#live-grad-' + chart.uid + '-' + idx + ')"/>' +
        '<path class="showcase-live-line" d="' + d + '" stroke="' + colorFor(idx) + '"/>' +
        '<circle class="showcase-live-head" cx="' + last[0].toFixed(1) + '" cy="' + endY.toFixed(1) + '" r="3.5" fill="' + colorFor(idx) + '"/>';
    });
    chart.svg.querySelector('[data-lines]').innerHTML = lines;
    chart.svg.querySelector('[data-lines]').setAttribute('clip-path', 'url(#live-clip-' + chart.uid + ')');
  }

  function drawGraphs(force) {
    if (view !== 'graph') return;
    if (force) charts.forEach(drawYGrid);
    charts.forEach(function (c) { drawChart(c); });
  }

  (function frame() {
    if (mode === 'running' && view === 'graph') drawGraphs(false);
    requestAnimationFrame(frame);
  })();

  // Leaving the tab pauses nothing (a real readout keeps going), but redraw when coming back.
  document.querySelectorAll('[data-ecu-tab]').forEach(function (b) {
    b.addEventListener('click', function () { setTimeout(function () { drawGraphs(true); }, 0); });
  });

  // Fit the view to the space left under the tabs, so the readout bar is always on screen (the
  // page section scrolls, so a percentage height has nothing to fill).
  const tabCard = root.closest('.card');
  function fitHeight() {
    if (root.offsetParent === null || !tabCard) return;
    const scroller = tabCard.parentElement;
    const bottom = Math.min(window.innerHeight, scroller.getBoundingClientRect().bottom);
    const padB = parseFloat(getComputedStyle(tabCard).paddingBottom) || 0;
    const top = root.getBoundingClientRect().top + (scroller.scrollTop || 0);
    root.style.height = Math.max(300, Math.floor(bottom - top - padB - 2)) + 'px';
  }
  window.addEventListener('resize', fitHeight);
  document.querySelectorAll('[data-ecu-tab]').forEach(function (b) {
    b.addEventListener('click', function () { setTimeout(fitHeight, 0); });
  });

  // The ECU information card folds to one line while Live Data is open (more room for graphs);
  // "Show details" opens it again for this visit to the tab.
  const infoCard = document.querySelector('[data-ecu-info]');
  const infoSummary = infoCard && infoCard.querySelector('[data-ecu-info-summary]');
  const infoToggle = infoCard && infoCard.querySelector('[data-ecu-info-toggle]');
  let infoExpanded = false;
  function infoText(sel) {
    const el = document.querySelector(sel);
    const t = el ? el.textContent.trim() : '';
    return t && t !== '—' ? t : '';
  }
  function syncInfoCard() {
    if (!infoCard) return;
    const onLive = root.offsetParent !== null;
    if (!onLive) infoExpanded = false;
    infoCard.classList.toggle('is-compact', onLive && !infoExpanded);
    infoCard.classList.toggle('is-foldable', onLive);
    if (infoToggle) {
      infoToggle.textContent = infoExpanded ? 'Hide details' : 'Show details';
      infoToggle.setAttribute('aria-expanded', String(infoExpanded));
    }
    if (infoSummary) {
      infoSummary.textContent = [infoText('[data-ecu-address]'), infoText('[data-ecu-software]'), infoText('[data-ecu-last-comm]')].filter(Boolean).join(' · ');
    }
    fitHeight();
  }
  if (infoToggle) infoToggle.addEventListener('click', function () { infoExpanded = !infoExpanded; syncInfoCard(); });
  document.querySelectorAll('[data-ecu-tab]').forEach(function (b) {
    b.addEventListener('click', function () { setTimeout(syncInfoCard, 0); });
  });

  renderParams();
  buildViews();
  syncControls();
  fitHeight();
  syncInfoCard();
})();
