'use strict';

const screen = document.getElementById('screen');

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function renderContent(evt) {
  const wrap = document.createElement('div');

  if (evt.type === 'image' && evt.media) {
    const img = document.createElement('img');
    img.src = evt.media;
    wrap.appendChild(img);
    return wrap;
  }

  if (evt.type === 'video' && evt.media) {
    const video = document.createElement('video');
    video.src = evt.media;
    video.autoplay = true;
    video.muted = true;
    video.loop = true;
    wrap.appendChild(video);
    return wrap;
  }

  if ((evt.type === 'error' || evt.type === 'text') && evt.content.length > 0 && evt.content.length <= 12) {
    wrap.className = 'panel-display';
    wrap.textContent = evt.content;
    return wrap;
  }

  wrap.textContent = evt.content;
  return wrap;
}

function spawnPanel(evt) {
  const el = document.createElement('div');
  el.className = 'panel';

  const rect = screen.getBoundingClientRect();
  const rotation = randomBetween(-14, 14).toFixed(1);
  const top = randomBetween(-40, rect.height - 60);
  const left = randomBetween(-60, rect.width - 100);

  el.style.setProperty('--rot', `${rotation}deg`);
  el.style.top = `${top}px`;
  el.style.left = `${left}px`;
  el.style.zIndex = String(Math.floor(randomBetween(1, 9)));

  el.appendChild(renderContent(evt));
  screen.appendChild(el);

  requestAnimationFrame(() => el.classList.add('panel-in'));

  const lifespan = randomBetween(4000, 8000);
  setTimeout(() => {
    el.classList.remove('panel-in');
    el.classList.add('panel-out');
    setTimeout(() => el.remove(), 300);
  }, lifespan);
}

function connect() {
  const source = new EventSource('/stream');
  source.onmessage = (e) => {
    try {
      const evt = JSON.parse(e.data);
      spawnPanel(evt);
    } catch (err) {
      console.error('agents-chaos: could not parse event', err);
    }
  };
}

connect();
