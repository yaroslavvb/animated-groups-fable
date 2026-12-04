// jets-list.mjs — the surfaces his ask for the Jets print names (Fri 4 Dec 2026): "everything in the famous orbifold
// list and also the ones which are listed at the top in the orbifold selector".
import { FAMOUS } from '../src/famous-data.js';

/** The twenty chips that stood over the signature field that noon. (They left the page the same afternoon.) */
export const CHIPS = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f'];

/** A signature as an address spells it: i for ∞, * for ∗, x for ×. */
export const ascii = (sig) => sig.replace(/∞/g, 'i').replace(/∗/g, '*').replace(/×/g, 'x');

/** Those chips and the book's groups, each surface once, as an address spells it. */
export const precoded = () => [...new Set([...CHIPS, ...FAMOUS.entries.map((e) => e.ascii)].map(ascii))];
