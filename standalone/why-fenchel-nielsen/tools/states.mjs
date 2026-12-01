// states.mjs — the states of the Fenchel–Nielsen page that the tutorial shows, as the page's own addresses.
//
// One shape of the twice-punched donut o33 (a handle and two cone points of order 3): the shape the page opens on,
// cut in the three ways the page offers. Each address was read off the page after pressing Cut there (README, "The
// numbers"); B and C carry the view the page wrote at the cut, so all three show the pattern in the same place.
export const STATE = {
  // the waist, then the cut round P and Q (the same curve as the cut round both ends of the handle)
  A: 'k=o33&p=aAb.b01&c=2_0_1_o0/3.6_0_2',
  // the waist, then the cut round P and the end o- of the handle
  B: 'k=o33&p=a0b.1bA&c=2_0.0256_1_o0/5.25995_-0.22843_2&v=0_-1.5945669712_0.6857890503_2.3356099798',
  // the waist, then the cut round Q and the end o- of the handle
  C: 'k=o33&p=a1b.Ab0&c=2_0_1_o0/3.33236_0_2&v=0_-2.3903961328_1.1636948603_-2.2302242203',
};

// Where the page is served: a link to a state is written against the GitHub Pages copy, because the Spacesheep
// viewer loses the fragment of a link on most openings (README, "Links to a state").
export const PAGE = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html';
export const SPACE = 'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen';
// "Pairs of pants", the page in three steps (his ask of 1 Dec 2026 in the page's own session), opened on the donut
export const SIMPLE = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-simple.html#k=o33';
