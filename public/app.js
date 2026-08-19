'use strict';

const ACCENT = '#E8E8E0';
const scatter = document.getElementById('scatter');
const chartCanvas = document.getElementById('chart-canvas');
const histCanvas = document.getElementById('hist-canvas');
const miniCanvas = document.getElementById('mini-canvas');
const logList = document.getElementById('log-list');
const calloutFigure = document.getElementById('callout-figure');
const clockEl = document.getElementById('clock');

const WINDOW_MS = 30000;
const LOG_ROWS = 10;
const EVENT_TYPES = ['command', 'text', 'link', 'error', 'image', 'video'];

let rolling = []; // { type, timestamp } — trimmed to WINDOW_MS on every event
let sessionCount = 0;
let recentLog = []; // last LOG_ROWS events, newest first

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

function drawHistogram() {
  const w = (histCanvas.width = histCanvas.clientWidth);
  const h = (histCanvas.height = histCanvas.clientHeight);
  const ctx = histCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = ACCENT;

  const counts = EVENT_TYPES.map((t) => rolling.filter((e) => e.type === t).length);
  const max = Math.max(1, ...counts);
  const bw = w / EVENT_TYPES.length;

  ctx.font = "9px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';

  EVENT_TYPES.forEach((t, i) => {
    const bh = (counts[i] / max) * h * 0.85;
    const cx = i * bw + bw / 2;
    ctx.globalAlpha = 0.55;
    ctx.strokeRect(i * bw + 4, h - bh - 14, bw - 8, bh);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = ACCENT;
    ctx.fillText(t.slice(0, 4), cx, h - 2);
  });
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
  drawHistogram();
  drawMini();
}
setInterval(drawAggregate, 500);
drawAggregate();

function connect() {
  const source = new EventSource('/stream');
  source.onmessage = (e) => {
    try {
      const evt = JSON.parse(e.data);
      spawnReadout(evt);
      recordEvent(evt);
    } catch (err) {
      console.error('agents-chaos: could not parse event', err);
    }
  };
}

connect();
