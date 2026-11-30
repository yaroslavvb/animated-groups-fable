// the glue's overlayModel without its DOM imports (for node scripts)
import { buildPatternModel } from '../../../two-features-two-handles/src/handles.js';
import { sealLines } from '../../src/pattern/seals.js';
export function overlayModelNode(state, lines) {
  const model = buildPatternModel(state, { dark: false });
  const cones = model.A.classes.filter((c) => c.n > 1 && c.kind === 'cone').map((c) => c.id);
  const out = { ...model, marks: cones, lines: [], dots: [], design: () => [], paper: false };
  if (lines) out.lines = sealLines(state, out);
  return out;
}
