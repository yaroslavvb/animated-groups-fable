// paste-tutorial.mjs — puts src/tutorial.html between src/page.template.html's two TUTORIAL markers (idempotent).
//   node dev/shell/paste-tutorial.mjs          (test/page.test.js pins that the template holds exactly this text)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../../src');
const A = '<!-- TUTORIAL:BEGIN -->', B = '<!-- TUTORIAL:END -->';
const template = readFileSync(resolve(src, 'page.template.html'), 'utf8');
const tutorial = readFileSync(resolve(src, 'tutorial.html'), 'utf8').replace(/\s+$/, '');
const a = template.indexOf(A), b = template.indexOf(B);
if (a < 0 || b < a) { console.error('paste-tutorial: the template has no TUTORIAL markers'); process.exit(1); }
const next = `${template.slice(0, a + A.length)}\n${tutorial}\n${template.slice(b)}`;
if (next === template) console.log('paste-tutorial: the template already holds this tutorial');
else { writeFileSync(resolve(src, 'page.template.html'), next); console.log(`paste-tutorial: pasted ${tutorial.length} characters of src/tutorial.html into src/page.template.html`); }
