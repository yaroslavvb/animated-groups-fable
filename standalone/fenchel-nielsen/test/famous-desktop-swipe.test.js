// Desktop horizontal swipe (two-finger trackpad wheel + mouse drag) for open famous category boards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFamous, sigTextOf, SWIPE, WHEEL } from '../src/famous.js';
import { parseSignature } from '../src/signature.js';

const read = (ascii) => {
  const r = parseSignature(ascii);
  return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' };
};

function makeHarness({ width = 600, height = 400, scrollHeight = 400 } = {}) {
  let nextAnimId = 1;
  class FakeEl {
    constructor(tag, cls = '') {
      this.tagName = tag;
      this.className = cls;
      this.id = '';
      this.dataset = {};
      this.attrs = {};
      this.children = [];
      this.parent = null;
      this.listeners = new Map();
      this.style = {
        transform: '',
        filter: '',
        transition: '',
        setProperty() {},
        removeProperty() {},
      };
      this.scrollHeight = scrollHeight;
      this.clientHeight = height;
      this.clientWidth = width;
      this.scrollTop = 0;
      this.hidden = false;
      this.open = false;
      this.disabled = false;
      this.inert = false;
      this.draggable = true;
      this.isConnected = true;
      this.tabIndex = 0;
      this._captured = new Set();
    }
    get childNodes() { return this.children; }
    get classList() {
      const self = this;
      return {
        add(...cs) {
          const set = new Set(self.className.split(/\s+/).filter(Boolean));
          for (const c of cs) set.add(c);
          self.className = [...set].join(' ');
        },
        remove(...cs) {
          const drop = new Set(cs);
          self.className = self.className.split(/\s+/).filter((c) => c && !drop.has(c)).join(' ');
        },
        contains(c) { return self.className.split(/\s+/).includes(c); },
      };
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    append(...nodes) { this.appendChild(...nodes); }
    appendChild(...nodes) {
      for (const n of nodes) {
        if (n && typeof n === 'object') {
          if (n.parent && n.parent !== this) {
            n.parent.children = n.parent.children.filter((c) => c !== n);
          }
          n.parent = this;
          this.children.push(n);
        }
      }
      return nodes[0];
    }
    replaceChildren(...nodes) {
      for (const c of this.children) c.parent = null;
      this.children = [];
      this.append(...nodes);
    }
    remove() {
      if (this.parent) {
        this.parent.children = this.parent.children.filter((c) => c !== this);
        this.parent = null;
      }
    }
    contains(node) {
      let cur = node;
      while (cur) { if (cur === this) return true; cur = cur.parent; }
      return false;
    }
    cloneNode(deep = false) {
      const c = new FakeEl(this.tagName, this.className);
      c.id = this.id;
      c.dataset = { ...this.dataset };
      c.attrs = { ...this.attrs };
      c.clientWidth = this.clientWidth;
      c.clientHeight = this.clientHeight;
      c.scrollHeight = this.scrollHeight;
      if (deep) {
        for (const ch of this.children) c.appendChild(ch.cloneNode(true));
      }
      return c;
    }
    getBoundingClientRect() {
      let x = 0;
      const m = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec(this.style.transform || '');
      if (m) x = parseFloat(m[1]) || 0;
      const top = this.parent ? -this.parent.scrollTop : 0;
      return { left: x, top, right: x + this.clientWidth, bottom: top + this.clientHeight, width: this.clientWidth, height: this.clientHeight };
    }
    animate() {
      const a = {
        id: '',
        currentTime: 0,
        onfinish: null,
        cancel() {},
      };
      // Finish immediately on next microtask/timer so glides settle predictably in unit tests.
      const id = nextAnimId++;
      a._timer = setTimeout(() => { if (a.onfinish) a.onfinish(); }, 15);
      a.cancel = () => { clearTimeout(a._timer); };
      a._id = id;
      return a;
    }
    setPointerCapture(id) { this._captured.add(id); }
    releasePointerCapture(id) { this._captured.delete(id); }
    addEventListener(type, fn, opts) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push({ fn, capture: opts === true || (opts && opts.capture) });
    }
    dispatch(type, ev = {}) {
      ev.target = ev.target || this;
      ev.defaultPrevented = false;
      ev.preventDefault = ev.preventDefault || (() => { ev.defaultPrevented = true; });
      ev.stopPropagation = ev.stopPropagation || (() => { ev._stopped = true; });
      const chain = [];
      for (let cur = this; cur; cur = cur.parent) chain.push(cur);
      for (let i = chain.length - 1; i >= 0; i--) {
        ev.eventPhase = 1;
        for (const h of chain[i].listeners.get(type) || []) {
          if (h.capture) h.fn(ev);
        }
        if (ev._stopped) return ev;
      }
      for (let i = 0; i < chain.length; i++) {
        ev.eventPhase = i === 0 ? 2 : 3;
        for (const h of chain[i].listeners.get(type) || []) {
          if (!h.capture) h.fn(ev);
        }
        if (ev._stopped) return ev;
      }
      return ev;
    }
    matches(sel) {
      return sel.split(',').some((s) => {
        const cls = s.trim().replace(/^\./, '');
        return this.className.split(/\s+/).includes(cls);
      });
    }
    closest(sel) {
      let cur = this;
      while (cur) { if (cur.matches(sel)) return cur; cur = cur.parent; }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => { for (const c of n.children) { if (c.matches(sel)) out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() {}
  }

  const prevDoc = globalThis.document;
  const prevEl = globalThis.Element;
  const prevGcs = globalThis.getComputedStyle;
  const prevMatch = globalThis.matchMedia;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;

  globalThis.Element = FakeEl;
  globalThis.getComputedStyle = (node) => ({
    paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px',
    transform: node && node.style ? node.style.transform : '',
  });
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 8);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  globalThis.document = {
    createElement: (tag) => new FakeEl(tag),
    createElementNS: (_ns, tag) => new FakeEl(tag),
    getElementById: () => null,
    activeElement: null,
  };

  const dlg = new FakeEl('dialog', 'famous');
  const sheet = new FakeEl('div', 'famous-sheet');
  const head = new FakeEl('div', 'famous-head');
  const back = new FakeEl('button', 'famous-back');
  const down = new FakeEl('button', 'famous-down');
  const steps = new FakeEl('span', 'famous-steps');
  const prev = new FakeEl('button', 'famous-step');
  const next = new FakeEl('button', 'famous-step');
  const body = new FakeEl('div', 'famous-body');
  const board = new FakeEl('div', 'famous-board');
  steps.append(prev, next);
  head.append(back, down, steps);
  body.append(board);
  sheet.append(head, body);
  dlg.append(sheet);

  const chosen = [];
  const famous = createFamous(
    { dialog: dlg, body, list: board, back, down, steps, prev, next },
    { read, current: () => '3333', onChoose: (e) => chosen.push(e.id) },
  );

  const cleanup = () => {
    famous.close();
    globalThis.document = prevDoc;
    globalThis.Element = prevEl;
    globalThis.getComputedStyle = prevGcs;
    globalThis.matchMedia = prevMatch;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  };

  return { famous, dlg, sheet, head, body, board, back, prev, next, chosen, cleanup };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('mouse horizontal drag on an open category pairs live, switches left/right, and suppresses only trailing click', async () => {
  const h = makeHarness();
  try {
    h.famous.open();
    h.famous.go('rosettes');
    assert.equal(h.famous.state().cat, 'rosettes');

    const tile = h.board.querySelector('.famous-tile');
    assert.ok(tile, 'rosettes board renders tiles');

    // Drag left by 120px (> SWIPE.far = 56px) -> switches to friezes.
    tile.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 1, clientX: 300, clientY: 200 });
    tile.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 1, clientX: 294, clientY: 200 });
    assert.equal(h.famous.state().slide.beside, null, 'within 8px slop does not enter drag');

    tile.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 1, clientX: 220, clientY: 202 });
    const mid = h.famous.state();
    assert.equal(mid.cat, 'rosettes', 'category stays rosettes while dragging');
    assert.equal(mid.slide.beside, 'friezes', 'friezes pairs beside rosettes during mouse drag');
    assert.equal(mid.slide.drag, -80, 'drag offset tracks mouse delta');

    tile.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 1, clientX: 180, clientY: 202 });
    tile.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 1, clientX: 180, clientY: 202 });
    assert.equal(h.famous.state().cat, 'friezes', 'releasing past SWIPE.far advances to friezes');

    // Trailing click synthesized after pointerup must NOT select a tile or close the dialog.
    const nextTile = h.board.querySelector('.famous-tile');
    const evTileClick = nextTile.dispatch('click', {});
    assert.equal(evTileClick.defaultPrevented, true, 'trailing click on tile is suppressed');
    assert.deepEqual(h.chosen, [], 'trailing click must not choose a group');
    assert.equal(h.famous.isOpen(), true, 'trailing click must not close dialog');

    await wait(30);

    // Drag right by 120px -> switches back to rosettes.
    h.body.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 2, clientX: 150, clientY: 200 });
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 2, clientX: 230, clientY: 201 });
    assert.equal(h.famous.state().slide.beside, 'rosettes', 'rosettes pairs when dragging right');
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 2, clientX: 270, clientY: 201 });
    h.body.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 2, clientX: 270, clientY: 201 });
    assert.equal(h.famous.state().cat, 'rosettes', 'dragging right returns to rosettes');

    // Trailing click on dialog backdrop after drag must not close dialog.
    h.dlg.dispatch('click', { target: h.dlg });
    assert.equal(h.famous.isOpen(), true, 'trailing backdrop click after drag is suppressed');

    await wait(30);

    // Normal clicks still work on next button and on tiles!
    h.next.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 3, clientX: 580, clientY: 20 });
    h.next.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 3, clientX: 581, clientY: 20 });
    h.next.dispatch('click', {});
    assert.equal(h.famous.state().cat, 'friezes', 'normal click on next arrow still advances');

    await wait(30);
    const tileToPick = h.board.querySelector('.famous-tile');
    tileToPick.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 4, clientX: 120, clientY: 160 });
    tileToPick.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 4, clientX: 122, clientY: 161 });
    tileToPick.dispatch('click', {});
    assert.deepEqual(h.chosen, [tileToPick.dataset.id], 'normal click within 8px slop still selects group');
  } finally {
    h.cleanup();
  }
});

test('mouse drag rejects steep vertical movement, short release settles back, and edge applies drag resistance', async () => {
  const h = makeHarness();
  try {
    h.famous.open();
    h.famous.go('spherical');

    // Steep vertical movement must not trigger horizontal swipe.
    h.body.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 10, clientX: 200, clientY: 100 });
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 10, clientX: 215, clientY: 160 });
    assert.equal(h.famous.state().slide.drag, 0, 'steep movement stays out of horizontal drag');
    h.body.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 10, clientX: 215, clientY: 160 });

    // Dragging right at the first category (spherical) hits boundary with 0.3x resistance and settles back.
    h.body.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 11, clientX: 200, clientY: 100 });
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 11, clientX: 300, clientY: 100 });
    assert.equal(h.famous.state().slide.beside, null, 'no previous category at spherical');
    assert.equal(h.famous.state().slide.drag, 30, 'boundary drag applies 0.3x rubber-band resistance');
    h.body.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 11, clientX: 300, clientY: 100 });
    await wait(40);
    assert.equal(h.famous.state().cat, 'spherical');
    assert.equal(h.famous.state().slide.drag, 0);

    // Short drag left (< SWIPE.far, < SLIDE.far * width) after holding settles back without switching.
    h.body.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 12, clientX: 200, clientY: 100 });
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 12, clientX: 160, clientY: 100 });
    assert.equal(h.famous.state().slide.beside, 'rosettes');
    h.body.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 12, clientX: 160, clientY: 100 });
    await wait(40);
    assert.equal(h.famous.state().cat, 'spherical', 'short drag settles back to spherical');
    assert.equal(h.famous.state().slide.beside, null);
  } finally {
    h.cleanup();
  }
});

test('horizontal trackpad wheel switches left/right, absorbs inertial tail without double-stepping, and preserves vertical scroll', async () => {
  const h = makeHarness({ width: 600, height: 400, scrollHeight: 700 });
  try {
    h.famous.open();
    h.famous.go('rosettes');

    // Vertical scroll inside scrollable famous-body must NOT be prevented and must NOT switch category.
    const vertEv = h.board.dispatch('wheel', { deltaX: 1, deltaY: 45, deltaMode: 0, cancelable: true });
    assert.equal(vertEv.defaultPrevented, false, 'vertical scroll inside scrollable body is preserved');
    assert.equal(h.famous.state().cat, 'rosettes');
    assert.equal(h.famous.state().slide.beside, null);

    // Moderate horizontal wheel left (deltaX > 0) pairs friezes live, then commits after debounce.
    const w1 = h.board.dispatch('wheel', { deltaX: 80, deltaY: 2, deltaMode: 0, cancelable: true });
    assert.equal(w1.defaultPrevented, true, 'horizontal wheel prevents browser back/forward scroll');
    assert.equal(h.famous.state().cat, 'rosettes', 'mid-gesture waits for rest or commit threshold');
    assert.equal(h.famous.state().slide.beside, 'friezes', 'friezes pairs live during horizontal wheel');
    assert.equal(h.famous.state().slide.drag, -80);

    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().cat, 'friezes', 'debounce commits one step to friezes');

    //Wait past cooldown before testing fast flick + macOS inertial tail.
    await wait(WHEEL.cooldown + 40);

    // Fast flick right -> wallpapers, plus macOS inertial wheel events that must NOT double-step to hyperbolic-triangles.
    h.board.dispatch('wheel', { deltaX: 130, deltaY: 0, deltaMode: 0, cancelable: true });
    await wait(12);
    h.board.dispatch('wheel', { deltaX: 110, deltaY: 0, deltaMode: 0, cancelable: true }); // crosses 0.35 * 600 = 210
    assert.equal(h.famous.state().cat, 'wallpapers', 'fast flick commits to wallpapers');

    // Inertial tail events arriving right after commit must be eaten without double-stepping!
    for (const d of [70, 50, 35, 20, 12, 6, 3]) {
      await wait(14);
      const tailEv = h.board.dispatch('wheel', { deltaX: d, deltaY: 0, deltaMode: 0, cancelable: true });
      assert.equal(tailEv.defaultPrevented, true);
    }
    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().cat, 'wallpapers', 'inertial tail must not double-step past wallpapers');

    // Wait for cooldown + tail to clear, then horizontal wheel right (deltaX < 0) goes back to friezes.
    await wait(WHEEL.cooldown + 40);
    h.board.dispatch('wheel', { deltaX: -90, deltaY: 0, deltaMode: 0, cancelable: true });
    assert.equal(h.famous.state().slide.beside, 'friezes', 'negative deltaX pairs previous category friezes');
    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().cat, 'friezes', 'negative deltaX switches back to friezes');

    // Short wheel gesture (< SWIPE.far) settles back without switching.
    await wait(WHEEL.cooldown + 40);
    h.board.dispatch('wheel', { deltaX: 25, deltaY: 0, deltaMode: 0, cancelable: true });
    assert.equal(h.famous.state().slide.beside, 'wallpapers');
    await wait(WHEEL.endMs + 60);
    assert.equal(h.famous.state().cat, 'friezes', 'short wheel gesture settles back to friezes');
    assert.equal(h.famous.state().slide.beside, null);

    // Level 0 (bags grid, at === null): horizontal wheel must NOT open or switch categories.
    h.famous.go(null);
    assert.equal(h.famous.state().level, 0);
    h.board.dispatch('wheel', { deltaX: 150, deltaY: 0, deltaMode: 0, cancelable: true });
    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().level, 0);
    assert.equal(h.famous.state().cat, null);
  } finally {
    h.cleanup();
  }
});
