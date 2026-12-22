/**
 * The stage every promo video shares: cards of live charts, a stream of their
 * `change` events (the only place the data shows), a drawn pointer, and the plan
 * of the pointer's path that `promo/record.mjs` plays.
 *
 * A video's page has the elements below (see linkedin-grid/index.html) and
 * calls `stage({ size, copy, timing, cards, order })`.
 */
import { Elicit } from 'elicitjs';
import wordmark from '../../brand/svg/elicitjs-wordmark.svg?raw';
import { fmt } from './cards.js';


export const TIMING = {
  lead: 450, // the pointer waits before its first move
  glide: 430, // moving between interfaces
  press: 90, // a held press before a drag starts
  drag: 720,
  after: 160, // a pause after letting go
  click: 230, // one click, glide included, after the first in a row
  key: 85, // one key, typing
  restyle: 300, // a pause after the charts change style
  fade: 700, // the old style fading out over the new; ends before the next gesture starts
  endHold: 1600, // the finished state, after the last gesture
};

export const COPY = {
  stream: "chart.on('change', rows => …)",
  idle: '// the rows each gesture changes land here',
};

/**
 * @param {object} o
 * @param {{ width: number, height: number }} o.size  the frame, in CSS pixels
 * @param {object[]} o.cards   from cards.js, in the grid's order; a card's `span` widens it
 * @param {string[]} [o.order] card ids in the order the pointer visits them (default: grid order)
 * @param {object} [o.copy]    words to override COPY
 * @param {object} [o.timing]  times to override TIMING
 * @param {number} [o.streamLines]  how many lines the stream keeps
 * @param {boolean} [o.keywords]  print each card's `keyword` in the stream as the pointer gets to it
 * @param {object[]} [o.styles] style changes: `{ before, line, theme, looks, renderer, hold }`.
 *                             `line` is what the stream prints for it: `[name, value]`.
 *                             `before` is the card id the pointer is about to visit, or
 *                             'end' for after the last gesture (then held `hold` ms).
 *                             The first style, with no `before`, is the opening one.
 */
export async function stage({ size, cards, order, copy = {}, timing = {}, streamLines = 4, styles = [], keywords = false }) {
  const COPYX = { ...COPY, ...copy };
  const T = { ...TIMING, ...timing };
  const $ = (id) => document.getElementById(id);
  const now = () => performance.now();

  $('wordmark').innerHTML = wordmark;
  $('stream-title').textContent = COPYX.stream;
  $('idle').textContent = COPYX.idle;

  const tidy = (v) =>
    Array.isArray(v) ? v.map(tidy)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)]))
        : fmt(v, 2);

  /** The rows of `now` that differ from `was`: a list, or an object of lists (one per table). */
  const changed = (was, now) => {
    if (Array.isArray(now)) {
      // Counted, so a second token in the same bin still shows as new.
      const left = new Map();
      for (const r of was ?? []) left.set(JSON.stringify(r), (left.get(JSON.stringify(r)) ?? 0) + 1);
      return now.filter((r) => {
        const k = JSON.stringify(r), n = left.get(k) ?? 0;
        if (n) left.set(k, n - 1);
        return !n;
      });
    }
    if (now && typeof now === 'object') {
      const out = {};
      for (const [k, rows] of Object.entries(now)) {
        const d = changed(was?.[k], rows);
        if (d.length) out[k] = d;
      }
      return out;
    }
    return now;
  };

  /* ── Cards ── */

  const flash = {}; // card id -> when its data last changed
  const snap = {}; // card id -> the logged view of its data when its current stream line began
  const view = (card, data) => tidy(card.log ? card.log(data) : data);
  const charts = {};
  let style = styles.find((x) => !x.before) ?? {};
  const themeOf = (x) => ({ extends: x.theme ?? 'dd', axis: { fontSize: 13 } });

  /** Builds a card's chart in the current style, keeping the data it holds. */
  // Charts on their way out, each cross-fading with the layer that replaces it.
  const leaving = []; // { layer, next, chart, at }

  function mount(card) {
    const old = charts[card.id];
    const data = old?.getData();
    const theme = themeOf(style);
    const spec = card.spec({ theme });
    const chart = Elicit({
      ...spec,
      ...(data ? { data } : {}),
      theme: spec.theme ?? theme,
      ...(style.looks ? { looks: style.looks } : {}),
      ...(style.renderer ? { renderer: style.renderer } : {}),
    });
    // Each chart sits in a layer; layers stack in one grid cell.
    const layer = document.createElement('div');
    layer.className = 'layer';
    layer.append(chart.dom());
    const host = card.el.querySelector('.chart');
    if (old) {
      // The old chart stays on top and takes no pointer; frame() cross-fades the two.
      const top = host.lastElementChild;
      top.style.pointerEvents = 'none';
      host.insertBefore(layer, top);
      layer.style.opacity = '0';
      leaving.push({ layer: top, next: layer, chart: old, at: now() });
    } else host.append(layer);
    card.ui?.(chart);
    charts[card.id] = chart;
    chart.on('change', () => {
      flash[card.id] = now();
      log(card.id);
    });
    return chart;
  }

  function restyle(next) {
    style = next;
    for (const card of cards) mount(card);
    const [key, value] = next.line;
    print('style', `<span class="who">${key} </span>${paint(JSON.stringify(value))}`);
  }

  for (const card of cards) {
    const el = document.createElement('article');
    el.className = 'card';
    el.dataset.card = card.id;
    if (card.span) el.style.gridColumn = `span ${card.span}`;
    el.innerHTML = `
      <div class="label"><span class="verb">${card.verb}</span><span>${card.hint}</span></div>
      <div class="chart"></div>
      <div class="glow"></div>`;
    $('grid').append(el);
    card.el = el;
    snap[card.id] = view(card, mount(card).getData());
  }

  /* ── The stream of answers: one line per gesture ── */

  const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
  const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|-?\d+(?:\.\d+)?/g;
  const paint = (json) =>
    json.replace(TOKEN, (m, str, colon) =>
      str
        ? `<span class="${colon ? 'key' : 'str'}">${esc(colon ? str.slice(1, -1) : str)}</span>${colon ? ':' : ''}`
        : `<span class="num">${m}</span>`);

  const lines = [];
  const base = {}; // card id -> the logged view when its current line began
  const chart = (id) => charts[id];
  const pad = Math.max(...cards.map((c) => c.id.length)) + 1;
  // Each line prints the rows the gesture changed, against the data before it began.
  function log(id) {
    $('idle')?.remove();
    const card = cards.find((c) => c.id === id);
    const now_ = view(card, chart(id).getData());
    const top = lines.at(-1);
    // A drag writes on every move: it keeps updating its own line.
    const same = top && top.dataset.id === id && now() - Number(top.dataset.seen) < 250;
    if (!same) base[id] = snap[id];
    snap[id] = now_;
    const diff = changed(base[id], now_);
    // A move that has not changed a logged row yet (a drag before its drop) waits.
    if (!same && (Array.isArray(diff) ? !diff.length : !Object.keys(diff).length)) {
      snap[id] = base[id];
      return;
    }
    const html = `<span class="who">${id.padEnd(pad)}</span>${paint(JSON.stringify(diff))}`;
    if (same) {
      top.innerHTML = html;
      top.dataset.seen = String(now());
      return;
    }
    print(id, html);
  }

  /** Adds a line to the stream, dropping the oldest when it is full. */
  function print(id, html) {
    $('idle')?.remove();
    const li = document.createElement('li');
    li.innerHTML = html;
    li.dataset.id = id;
    li.dataset.at = li.dataset.seen = String(now());
    $('stream-lines').append(li);
    lines.push(li);
    while (lines.length > streamLines) lines.shift().remove();
  }

  /* ── Pointer ── */

  const cursor = $('cursor');
  const ring = cursor.querySelector('.ring');
  let pressed = false;
  let ringScale = 0;
  // The arrow's tip sits at (7, 4) in its 40px box.
  const place = (x, y) => (cursor.style.transform = `translate(${x - 7}px, ${y - 4}px)`);
  window.addEventListener('pointermove', (e) => place(e.clientX, e.clientY), true);
  window.addEventListener('pointerdown', (e) => { pressed = true; place(e.clientX, e.clientY); }, true);
  window.addEventListener('pointerup', () => (pressed = false), true);

  /* ── Frame loop: everything that moves runs on the page's clock ── */

  let prev = now();
  function frame() {
    const t = now();
    const dt = t - prev;
    prev = t;
    ringScale += ((pressed ? 1 : 0) - ringScale) * (1 - Math.exp(-dt / 55));
    ring.style.transform = `scale(${ringScale.toFixed(3)})`;
    for (let i = leaving.length - 1; i >= 0; i--) {
      const l = leaving[i];
      const u = Math.min(1, (t - l.at) / T.fade);
      const e = u * u * (3 - 2 * u);
      l.next.style.opacity = u < 1 ? e.toFixed(3) : '';
      l.layer.style.opacity = (1 - e).toFixed(3);
      if (u >= 1) {
        l.chart.destroy();
        l.layer.remove();
        leaving.splice(i, 1);
      }
    }
    for (const card of cards) {
      const age = t - (flash[card.id] ?? -1e9);
      card.el.querySelector('.glow').style.opacity = String(Math.max(0, 1 - age / 700));
    }
    for (const li of lines) {
      const k = Math.max(0, 1 - (t - Number(li.dataset.seen)) / 900);
      li.style.background = `rgb(80 174 183 / ${(0.28 * k).toFixed(3)})`;
      li.style.opacity = String(Math.min(1, (t - Number(li.dataset.at)) / 150));
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ── The plan: where the pointer is at each moment ── */

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const home = { x: size.width - 60, y: size.height - 40 };
  const visits = (order ?? cards.map((c) => c.id)).map((id) => cards.find((c) => c.id === id));

  // A segment is a function of where the pointer is when it starts, returning
  // `{ dur, down, at(t) -> [x, y], keys(t) }`, or nothing for an instant action.
  const hold = (dur, down = false) => (p) => ({ dur, down, at: () => [p.x, p.y] });
  const glide = (to, dur) => (a) => {
    const dx = to.x - a.x, dy = to.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const bow = Math.min(60, len * 0.12);
    return {
      dur,
      down: false,
      at: (t) => {
        const e = ease(t), s = Math.sin(Math.PI * t) * bow;
        return [a.x + dx * e + (-dy / len) * s, a.y + dy * e + (dx / len) * s];
      },
    };
  };
  // Presses `keys` one at a time: a character types itself, a name is pressed ('ControlOrMeta+a').
  const type = (keys) => (p) => {
    let sent = 0;
    return {
      dur: keys.length * T.key + 200,
      down: false,
      at: () => [p.x, p.y],
      keys: (t) => {
        const due = Math.min(keys.length, Math.floor((t * (keys.length * T.key + 200)) / T.key));
        const out = keys.slice(sent, due);
        sent = Math.max(sent, due);
        return out;
      },
    };
  };
  const act = (fn) => () => void fn();

  /** The pointer's path, a segment at a time. Each step of a gesture is planned
   *  when the pointer gets to it, from the chart as it is then. */
  function* segments() {
    yield hold(T.lead);
    for (const card of visits) {
      for (const next of styles.filter((x) => x.before === card.id)) {
        yield act(() => restyle(next));
        yield hold(T.restyle); // the new charts draw before a gesture reads them
      }
      if (keywords && card.keyword) {
        const [, space, word] = card.keyword.match(/^(.*\.)(\w+)$/);
        yield act(() => print('keyword', `<span class="key">${space}</span><span class="word">${word}</span>`));
      }
      for (const step of card.gesture(charts[card.id])) {
        if (step.move) yield glide(step.move, T.glide);
        if (step.drag) {
          yield hold(T.press, true);
          yield () => ({ dur: step.dur ?? T.drag, down: true, at: (t) => step.drag(ease(t)) });
          yield hold(60, true);
          yield hold(T.after);
        }
        if (step.click) {
          yield glide(step.click, step.first ? T.glide : T.click - 90);
          yield hold(70, true);
          yield hold(step.wait ?? 20);
        }
        if (step.keys) yield type(step.keys);
      }
    }
    // The pointer drifts off to one side and the finished answers stay on screen.
    yield (p) => glide({ x: p.x + Math.min(160, size.width - p.x - 30), y: p.y + 50 }, 700)(p);
    for (const next of styles.filter((x) => x.before === 'end')) {
      yield act(() => restyle(next));
      yield hold(next.hold ?? 1200);
    }
    yield hold(T.endHold);
  }

  /** Starts a run; then each call of `frame()` gives the next `{ x, y, down, keys }`, or null at the end. */
  function play(fps = 30) {
    const ms = 1000 / fps;
    const it = segments();
    let seg = null, t0 = 0, i = 0, pos = { ...home };
    return () => {
      const t = i++ * ms;
      while (!seg || t >= t0 + seg.dur) {
        if (seg) {
          t0 += seg.dur;
          const [x, y] = seg.at(1);
          pos = { x, y };
        }
        const n = it.next();
        if (n.done) return null;
        seg = n.value(pos) ?? { dur: 0, at: () => [pos.x, pos.y] };
      }
      const u = (t - t0) / seg.dur;
      const [x, y] = seg.at(u);
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, down: !!seg.down, keys: seg.keys?.(u) ?? [] };
    };
  }

  /** Red dots where each gesture starts (open the page with ?debug). */
  function debug() {
    for (const card of cards) {
      for (const step of card.gesture(charts[card.id])) {
        const p = step.move ?? step.click;
        if (!p) break; // later steps depend on earlier ones
        const d = document.createElement('div');
        d.className = 'debug-dot';
        d.style.left = `${p.x}px`;
        d.style.top = `${p.y}px`;
        $('stage').append(d);
      }
    }
  }

  await document.fonts.ready;
  place(home.x, home.y);
  if (new URLSearchParams(location.search).has('debug')) debug();
  let next = null;
  window.promo = {
    ready: true,
    size,
    charts,
    play: (fps) => (next = play(fps)),
    frame: () => next(),
    restyle,
  };
}
