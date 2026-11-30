// press-diff.mjs — what in the cards' DOM changes on a press without a move (debugging the shell's check)
import { openBrowser } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle, setRange, pressRange } from '../../../tools/pagekit.mjs';
const B = await openBrowser();
try {
  const { page } = await newPage(B.browser, viewportOf('desktop'), {});
  await page.goto(B.url('standalone/pqrs-kernel-fields/dev/shell/index.html'));
  await settle(page, 1000);
  await setRange(page, '#cards .pq-card[data-key="01|23"] input[type="range"] >> nth=1', 0.07);
  await settle(page, 800);
  const dump = () => page.evaluate(() => Array.from(document.querySelectorAll('#cards .pq-card')).map((c) => ({ text: c.textContent, off: c.dataset.off, inputs: Array.from(c.querySelectorAll('input')).map((i) => ({ v: i.value, min: i.min, max: i.max, t0: i.style.getPropertyValue('--t0'), t1: i.style.getPropertyValue('--t1'), vt: i.getAttribute('aria-valuetext') })) })));
  const a = await dump();
  await pressRange(page, '#cards .pq-card[data-key="02|13"] input[type="range"] >> nth=1');
  await settle(page, 300);
  const b = await dump();
  console.log(JSON.stringify(a, null, 0));
  console.log(JSON.stringify(b, null, 0));
} finally { await B.close(); }
