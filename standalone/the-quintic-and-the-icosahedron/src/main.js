// main.js — every figure of the page that can be played with is a block with data-widget; each is set going here.

import { mountDance } from './w-dance.js';
import { mountPaint } from './w-paint.js';
import { mountLayers } from './w-layers.js';
import { mountOrbit } from './w-orbit.js';

const MOUNTS = { dance: mountDance, paint: mountPaint, layers: mountLayers, orbit: mountOrbit };

function start() {
  for (const box of document.querySelectorAll('[data-widget]')) {
    // one figure that fails must not take the page's other figures with it
    try { MOUNTS[box.dataset.widget](box); box.classList.add('is-live'); } catch (err) { box.classList.add('is-broken'); console.error(err); }
  }
  document.documentElement.dataset.ready = '1';
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
