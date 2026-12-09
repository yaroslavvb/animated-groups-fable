// main.js — wake every figure of the page. A figure that fails says so in its own box and leaves the others alone.
import { mount as dance } from './w-dance.js';
import { mount as point } from './w-point.js';
import { mount as octa } from './w-octa.js';
import { mount as forms } from './w-forms.js';
import { mount as torsion } from './w-torsion.js';
import { mount as fricke } from './w-fricke.js';
import { mount as agm } from './w-agm.js';
import { mount as solve } from './w-solve.js';

const MOUNTS = { dance, octa, forms, point, torsion, fricke, agm, solve };
const live = {};
for (const box of document.querySelectorAll('[data-widget]')) {
  const name = box.dataset.widget, fn = MOUNTS[name];
  if (!fn) continue;
  try { live[name] = fn(box); box.dataset.live = '1'; } catch (err) {
    box.dataset.live = '0';
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'This figure could not start: ' + (err && err.message ? err.message : err);
    box.append(note);
    if (typeof console !== 'undefined') console.error(err);
  }
}
window.__figures = live;
document.documentElement.dataset.ready = '1';
