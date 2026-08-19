'use strict';

const ACCENT = '#E8E8E0';
const scatter = document.getElementById('scatter');
const chartCanvas = document.getElementById('chart-canvas');
const barsCanvas = document.getElementById('hist-canvas');
const miniCanvas = document.getElementById('mini-canvas');
const logList = document.getElementById('log-list');
const calloutFigure = document.getElementById('callout-figure');
const clockEl = document.getElementById('clock');

const WINDOW_MS = 30000;
const LOG_ROWS = 10;
const KNOWN_SCATTER_TYPES = ['command', 'text', 'link', 'error', 'image', 'video'];
// context-window's jar animation constants (LERP_RATE 0.08, EVICT_ANIM_MS 600)
// were tuned for a 60fps requestAnimationFrame loop. agents-chaos redraws its
// aggregate layer on a 500ms setInterval (2fps) instead — at the original
// values a bar would take ~18s to visibly converge and the crumble would be a
// single near-invisible frame. Rescaled here for that slower, fixed cadence.
const LERP_RATE = 0.5;
const GRAIN_DOT_COUNT = 40;
const EVICT_ANIM_MS = 2000;
const MIN_BAR_WIDTH = 6;

let rolling = []; // { type, timestamp } — trimmed to WINDOW_MS on every event
let sessionCount = 0;
let recentLog = []; // last LOG_ROWS events, newest first
const sessions = new Map(); // session_id -> gauge bar state, driven by snapshot/gauge/remove

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function tickClock() {
  clockEl.textContent = new Date().toISOString().slice(11, 19);
}
setInterval(tickClock, 1000);
tickClock();

// --- Ambient scatter layer: one readout per event, same 4-8s lifecycle
// as the original collage panels (see spec's Panel lifecycle section).
// gauge events never reach this layer — only the original 6 types and evict
// (see "Client data flow" in the merge design spec).

// Top-left rect reserved for the "AGENT CYCLE PATCH" callout — readouts
// must not spawn inside it, or they render on top of the delta figure.
const CALLOUT_EXCLUDE = { right: 280, bottom: 240 };

function randomScatterPosition(rect) {
  const maxLeft = Math.max(0, rect.width - 140);
  const maxTop = Math.max(40, rect.height * 0.55);
  for (let attempt = 0; attempt < 6; attempt++) {
    const left = randomBetween(0, maxLeft);
    const top = randomBetween(40, maxTop);
    if (left >= CALLOUT_EXCLUDE.right || top >= CALLOUT_EXCLUDE.bottom) {
      return { left, top };
    }
  }
  // Fallback: force clear of the callout horizontally.
  return { left: randomBetween(CALLOUT_EXCLUDE.right, Math.max(CALLOUT_EXCLUDE.right, maxLeft)), top: randomBetween(40, maxTop) };
}

function spawnReadout(evt) {
  const el = document.createElement('div');
  el.className = 'readout';

  if ((evt.type === 'image' || evt.type === 'video') && evt.media) {
    const media = document.createElement(evt.type === 'image' ? 'img' : 'video');
    media.src = evt.media;
    if (evt.type === 'video') {
      media.autoplay = true;
      media.muted = true;
      media.loop = true;
    }
    el.appendChild(media);
  } else {
    el.textContent = evt.content;
  }

  const rect = scatter.getBoundingClientRect();
  const { left, top } = randomScatterPosition(rect);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  el.style.setProperty('--o', randomBetween(0.35, 0.9).toFixed(2));

  scatter.appendChild(el);
  requestAnimationFrame(() => el.classList.add('readout-in'));

  const lifespan = randomBetween(4000, 8000);
  setTimeout(() => {
    el.classList.remove('readout-in');
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
  }, lifespan);
}

// --- Aggregate HUD layer: rolling-window bookkeeping, redrawn on an
// interval by drawAggregate() — independent of any one readout's lifecycle.
// gauge events never reach this layer either — only the original 6 types
// and evict.
function recordEvent(evt) {
  const now = Date.now();
  rolling.push({ type: evt.type, timestamp: now });
  rolling = rolling.filter((e) => now - e.timestamp <= WINDOW_MS);

  sessionCount += 1;
  calloutFigure.textContent = String(sessionCount);

  recentLog.unshift({ type: evt.type, content: evt.content, timestamp: now });
  recentLog = recentLog.slice(0, LOG_ROWS);
  renderLogList();
}

function renderLogList() {
  logList.innerHTML = '';
  for (const entry of recentLog) {
    const row = document.createElement('div');
    const time = new Date(entry.timestamp).toISOString().slice(11, 19);
    const label = entry.content ? entry.content.slice(0, 24) : entry.type;
    row.textContent = `${time}  ${entry.type.padEnd(8)}${label}`;
    logList.appendChild(row);
  }
}

function drawChart() {
  const w = (chartCanvas.width = chartCanvas.clientWidth);
  const h = (chartCanvas.height = chartCanvas.clientHeight);
  const ctx = chartCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = ACCENT;

  for (let i = 0; i < 300; i++) {
    ctx.globalAlpha = Math.random() * 0.25;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1);
  }

  const buckets = 60;
  const bucketMs = WINDOW_MS / buckets;
  const now = Date.now();
  const counts = new Array(buckets).fill(0);
  for (const e of rolling) {
    const idx = Math.min(buckets - 1, Math.floor((now - e.timestamp) / bucketMs));
    counts[buckets - 1 - idx] += 1;
  }
  const max = Math.max(1, ...counts);

  for (let i = 0; i < buckets; i++) {
    // (w - 2) not w: i = buckets-1 must land inside the canvas, not exactly
    // on its right edge — a rect drawn starting at x === w is entirely
    // out of bounds and invisible, which silently hid the newest bucket.
    const x = (i / (buckets - 1)) * (w - 2);
    const ratio = counts[i] / max;
    const y = h * 0.7 - ratio * h * 0.5;
    for (let j = 0; j < 10; j++) {
      const dy = Math.random() * (h * 0.25);
      ctx.globalAlpha = Math.max(0, 0.4 - (dy / (h * 0.25)) * 0.4);
      ctx.fillRect(x + (Math.random() - 0.5) * 4, y + dy, 1, 1);
    }
    ctx.globalAlpha = 0.9;
    ctx.fillRect(x, y, 1.3, 1.3);
  }
  ctx.globalAlpha = 1;
}

// --- Context-window bars: one per live gauge session, replacing the old
// per-event-type histogram entirely. Ported from context-window's jar
// rendering, reshaped from one <canvas>-per-jar into bars sharing this one
// canvas (see spec's "Visual design — bars").
function upsertSession(session_id, state) {
  const existing = sessions.get(session_id);
  if (existing) {
    existing.used_tokens = state.used_tokens;
    existing.max_tokens = state.max_tokens;
    existing.cached_tokens = state.cached_tokens || 0;
  } else {
    sessions.set(session_id, {
      used_tokens: state.used_tokens,
      max_tokens: state.max_tokens,
      cached_tokens: state.cached_tokens || 0,
      displayedFillPct: 0,
      evictUntil: 0,
    });
  }
}

function triggerEvictBar(session_id) {
  const session = sessions.get(session_id);
  if (session) session.evictUntil = performance.now() + EVICT_ANIM_MS;
}

function removeSession(session_id) {
  sessions.delete(session_id);
}

function drawBars() {
  const w = (barsCanvas.width = barsCanvas.clientWidth);
  const h = (barsCanvas.height = barsCanvas.clientHeight);
  const ctx = barsCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  if (sessions.size === 0) return;

  // Bar width scales down as more sessions join, floored at MIN_BAR_WIDTH —
  // below that, bars overlap slightly rather than going sub-pixel. See the
  // merge design spec's "Bars layout" note on why this edge case is
  // deliberately low-priority for a local ambient tool.
  const now = performance.now();
  const bw = Math.max(MIN_BAR_WIDTH, w / sessions.size);
  let i = 0;

  for (const session of sessions.values()) {
    const x = i * bw;
    i += 1;

    const targetFillPct = session.max_tokens > 0 ? session.used_tokens / session.max_tokens : 0;
    session.displayedFillPct += (targetFillPct - session.displayedFillPct) * LERP_RATE;

    const cachedPct = session.max_tokens > 0 ? session.cached_tokens / session.max_tokens : 0;
    const settledH = Math.min(h, cachedPct * h);
    const freshH = Math.max(0, Math.min(h - settledH, session.displayedFillPct * h - settledH));
    const barW = Math.max(1, bw - 4);

    // settled sand (cached tokens) — solid, packed
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = ACCENT;
    ctx.fillRect(x + 2, h - settledH, barW, settledH);

    // fresh sand (used - cached) — loose, jittering grains, redrawn each frame
    const grainCount = Math.round((freshH / h) * GRAIN_DOT_COUNT);
    ctx.globalAlpha = 0.55;
    for (let g = 0; g < grainCount; g++) {
      const gx = x + 2 + Math.random() * barW;
      const gy = h - settledH - Math.random() * freshH;
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }

    // eviction crumble — a burst of fading particles timed to EVICT_ANIM_MS
    if (now < session.evictUntil) {
      const progress = 1 - (session.evictUntil - now) / EVICT_ANIM_MS;
      const particleCount = Math.round(16 * (1 - progress));
      for (let p = 0; p < particleCount; p++) {
        const px = x + 2 + Math.random() * barW;
        const py = h - settledH - h / 2 + progress * h * 0.6 + Math.random() * 10;
        ctx.globalAlpha = Math.max(0, 1 - progress);
        ctx.fillRect(px, py, 2, 2);
      }
    }

    // bar outline
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = ACCENT;
    ctx.strokeRect(x + 2, 0, barW, h);
  }
  ctx.globalAlpha = 1;
}

function drawMini() {
  const w = (miniCanvas.width = miniCanvas.clientWidth);
  const h = (miniCanvas.height = miniCanvas.clientHeight);
  const ctx = miniCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = ACCENT;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  for (let x = 0; x < w; x += 4) {
    const y = h * 0.5 + Math.sin(x * 0.05 + Date.now() * 0.002) * h * 0.2;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawAggregate() {
  drawChart();
  drawBars();
  drawMini();
}
setInterval(drawAggregate, 500);
drawAggregate();

function handleMessage(msg) {
  if (msg.type === 'snapshot') {
    for (const s of msg.sessions) upsertSession(s.session_id, s);
    return;
  }
  if (msg.type === 'gauge') {
    upsertSession(msg.session_id, msg);
    return;
  }
  if (msg.type === 'remove') {
    removeSession(msg.session_id);
    return;
  }
  if (msg.type === 'evict') {
    triggerEvictBar(msg.session_id);
    // evict also behaves like the original 6 types everywhere else: it
    // scatters, logs, and counts — but the wire schema carries no `content`
    // field, so synthesize display text here rather than special-casing
    // evict inside spawnReadout/recordEvent.
    const displayEvt = { type: 'evict', content: `evicted ${msg.dropped_tokens}`, timestamp: msg.timestamp };
    spawnReadout(displayEvt);
    recordEvent(displayEvt);
    return;
  }
  // the original 6 event types
  if (!KNOWN_SCATTER_TYPES.includes(msg.type)) {
    console.error('agents-chaos: unrecognized message type', msg.type, msg);
    return;
  }
  spawnReadout(msg);
  recordEvent(msg);
}

function connect() {
  const source = new EventSource('/stream');
  source.onmessage = (e) => {
    try {
      handleMessage(JSON.parse(e.data));
    } catch (err) {
      console.error('agents-chaos: could not parse event', err);
    }
  };
}

connect();
