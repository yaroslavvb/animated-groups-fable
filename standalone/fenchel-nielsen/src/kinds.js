// kinds.js — the kind of surface a signature is, for the ⓘ's card. Pure: no page, no document, no data.
//
// A surface of the famous list has a card of its own; any other surface has the card of its kind (cards.js). The same
// rule says which kind a surface of the list belongs to (tools/build-cards.mjs writes it on its card as `family`), so
// that a surface typed into the field and a surface of the list are sorted alike.
import { classifySignature } from './signature.js';

/** The kinds that have a card: the ids of their cards. */
export const KIND_IDS = ['kind-sphere', 'kind-rosette', 'kind-frieze', 'kind-wallpaper', 'kind-triangle', 'kind-cusp', 'kind-funnel', 'kind-closed', 'kind-cone', 'kind-mirror', 'kind-crosscap', 'kind-bad'];

/**
 * The kind of a surface: the id of its kind's card. Read off the signature alone ({ orders, handles, mirrors,
 * funnels, cross, halfFunnels, rosette }, as parseSignature and sigOf give it). A bad one is bad; a spherical one a
 * sphere; a flat one a rosette (5•: one point kept, no repeat), a frieze or a wallpaper. Of the hyperbolic ones an open end says most about a surface, then a crosscap,
 * then a cusp; a triangle (three cone points, or one mirror with three corners) is a triangle; then mirrors, then
 * handles, and what is left is a sphere with cone points.
 */
export function kindOf(sig) {
  const cl = classifySignature(sig);
  if (cl.kind === 'B') return 'kind-bad';
  if (cl.kind === 'S') return 'kind-sphere';
  if (cl.kind === 'E') return cl.subtype === 'rosette' ? 'kind-rosette' : cl.subtype === 'frieze' ? 'kind-frieze' : 'kind-wallpaper';
  const orders = sig.orders || [], mirrors = sig.mirrors || [];
  if ((sig.funnels || 0) + (sig.halfFunnels || 0)) return 'kind-funnel';
  if (sig.cross || 0) return 'kind-crosscap';
  if (orders.includes(Infinity) || mirrors.some((c) => c.includes(Infinity))) return 'kind-cusp';
  if (!(sig.handles || 0) && ((orders.length === 3 && !mirrors.length) || (!orders.length && mirrors.length === 1 && mirrors[0].length === 3))) return 'kind-triangle';
  if (mirrors.length) return 'kind-mirror';
  if (sig.handles || 0) return 'kind-closed';
  return 'kind-cone';
}
