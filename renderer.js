const MB = 1e6;
const KB = 1e3;
// Limits are in decimal MB/KB, so results stay safely under what services accept.
const PRESETS = [
  { name: 'Discord', v: 10 * MB, i: 10 * MB },
  { name: 'Discord Nitro', v: 50 * MB, i: 50 * MB },
  { name: 'WhatsApp', v: 16 * MB, i: 5 * MB },
  { name: 'E-mail', v: 24 * MB, i: 2 * MB },
  { name: 'Web', v: 25 * MB, i: 300 * KB },
  { name: 'Mini', v: 5 * MB, i: 100 * KB },
];
const RANGE = { v: { min: MB, max: 100 * MB }, i: { min: 50 * KB, max: 20 * MB } };
const FORMAT_NAMES = { auto: 'Auto', jpg: 'JPG', webp: 'WebP', avif: 'AVIF' };

const icon = (paths, size = 18, width = 1.6) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const ICONS = {
  video: icon('<path d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z"/>'),
  image: icon('<path d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z"/>'),
  error: icon('<path d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"/>', 18, 1.7),
  show: icon('<path d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25"/>', 16, 1.7),
  x: icon('<path d="M6 18 18 6M6 6l12 12"/>', 16, 1.8),
};

const $ = (id) => document.getElementById(id);
const trim1 = (x) => String(Math.round(x * 10) / 10);
const fmt = (b) => (b >= MB ? `${(b / MB).toFixed(2)} MB` : `${Math.max(1, Math.round(b / KB))} KB`);
const fmtShort = (b) => (b >= MB ? `${trim1(b / MB)} MB` : `${Math.max(1, Math.round(b / KB))} KB`);

/* ---------- settings ---------- */

function loadSettings() {
  const s = JSON.parse(localStorage.getItem('settings') || '{}');
  // Settings written by the first version of the UI.
  if (s.videoMB) s.vB = Number(s.videoMB) * MB;
  if (s.imageSize) s.iB = Number(s.imageSize) * Number(s.imageUnit);
  return {
    vB: s.vB > 0 ? s.vB : PRESETS[0].v,
    iB: s.iB > 0 ? s.iB : PRESETS[0].i,
    codec: s.codec || 'h264',
    speed: s.speed || 'gpu',
    format: s.format || 'auto',
    outDir: s.outDir || null,
  };
}

const settings = loadSettings();

function setSetting(patch) {
  Object.assign(settings, patch);
  localStorage.setItem('settings', JSON.stringify(settings));
  renderSettings();
}

const toT = (k, b) => {
  const { min, max } = RANGE[k];
  return Math.log(Math.min(max, Math.max(min, b)) / min) / Math.log(max / min);
};
const snap = (k, b) => {
  const step = k === 'v'
    ? (b < 10 * MB ? 0.5 * MB : MB)
    : b < MB ? 10 * KB : b < 10 * MB ? 100 * KB : MB;
  return Math.round(b / step) * step;
};
const fromT = (k, t) => {
  const { min, max } = RANGE[k];
  return snap(k, min * (max / min) ** Math.min(1, Math.max(0, t)));
};
const parseSize = (text, fallbackUnit) => {
  const m = text.trim().toLowerCase().replace(',', '.').match(/^(\d*\.?\d+)\s*(kb|mb|gb|k|m|g)?$/);
  if (!m || !(Number(m[1]) > 0)) return null;
  return Number(m[1]) * { k: KB, m: MB, g: 1e9 }[(m[2] || fallbackUnit)[0]];
};

const mod10 = (n) => ((n % 10) + 10) % 10;

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const SPIN_SPEED = [7, 4, 2.5]; // digits per second while dragging, rightmost drum first
const drumsOf = (node) => [...node.cells.values()].filter((c) => c.className === 'odo');
const drawDrum = (cell) => { cell.firstChild.style.transform = `rotateX(${cell.position * 36}deg)`; };

// Face i shows digit i + offset. With keepVisible, the face in front and its two neighbours stay as they are.
function numberDrum(cell, keepVisible = false) {
  const front = mod10(Math.round(cell.position));
  [...cell.firstChild.children].forEach((face, i) => {
    if (!keepVisible || ![9, 0, 1].includes(mod10(i - front))) face.textContent = mod10(i + cell.offset);
  });
}

// One frame loop per number: drums either spin freely or spring to their digit.
function runDrums(node) {
  if (node.frame) return;
  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.032, Math.max(0, now - last) / 1000);
    last = now;
    let moving = false;
    drumsOf(node).reverse().forEach((cell, i) => {
      if (node.spin) {
        const wanted = node.spin * SPIN_SPEED[Math.min(i, 2)];
        cell.velocity += (wanted - cell.velocity) * Math.min(1, dt * 7);
        cell.position += cell.velocity * dt;
        moving = true;
      } else {
        const w = cell.omega; // critically damped: slows down into the digit without overshooting
        cell.velocity += (w * w * (cell.target - cell.position) - 2 * w * cell.velocity) * dt;
        cell.position += cell.velocity * dt;
        if (Math.abs(cell.target - cell.position) < 0.003 && Math.abs(cell.velocity) < 0.03) {
          cell.position = cell.target;
          cell.velocity = 0;
          numberDrum(cell);
        } else moving = true;
      }
      drawDrum(cell);
    });
    node.frame = moving ? requestAnimationFrame(step) : 0;
  };
  node.frame = requestAnimationFrame(step);
}

// While the slider is being dragged the drums just spin; real digits would only flicker.
function spinOdometer(node, direction) {
  if (reducedMotion.matches) return;
  node.spin = direction;
  runDrums(node);
}

function settleOdometer(node, bytes) {
  const direction = node.spin;
  if (!direction) return;
  node.spin = 0;
  odometer(node, fmtShort(bytes), bytes, direction);
}

// Rolls each digit like a car odometer: forward when the value grows, backward when it shrinks.
function odometer(node, text, bytes, spunDirection = 0) {
  if (node.spin || (!spunDirection && node.bytes === bytes)) return;
  const first = !node.cells;
  const up = spunDirection ? spunDirection > 0 : !(bytes < node.bytes);
  const old = node.cells || new Map();
  const [number, unit] = text.split(' ');
  const point = number.includes('.') ? number.indexOf('.') : number.length;
  node.bytes = bytes;
  node.cells = new Map();
  // Cells are keyed by decimal place, so the ones column stays the same drum when digits appear or vanish.
  [...number].forEach((char, i) => {
    const key = char === '.' ? 'point' : `place${point - i}`;
    let cell = old.get(key);
    if (!cell) {
      cell = document.createElement('span');
      cell.setAttribute('aria-hidden', 'true');
      if (char === '.') cell.textContent = char;
      else {
        cell.className = 'odo';
        const drum = document.createElement('span');
        drum.className = 'drum';
        for (let d = 0; d < 10; d++) {
          const face = document.createElement('span');
          face.textContent = d;
          face.style.transform = `rotateX(${d * -36}deg) translateZ(34px)`;
          drum.append(face);
        }
        cell.append(drum);
        cell.position = 0;
        cell.velocity = 0;
        cell.offset = 0;
      }
    }
    node.cells.set(key, cell);
  });
  const unitCell = old.get('unit') || document.createElement('span');
  unitCell.setAttribute('aria-hidden', 'true');
  unitCell.textContent = ` ${unit}`;
  node.cells.set('unit', unitCell);

  for (const [key, cell] of old) if (!node.cells.has(key)) cell.remove();
  [...node.cells.values()].forEach((cell, i) => {
    if (node.children[i] !== cell) node.insertBefore(cell, node.children[i] || null);
  });

  const digits = number.replace('.', '');
  drumsOf(node).forEach((cell, i) => {
    const digit = Number(digits[i]);
    const shown = cell.position + cell.offset;
    let turn = first || up ? mod10(digit - shown) : -mod10(shown - digit);
    if (Math.abs(turn) > 9.999) turn = 0; // rounding noise must not cause a full lap
    // Long ways round would whip the drum, and a spinning one needs some runway to slow down.
    // Either way: roll exactly three faces and renumber the hidden ones so the right digit arrives.
    if (!first && (Math.abs(turn) > 3.5 || (spunDirection && Math.abs(turn) < 1.5))) {
      cell.target = Math.round(cell.position) + (up ? 3 : -3);
      cell.offset = mod10(digit - cell.target);
      numberDrum(cell, true);
    } else cell.target = Math.round(cell.position + turn);
    // Never faster than the speed the drum already has.
    const distance = Math.abs(cell.target - cell.position) || 1;
    cell.omega = Math.min(6.5, Math.max(5, (2 * Math.abs(cell.velocity)) / distance));
    if (first || reducedMotion.matches) {
      cell.position = cell.target;
      cell.velocity = 0;
      numberDrum(cell);
    }
    drawDrum(cell);
  });
  node.setAttribute('aria-label', `${text}, press to type a size`);
  runDrums(node);
}

function movePill(pill, button, jump = pill.style.opacity !== '1') {
  if (!button) {
    pill.style.opacity = '0';
    return;
  }
  pill.classList.toggle('jump', jump); // appear in place instead of sliding from a stale spot
  pill.style.width = `${button.offsetWidth}px`;
  pill.style.transform = `translateX(${button.offsetLeft}px)`;
  if (jump) {
    void pill.offsetWidth;
    pill.classList.remove('jump');
  }
  pill.style.opacity = '1';
}

const selectedPreset = () => document.querySelector('[data-preset][aria-pressed=true]');

function renderSettings() {
  const { vB, iB, codec, speed, format, outDir } = settings;
  document.querySelectorAll('[data-preset]').forEach((b) => {
    const p = PRESETS[b.dataset.preset];
    b.setAttribute('aria-pressed', String(vB === p.v && iB === p.i));
  });
  movePill($('pillOn'), selectedPreset());
  for (const el of document.querySelectorAll('[data-limit]')) {
    const k = el.dataset.limit;
    const bytes = k === 'v' ? vB : iB;
    const pct = `${toT(k, bytes) * 100}%`;
    odometer(el.querySelector('.limit-value'), fmtShort(bytes), bytes);
    el.querySelector('.fill').style.width = pct;
    el.querySelector('.thumb').style.left = pct;
    el.querySelector('.slider').setAttribute('aria-valuetext', fmtShort(bytes));
  }
  for (const [id, value] of [['codec', codec], ['speed', speed], ['format', format]]) {
    for (const b of $(id).children) b.setAttribute('aria-checked', String(b.dataset.value === value));
  }
  $('outNext').setAttribute('aria-checked', String(!outDir));
  $('outOne').setAttribute('aria-checked', String(!!outDir));
  $('folderRow').hidden = !outDir;
  $('outDir').title = outDir || '';
  $('outDir').querySelector('span').textContent = outDir || '';
  $('outHint').textContent = outDir
    ? 'The whole batch lands in this folder. Originals stay untouched.'
    : 'Each file gets a name_compressed copy beside it. Originals stay untouched.';
  $('advSummary').textContent = $('adv').hidden
    ? `${codec === 'h264' ? 'H.264' : 'H.265'} · ${speed === 'gpu' ? 'GPU' : 'CPU'} · ${FORMAT_NAMES[format]}`
    : '';
  $('formatHint').textContent = format === 'auto'
    ? 'JPG for photos, WebP when there is transparency.'
    : 'Every image gets converted, even ones already under the limit.';
}

for (const b of document.querySelectorAll('[data-preset]')) {
  const p = PRESETS[b.dataset.preset];
  const showTip = (x, y) => {
    const tip = $('tip');
    $('tipName').textContent = p.name;
    $('tipV').textContent = fmtShort(p.v);
    $('tipI').textContent = fmtShort(p.i);
    tip.hidden = false;
    tip.style.left = `${Math.min(x + 14, innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${y + 18}px`;
  };
  const hideTip = () => { $('tip').hidden = true; };
  b.onclick = () => setSetting({ vB: p.v, iB: p.i });
  b.onpointerenter = () => movePill($('pillHover'), b);
  b.onmousemove = (e) => showTip(e.clientX, e.clientY);
  b.onmouseleave = hideTip;
  b.onfocus = () => { if (b.matches(':focus-visible')) { const r = b.getBoundingClientRect(); showTip(r.left, r.bottom - 12); } };
  b.onblur = hideTip;
}
$('presets').onpointerleave = () => movePill($('pillHover'), null);
new ResizeObserver(() => movePill($('pillOn'), selectedPreset(), true)).observe($('presets'));

for (const el of document.querySelectorAll('[data-limit]')) {
  const k = el.dataset.limit;
  const key = `${k}B`;
  const slider = el.querySelector('.slider');
  const label = el.querySelector('.limit-value');
  const input = el.querySelector('.limit-input');
  const valueAt = (e) => {
    const r = slider.getBoundingClientRect();
    return fromT(k, (e.clientX - r.left) / r.width);
  };
  let idle;
  const settle = () => {
    clearTimeout(idle);
    settleOdometer(label, settings[key]);
  };
  // A click glides to the spot; once dragged, the thumb sticks to the pointer.
  slider.onpointerdown = (e) => { slider.setPointerCapture(e.pointerId); setSetting({ [key]: valueAt(e) }); };
  slider.onpointermove = (e) => {
    if (!slider.hasPointerCapture(e.pointerId)) return;
    const next = valueAt(e);
    if (next === settings[key]) return;
    slider.classList.add('dragging');
    spinOdometer(label, next > settings[key] ? 1 : -1);
    setSetting({ [key]: next });
    clearTimeout(idle);
    idle = setTimeout(settle, 180);
  };
  slider.onlostpointercapture = () => {
    slider.classList.remove('dragging');
    settle();
  };
  slider.onkeydown = (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    slider.classList.add('dragging'); // keyboard steps are instant
    setSetting({ [key]: fromT(k, toT(k, settings[key]) + dir * 0.02) });
    void slider.offsetWidth;
    slider.classList.remove('dragging');
  };

  let editing = false;
  const close = (apply) => {
    if (!editing) return;
    editing = false;
    const unit = k === 'v' || settings[key] >= MB ? 'mb' : 'kb';
    const bytes = apply ? parseSize(input.value, unit) : null;
    input.hidden = true;
    label.hidden = false;
    if (bytes) setSetting({ [key]: Math.max(k === 'v' ? 0.1 * MB : KB, bytes) });
  };
  const edit = () => {
    editing = true;
    input.value = fmtShort(settings[key]);
    label.hidden = true;
    input.hidden = false;
    input.focus();
    input.select();
  };
  // A single mouse click does nothing; typing a size takes a double-click (or Enter from the keyboard).
  label.ondblclick = edit;
  label.onclick = (e) => { if (e.detail === 0) edit(); };
  input.onblur = () => close(true);
  input.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    close(e.key === 'Enter');
    label.focus();
  };
}

for (const id of ['codec', 'speed', 'format']) {
  for (const b of $(id).children) b.onclick = () => setSetting({ [id]: b.dataset.value });
}
const pickDir = async () => {
  const dir = await api.pickDir();
  if (dir) setSetting({ outDir: dir });
};
$('outOne').onclick = pickDir;
$('outDir').onclick = pickDir;
$('outNext').onclick = () => setSetting({ outDir: null });
$('outReset').onclick = () => setSetting({ outDir: null });
$('advToggle').onclick = () => {
  $('adv').hidden = !$('adv').hidden;
  $('advToggle').setAttribute('aria-expanded', String(!$('adv').hidden));
  renderSettings();
};

$('winClose').onclick = () => api.window('close');
$('winMin').onclick = () => api.window('minimize');
$('winMax').onclick = () => api.window('maximize');

/* ---------- files and queue ---------- */

const items = [];
let nextId = 1;
let batch = []; // items still waiting in the current run
let batchOptions = null;
let running = false;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconButton(html, label, title, onclick) {
  const b = el('button');
  b.innerHTML = html;
  b.setAttribute('aria-label', label);
  b.title = title;
  b.onclick = onclick;
  return b;
}

function progressBar(indeterminate) {
  const bar = el('div', indeterminate ? 'bar indet' : 'bar');
  bar.setAttribute('role', 'progressbar');
  bar.append(el('i'));
  return bar;
}

// Rebuilt only when the status changes, so spinners and hover states are not reset by progress ticks.
function renderItem(item) {
  const { status, kind, result } = item;
  const iconBox = el('div', status === 'error' ? 'icon failed' : 'icon');
  if (status === 'running') iconBox.append(el('div', 'spin'));
  else iconBox.innerHTML = status === 'error' ? ICONS.error : ICONS[kind];

  const body = el('div', 'body');
  const name = el('span', 'name', item.name);
  name.title = item.path;
  body.append(name);
  const side = el('div', 'side');

  if (status === 'waiting') {
    body.append(el('span', 'info', `${kind === 'video' ? 'Video' : 'Image'} · ${fmt(item.size)}`));
  } else if (status === 'running') {
    body.append(el('span', 'info running', 'Compressing…'), progressBar(kind === 'image'));
  } else if (status === 'done') {
    const info = el('span', 'info', `${fmt(result.originalSize)} → `);
    info.append(el('b', '', fmt(result.size)), ` · ${trim1(item.seconds)} s`);
    body.append(info);
    side.append(el('span', 'pct', `−${Math.max(0, Math.round((1 - result.size / result.originalSize) * 100))}%`));
  } else if (status === 'skipped') {
    body.append(el('span', 'info', `Already under the limit (${fmt(item.size)}), left as is`));
    side.append(el('span', 'skipped', 'Skipped'));
  } else {
    const row = el('div', 'err-row');
    const short = el('span', 'err-short', item.error.split('\n')[0]);
    short.setAttribute('role', 'alert');
    row.append(short);
    body.append(row);
    if (item.error.length > 60 || item.error.includes('\n')) {
      const details = el('pre', '', item.error);
      details.hidden = true;
      const toggle = el('button', 'err-toggle', 'Details');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.onclick = () => {
        details.hidden = !details.hidden;
        toggle.textContent = details.hidden ? 'Details' : 'Hide';
        toggle.setAttribute('aria-expanded', String(!details.hidden));
      };
      row.append(toggle);
      body.append(details);
    }
  }

  if (status === 'done' || status === 'skipped') {
    side.append(iconButton(ICONS.show, `Show ${item.name} in folder`, 'Show in folder', () => api.show(result.output)));
  }
  side.append(iconButton(ICONS.x, `Remove ${item.name}`, 'Remove', () => remove(item)));
  item.el.replaceChildren(iconBox, body, side);
}

function setStatus(item, status) {
  item.status = status;
  renderItem(item);
}

const finished = (i) => i.status === 'done' || i.status === 'skipped';

function renderQueue() {
  const done = items.filter(finished);
  const errors = items.filter((i) => i.status === 'error').length;
  const pending = items.filter((i) => i.status === 'waiting' || i.status === 'error').length;
  const saved = items.filter((i) => i.status === 'done').reduce((t, i) => t + i.result.originalSize - i.result.size, 0);

  $('drop').hidden = items.length > 0;
  $('files').hidden = items.length === 0;
  $('headCount').textContent = `${items.length} ${items.length === 1 ? 'file' : 'files'}`;
  const notes = [];
  if (running) notes.push(`compressing ${done.length} of ${items.length}`);
  else if (done.length) notes.push(`${done.length} done`);
  if (saved > 0) notes.push(`${fmtShort(saved)} saved`);
  if (errors && !running) notes.push(`${errors} failed`);
  $('headNote').textContent = notes.map((n) => `  ·  ${n}`).join('');
  $('openDir').hidden = running || !done.length || !batchOptions?.outDir;

  $('go').disabled = running || !pending;
  $('goLabel').textContent = running ? 'Processing…' : 'Process';
  $('clear').disabled = running || !items.length;
  $('stop').hidden = !running;
  renderOverall();
}

function renderOverall() {
  $('overall').hidden = !running;
  const progress = items.reduce((t, i) => t + (finished(i) || (i.status === 'error' && !batch.includes(i)) ? 1 : i.status === 'running' ? i.progress : 0), 0);
  $('overall').firstElementChild.style.transform = `scaleX(${progress / Math.max(1, items.length)})`;
}

function add(files) {
  for (const f of files) {
    if (items.some((i) => i.path === f.path && !finished(i))) continue;
    const item = { ...f, id: nextId++, status: 'waiting', progress: 0, el: el('div', 'item') };
    items.push(item);
    $('list').append(item.el);
    renderItem(item);
    if (running) batch.push(item);
  }
  if (running) pump();
  else renderQueue();
}

function remove(item) {
  if (item.status === 'running') api.cancel(item.id);
  items.splice(items.indexOf(item), 1);
  batch = batch.filter((i) => i !== item);
  item.el.remove();
  if (running) pump();
  else renderQueue();
}

async function start(item) {
  item.progress = 0;
  setStatus(item, 'running');
  const started = Date.now();
  const result = await api.compress(item.id, item.path, batchOptions);
  item.seconds = (Date.now() - started) / 1000;
  item.result = result;
  item.error = result.error;
  setStatus(item, result.error ? 'error' : result.skipped ? 'skipped' : 'done');
  pump();
}

// Four images at a time, but one video, since each video already uses the whole GPU/CPU.
function pump() {
  const active = (kind) => items.filter((i) => i.kind === kind && i.status === 'running').length;
  for (const item of [...batch]) {
    if (active(item.kind) >= (item.kind === 'video' ? 1 : 4)) continue;
    batch = batch.filter((i) => i !== item);
    start(item);
  }
  running = batch.length > 0 || items.some((i) => i.status === 'running');
  renderQueue();
}

function go() {
  if (running) return;
  batch = items.filter((i) => i.status === 'waiting' || i.status === 'error');
  if (!batch.length) return;
  const { vB, iB, codec, speed, format, outDir } = settings;
  batchOptions = { videoBytes: vB, imageBytes: iB, codec, speed, format, outDir };
  running = true;
  for (const item of batch) setStatus(item, 'waiting');
  pump();
}

$('go').onclick = go;
$('stop').onclick = () => {
  batch = [];
  items.filter((i) => i.status === 'running').forEach((i) => api.cancel(i.id));
};
$('clear').onclick = () => {
  items.splice(0).forEach((i) => i.el.remove());
  renderQueue();
};
$('openDir').onclick = () => api.openDir(batchOptions.outDir);

api.onProgress((id, p) => {
  const item = items.find((i) => i.id === id);
  if (!item || item.status !== 'running') return;
  item.progress = p;
  if (item.kind === 'video') {
    item.el.querySelector('.info').textContent = `Compressing… ${Math.round(p * 100)}%`;
    item.el.querySelector('.bar i').style.transform = `scaleX(${p})`;
  }
  renderOverall();
});

/* ---------- adding files ---------- */

const openPicker = async () => add(await api.pickFiles());
$('drop').onclick = openPicker;
$('add').onclick = openPicker;

let dragDepth = 0;
function setOver(over) {
  const empty = items.length === 0;
  $('drop').classList.toggle('over', over && empty);
  $('overlay').hidden = !over || empty;
  $('dropTitle').textContent = over ? 'Let go to add' : 'Throw your heavy files in';
  $('dropSub').textContent = over
    ? 'Everything you drop goes into one batch'
    : 'Drop a whole pile of videos and photos, or click to pick them. They come out small enough to send.';
  $('overSub').textContent = running ? 'They join the end of this batch' : 'Everything you drop goes into one batch';
}

const hasFiles = (e) => e.dataTransfer.types.includes('Files');
document.addEventListener('dragenter', (e) => { e.preventDefault(); if (hasFiles(e)) { dragDepth++; setOver(true); } });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; setOver(false); } });
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  setOver(false);
  add(await api.fromDrop(e.dataTransfer.files));
});

renderSettings();
setOver(false);
renderQueue();
