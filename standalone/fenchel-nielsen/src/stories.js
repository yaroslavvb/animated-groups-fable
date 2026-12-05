// stories.js — who looked at a surface, when it appeared, how, and why it matters: a few plain sentences for the ⓘ.
//
// His ask, Fri 4 Dec 2026, about 20:20, in the session: "The information cards should say stuff about the Orbifold ,
// the whole thing about cutting into parts, just basic information, and some historical information about who looked
// at it, when it appeared, how, why it's significant." And his note of 18:13 that day: "The about page should give
// maybe a personal touch. So it should give historical information why the [orbifold] was proposed, what's special
// about it, when somebody was first talking about it. So yeah, focus more on this human element rather than technical
// stuff, unless this technical stuff is a connection, a surprising connection between fields."
//
// Three things are here, and page.js (buildInfo) puts them on the card:
//   STORIES   one for each surface of the famous list (famous-data.js), by its id there. People, years and why it
//             matters; no formulas. It follows describe.js's own note on the card and does not repeat it.
//   FAMILY    what is said of a surface that is not on the list, by its kind.
//   CUT_STORY, ORBIFOLD_STORY   the two accounts that hold for every surface, folded away on the card until asked for.
//
// How they were written. Not copied from the showcase's "More" texts, which are dense with presentations and with
// anecdotes I could not check. Each fact here is one I could check (English Wikipedia's articles, read 4 Dec 2026, and
// Dunham's paper of 2009 on Circle Limit IV, the publisher's note on Fenchel and Nielsen's book) or that is in every
// textbook; where no one's name belongs to a surface the
// story says so. Two rules of his hold for every line: nothing of the area ("in the descriptions, I don't need the
// area", 3 Dec 2026), and nothing of the scissors (4 Dec 2026). test/stories.test.js holds the first.

import { FAMOUS } from './famous-data.js';
import { classifySignature, parseSignature } from './signature.js';
import { keyOfSig } from './describe.js';

export const STORIES = {
  // ---- the sphere
  'star-532': 'The icosahedron and the dodecahedron, with which Euclid’s Elements end, have this symmetry: 120 motions, mirrors among them. So does a football of twelve pentagons and twenty hexagons, and so does the molecule of sixty carbon atoms that Harold Kroto, Robert Curl and Richard Smalley found in 1985 and named after the architect Buckminster Fuller.',
  532: 'The sixty turns of the icosahedron, without its mirrors. They are the even permutations of five things, the group that stands in the way of a formula for the equation of the fifth degree; Felix Klein built a whole book on that in 1884, Lectures on the Icosahedron. In 1962 Donald Caspar and Aaron Klug explained by this group how a small virus builds its round coat from many copies of one protein. A protein has a handedness, so the coat has turns and no mirrors.',
  'star-432': 'The symmetry of the cube and of the octahedron: 48 motions, mirrors among them. Crystals of table salt have it. Johann Hessel listed it in 1830 among the 32 symmetries a crystal can have; his list lay unread until it was printed again in 1897.',
  432: 'The 24 turns of a cube. Each turn shuffles the cube’s four long diagonals, and every shuffle of the four comes from just one turn. So this is the group of all permutations of four things, which Lagrange had studied in 1770 to see why the equation of the fourth degree can be solved.',
  'star-332': 'The symmetry of the regular tetrahedron: 24 motions, one for each way of permuting its four corners. Methane has it: one carbon atom with four hydrogens round it. That carbon’s four bonds point to the corners of a tetrahedron was proposed in 1874 by Jacobus van ’t Hoff and by Joseph Le Bel, each on his own; van ’t Hoff was 22.',
  '3-star-2': 'The symmetry of a crystal of pyrite, fool’s gold, and of the classic volleyball of eighteen panels. It has 24 motions, as many as the cube has turns and as the tetrahedron has symmetries, and it is neither of those: third-turns about four axes, and three mirrors at right angles that none of the axes lies in.',
  332: 'The twelve turns of a regular tetrahedron: the even permutations of its four corners. It is the smallest group to break a rule one might hope for: its size can be divided by six, and no six of its motions form a group of their own.',
  '2-star-2': 'The symmetry of the seam of a tennis ball or a baseball: two mirrors that cross at a right angle, and half-turns about two axes that lie in neither mirror. Eight motions in all.',
  'star-222': 'The symmetry of a brick: three mirrors at right angles, eight motions. The mirrors cut the sphere into eight triangles with three right angles each, as the equator and two meridians cut the globe.',
  222: 'Half-turns about three axes at right angles; with the motion that does nothing, four in all. Felix Klein named this group in 1884: the Vierergruppe, the four-group. It is the smallest group that is not one motion repeated.',
  'star-225': 'The symmetry of a prism on a regular pentagon: five upright mirrors and a level one, twenty motions. No crystal can have it, because fives do not repeat through space. Molecules can: the cage of seventy carbon atoms, found in 1985 beside the more famous one of sixty, has it.',
  'star-hemi': 'One mirror, and nothing else: the symmetry of a face, a leaf, a butterfly, an aeroplane. Folded along the mirror the sphere becomes half a sphere with the mirror for its rim. Hermann Weyl began his book Symmetry (1952) with it, as the first symmetry anyone notices.',
  'cross-rp2': 'Every point of the sphere is matched with the point opposite. What is left is the projective plane, the plane of perspective drawing with its horizon added; like a Möbius band it has only one side. David Hilbert set his student Werner Boy to prove that it cannot be built in space without a sharp pinch. In 1901 Boy built it: a surface that passes through itself and is smooth everywhere.',
  'trivial-1': 'No symmetry at all: the sphere with nothing folded. Every pattern on the sphere wraps this sphere round its own orbifold a whole number of times, and that number is the count of the pattern’s motions.',

  // ---- the seven strips
  'frieze-ii': 'The simplest strip pattern: one shape repeated along a line. John Conway named each of the seven strip patterns after a way of leaving footprints, and this one is the hop. The seven were listed by George Pólya in 1924, Paul Niggli in 1926 and Andreas Speiser in 1927. Rolled up, a period of the strip is a tube open at both ends.',
  'frieze-ix': 'The footprints of someone walking: left, right, left. Each print is the one before it, slid along and flipped over, and there is no mirror anywhere. John Conway, who named the seven strip patterns after footprints, called this one the step. Rolled up, a period of the strip is a Möbius band.',
  'frieze-istar': 'Both feet together, again and again: John Conway’s jump, one of the seven strip patterns he named after footprints. A mirror runs along the middle of the strip. Fold the strip along it and roll it up: a tube with a mirror at one end, open at the other.',
  'frieze-star-ii': 'Mirrors across the strip, two in every period: what one sees standing between two facing mirrors. John Conway, who named the seven strip patterns after footprints, called it the sidle. A row of pointed fence posts has it.',
  'frieze-22i': 'Half-turns about points along the middle of the strip, and no mirror: John Conway’s spinning hop. A border of running S-shaped scrolls has it. Folded up, a period is half a pillow: two half-turn points and an open end.',
  'frieze-2stari': 'Mirrors across the strip and half-turn points halfway between them: John Conway’s spinning sidle. A zigzag has it, and so does a sine wave: the mirrors stand at the crests and the troughs, the half-turn points where the wave crosses its middle line.',
  'frieze-star-22i': 'A mirror along the strip and mirrors across it: John Conway’s spinning jump, the richest of the seven strip patterns, with the other six inside it. A ladder has it. The anthropologist Dorothy Washburn and the mathematician Donald Crowe sorted the ornament of whole cultures by which of the seven strips it uses (Symmetries of Culture, 1988).',

  // ---- the seventeen wallpapers
  'wp-star-632': 'The honeycomb’s symmetry: a kaleidoscope of three mirrors at 90°, 60° and 30°. David Brewster, who patented the kaleidoscope in 1817, built this one too, and found it “very beautiful”. It is one of the 17 ways a pattern can fill the plane. Evgraf Fedorov proved in 1891 that there are 17 and no more; George Pólya, who did not know of it, proved it again in 1924.',
  'wp-star-442': 'Square tiles on a floor: a kaleidoscope of three mirrors at 90°, 45° and 45°. David Brewster built one soon after he patented the kaleidoscope in 1817, and called its pattern “very pleasing”. With ∗632 and ∗333 it is one of the only three triangles of mirrors that fill a flat table with one room and its reflections.',
  'wp-star-333': 'Three equal mirrors, with 60° at every corner: the kaleidoscope that is easiest to build. David Brewster, who patented the kaleidoscope in 1817, called its endless field of triangles “uncommonly splendid”.',
  'wp-star-2222': 'A room with four mirror walls: stand between two facing mirrors, then close the corridor with two more. David Brewster built it as a kaleidoscope of four mirrors. It is the only one of the four flat kaleidoscopes that can change shape: its one number says how long the room is for its width.',
  'wp-632': 'Turns by a sixth, a third and a half, and no mirror: the honeycomb kaleidoscope ∗632 with its mirrors taken out, so that the pattern has a handedness. George Pólya drew one pattern for each of the 17 wallpapers in his paper of 1924. In 1937 M. C. Escher’s brother Berend, a geologist, sent him that paper; Escher copied out its pictures and made his own from them.',
  'wp-442': 'Quarter-turns about two kinds of point and half-turns about a third, and no mirror: the square kaleidoscope ∗442 with its mirrors taken out. A quilt of pinwheels has it. It is one of the 17 wallpapers of Evgraf Fedorov’s list of 1891.',
  'wp-333': 'Third-turns about three kinds of point, and nothing else: the simplest pattern on the grid of triangles. Two equilateral triangles sewn together along their edges make its orbifold, a small cushion with three corners. It is one of the 17 wallpapers of Evgraf Fedorov’s list of 1891.',
  'wp-2222': 'Long before it had a name it was at work inside the theory of elliptic functions. The function ℘ of Karl Weierstrass, from his lectures of the 1860s, is exactly this folding: it lays a flat torus two to one onto a sphere, with four special points where the fold turns.',
  'wp-4star2': 'Quarter-turn points that no mirror passes through, and mirrors that cross at right angles between them: neighbouring pinwheels turn opposite ways. M. C. Escher’s first angels and devils, a drawing of 1941, have this symmetry. In 1960 he took them into the hyperbolic plane, as Circle Limit IV.',
  'wp-3star3': 'Third-turn points of two kinds: some where three mirrors cross, some that no mirror passes through. Its sibling ∗333 has every third-turn point on the mirrors, and telling the two apart is a classic exercise. John Conway’s symbols do it at a glance: here a 3 stands before the star.',
  'wp-2star22': 'The symmetry of an ordinary brick wall, each course shifted half a brick against the next: mirrors through the middles of the bricks, and half-turn points in the joints between the courses, off the mirrors. Of the 17 wallpapers it may be the one seen most often.',
  'wp-22star': 'Mirrors in one direction only, with half-turn points halfway between them. Rows of waves stacked crest over crest have it. Folded up it is a disc with a mirror for its rim and two half-turn points inside.',
  'wp-star-star': 'Mirrors in one direction and a repeat along them: stripes of upright tulips. Folded up it is a flat band with a mirror at each edge. With ∗×, ×× and o it is one of the four wallpapers in which nothing turns, and their orbifolds are the four flat surfaces without special points: a band, a Möbius band, a Klein bottle and a torus.',
  'wp-star-cross': 'Mirrors in one direction, and between them lines along which the pattern slides and flips. Folded up it is a Möbius band with a mirror for its edge: the one-sided band that Johann Listing and August Möbius each described in 1858, here made flat.',
  'wp-22x': 'Half-turns, and slides with a flip in two directions, and not one mirror: the symmetry of herringbone brickwork and parquet. It is among the hardest of the 17 wallpapers to recognise by eye. Folded up it is a projective plane with two cone points.',
  'wp-xx': 'Slides with a flip and nothing else: parallel tracks of footprints, left, right, left. Folded up it is a Klein bottle, the closed one-sided surface that Felix Klein described in 1882, here made flat. M. C. Escher’s Horseman (1946) has this symmetry: the riders of one colour go left, their mirror images go right.',
  'wp-o': 'Repeats in two directions and nothing else. Folded up it is a torus: the screen of the arcade game Asteroids (1979), where a ship that leaves at the right comes back at the left, and one that leaves at the top comes back at the bottom. The shapes a flat torus can have form a surface of their own, the modular surface, 23∞ on this page.',

  // ---- triangles of the hyperbolic plane
  'star-237': 'A triangle of mirrors with angles of 90°, 60° and a seventh of 180°. Nothing the hyperbolic plane can be folded into is smaller. Felix Klein drew its tiling of the disc in 1878, to show the 168 symmetries of his quartic curve. That nothing smaller exists was proved in 1945 by Carl Ludwig Siegel, in Princeton, where he had gone in 1940 to be out of Nazi Germany.',
  237: 'Adolf Hurwitz proved his bound in 1893, in Zürich, fifteen years after Felix Klein had found the first surface that reaches it. Such surfaces are rare. The next has seven handles and 504 symmetries; Robert Fricke found it in 1899 and Murray Macbeath found it again in 1965. Macbeath had shown in 1961 that the list never ends.',
  'star-238': 'The triangle of mirrors with angles of 90°, 60° and an eighth of 180°, the next after ∗237. Ninety-six of them tile Bolza’s surface, the most symmetric surface with two handles, which Oskar Bolza described in 1887.',
  238: 'Oskar Bolza described the surface in 1887, six years before Hurwitz’s general bound. He was a student of Felix Klein’s who went to America and helped to build the mathematics department at Chicago. In 2021 the physicist Joseph Maciejko and the mathematician Steven Rayan took Bolza’s surface as the repeating cell of a crystal in curved space, to ask how electrons would move in one.',
  'star-239': 'The third in the row ∗237, ∗238, ∗239: a triangle of mirrors with angles of 90°, 60° and a ninth of 180°, each a little larger than the one before. Triangles like these fill a chapter of Robert Fricke and Felix Klein’s book of 1897. No surface as famous as Klein’s or Bolza’s belongs to this one; it is here to show how the row goes on.',
  'star-245': 'The triangle of mirrors with angles of 90°, 45° and 36°. Two hundred and forty of them tile Bring’s curve, a surface with four handles named after Erland Bring, who in 1786, at Lund, was trying to simplify the equation of the fifth degree.',
  245: 'The curve is named after Erland Bring, a professor of history at Lund, who in 1786 brought the general equation of the fifth degree down to one with only three terms. The name is Felix Klein’s. Its 120 symmetries are the permutations of five things, and no surface with four handles has more.',
  '2-3-13': 'Some triangle groups come from the arithmetic of whole numbers, as the modular group does, and most do not. Kisao Takeuchi found all that do in 1977: there are 85. In the row 237, 238, 239 and so on, every one up to 12 is on his list, and this is the first that is not.',
  '2-3-30': 'The last of the row 237, 238, 239 and so on that comes from the arithmetic of whole numbers. On Kisao Takeuchi’s list of 1977 the row runs from 7 to 12, then 14, 16, 18, 24 and 30, and there it stops.',
  'star-642': 'The picture that set off M. C. Escher’s Circle Limits. H. S. M. Coxeter printed this tiling of the disc in a paper of 1957 and sent it to Escher, whom he had met in 1954. Escher wrote back in December 1958 that the figure had given him “quite a shock”: it showed how shapes can shrink towards a rim for ever. He had worked out its circles with compass and ruler, and sent Circle Limit I with the letter.',
  '2-star-32': 'The symmetry of M. C. Escher’s Circle Limit I (1958), his first woodcut of the hyperbolic plane: white fish and black fish along the lines of the mirrors. He was not content with it. The fish meet head to head and tail to tail, with no flow from one to the next and no colour of their own for each row; Circle Limit III was his answer.',
  '3-star-4': 'The symmetry of M. C. Escher’s Circle Limit II (1959), its colours aside: crosses in red and black that shrink towards the rim. It is the least known of his four Circle Limits.',
  433: 'M. C. Escher cut it in 1959. The white lines along the backs of the fish look like the straight lines of the hyperbolic plane, and are not: H. S. M. Coxeter showed in 1979 that each keeps a fixed distance from a straight line and meets the rim at about 80°, not 90°. Escher had drawn them so by eye.',
  '4-star-3': 'The symmetry of the outlines in M. C. Escher’s last Circle Limit, Heaven and Hell (1960): angels and devils, each the ground between the others. The print itself keeps much less. Along each of three lines through the centre Escher drew the devils in full at one end and the angels at the other, and Douglas Dunham showed in 2009 that those three mirrors, and the third-turns they make between them, are all the symmetry the print has.',
  'star-3333': 'A room of four mirror walls that meet at 60°. Douglas Dunham wrote in 2009 that he had “erroneously thought” this was the symmetry of M. C. Escher’s Circle Limit IV “until very recently”. In the same paper he drew angels and devils that do have it.',
  'star-452': 'The triangle of ∗245 again, read by its pentagons: four pentagons with five right angles meet at every corner, where a flat floor has four squares. H. S. M. Coxeter listed it among the regular tilings of the hyperbolic plane. Twenty-four of the pentagons close up into Bring’s curve.',
  'star-552': 'Five pentagons at every corner and five corners on every pentagon: a tiling that is its own dual, as the grid of squares is on a flat floor. Twelve of its pentagons close up into Bring’s curve, as twelve make a dodecahedron on the sphere.',

  // ---- cusps
  '23i': 'Its picture, a keyhole-shaped region and its copies, was first printed by Felix Klein in 1878, who credited Richard Dedekind. A hundred years later it gave mathematics one of its strangest coincidences. In 1978 John McKay noticed that 196884, a number from the function that maps this surface onto the sphere, is one more than 196883, a number from the Monster, the largest of the sporadic simple groups. John Conway called it moonshine; Richard Borcherds proved in 1992 that it is no accident.',
  'star-23i': 'A triangle of mirrors with angles of 90° and 60° and its third corner at infinity. A ray of light bouncing inside it spells out a continued fraction, bounce by bounce, as Emil Artin saw in 1924. The copies of the triangle touch the rim at the fractions, joined by the rule that John Farey, a geologist, noticed in 1816 and could not prove; Cauchy proved it that year.',
  iii: 'Émile Picard was 22 when he proved that, in 1879. A hundred years later the same surface turned up in the theory of numbers. G. V. Belyi showed in 1979 that the curves given by equations with algebraic numbers are exactly those that can be laid over this surface, branching only at its three punctures. Alexander Grothendieck wrote that never had so deep and puzzling a result been proved in so few lines, and built his “children’s drawings” on it.',
  'star-iii': 'A triangle with all three corners at infinity and mirrors for sides. Its copies cut the disc along the fractions: every fraction is a corner, and two fractions a/b and c/d are joined by a side exactly when ad − bc is 1 or −1. John Farey, a geologist, noticed the rule behind this in 1816. Charles Haros had printed it in 1802, and nobody had read him.',
  '2ii': 'A point of the modular surface is a lattice in the plane; a point of this surface is a lattice with one of its three sublattices of index 2 picked out. It is the first of a family, one surface for each whole number in place of 2. That every elliptic curve with rational coefficients is the image of one of the family is the modularity theorem, of which Andrew Wiles proved enough in 1994 to settle Fermat’s Last Theorem.',
  '3ii': 'The next in the family after 2∞∞: a lattice with one of its four sublattices of index 3 picked out. Ramanujan’s cubic identities live on this surface. In 1991 Jonathan and Peter Borwein built on it a twin of Gauss’s arithmetic–geometric mean, a rule that computes π and triples the number of correct digits at every step.',
  oi: 'Andrey Markov met those numbers in 1879, in St Petersburg, asking how badly a number can be approximated by fractions; Harvey Cohn saw in 1955 that they are lengths on a torus. In 1991 Greg McShane found, in his thesis, a sum over all the closed curves that do not cross themselves which comes to the same on every punctured torus, whatever its shape. Maryam Mirzakhani turned his identity into a way of computing the volumes of the spaces of all surfaces, in her thesis of 2004.',
  iiii: 'Four cusps on a sphere. Its shape is one complex number, the cross-ratio of its four points, which may be anything but 0, 1 and ∞: so the space of all spheres with four punctures is itself a sphere with three punctures. In its most symmetric shape the cusps sit like the corners of a tetrahedron.',
  '24i': 'Erich Hecke introduced this family of groups in 1936, in Hamburg, to learn which series of numbers have a symmetry of the kind Riemann’s zeta function has. The modular group slides the half-plane by 1; this one slides it by the square root of 2. In his row 23∞, 24∞, 25∞ and so on, only three come from the arithmetic of whole numbers: the modular group, this one and 26∞.',
  '25i': 'Erich Hecke’s group that slides the half-plane by the golden ratio (1936). For fifty years it was a curiosity, the first in his row 23∞, 24∞, 25∞ that does not come from the arithmetic of whole numbers. Then, in 1989, William Veech found it at work in a game: on a billiard table shaped like a regular pentagon a ball behaves almost as simply as on a square one, and this group is the reason.',
  '26i': 'Erich Hecke’s group that slides the half-plane by the square root of 3 (1936). In his row 23∞, 24∞, 25∞ and so on, only three come from the arithmetic of whole numbers: the modular group, 24∞ and this one. It is the surface 3∞∞ folded in half.',
  '222i': 'A torus with a puncture has a half-turn that fixes three of its points. Fold the torus by it and this is left: a pillow with three corners and a cusp. Every shape of the punctured torus o∞ is a shape of this, and every closed curve on the torus that does not cross itself becomes a line here from one corner to another. No one’s name is on it; it is the plainest way to look at a handle.',
  '22stari': 'No one’s name is on this one. It is the strip pattern 2∗∞ with one more half-turn point put in: with that the strip can no longer lie flat, and it gains a shape that can change.',
  ostari: 'No one’s name is on this one. It is here as the simplest surface with both a handle and a crown: a mirror with a corner, here a corner at infinity.',
  '333stari': 'No one’s name is on this one. It is what the surfaces 333∗2, 333∗3, 333∗4 and so on tend to: the corner on the mirror grows sharper each time, and here it has gone off to infinity.',

  // ---- funnels
  fff: 'The piece that every other surface on this page is cut into. Cut along three seams it falls into two hexagons with six right angles each, and that is why a pair of pants has exactly one shape for each choice of the lengths round its three legs. Werner Fenchel and Jakob Nielsen built their coordinates on this. The name is the topologists’: a waist and two cuffs.',
  'star-star-star': 'A pair of pants with a mirror at each of its three hems, so that it ends where the open pants fff run on for ever. Fold a surface with two handles along a mirror that cuts it into a front and a back, and this is one of the halves. No one’s name is on it.',
  ffi: 'A pair of pants with two flaring legs and the third drawn out to a cusp. Surfaces with both kinds of end are where one studies how waves scatter and die away rather than ring; David Borthwick’s book of 2007 is the standard account.',
  fii: 'Two cusps and one flaring leg. Its only number is the length round the leg; shrink that to nothing and the leg becomes a third cusp, which gives the rigid sphere with three punctures, ∞∞∞.',
  ff: 'The simplest hyperbolic surface with a closed curve on it: the plane folded by one slide along a line, repeated. It is also a part of every surface with an open end on this page, since beyond its cuff each funnel is exactly one half of this tube.',
  of: 'A torus with a hole that flares. Robert Fricke and Felix Klein described all its shapes in 1897 by three numbers, one for each of three loops, tied to the size of the hole by a single equation; few spaces of shapes were written down so exactly so early. With the hole shrunk to a puncture it is o∞, where Markov’s numbers and McShane’s identity live.',
  '22f': 'No one’s name is on this one. It is the strip pattern 22∞ carried into the hyperbolic plane: there, when its two half-turn points are moved apart, the open end flares. Its one number is how far apart they are.',
  '23f': 'The modular surface 23∞ with its cusp opened into a funnel. The modular group is made by a half-turn and a third-turn about two points at one exact distance from each other. Move the points a little further apart and the cusp opens. No one’s name is on it: it is one step off the most famous surface of all.',
  '222f': 'The torus with a flaring hole, of, folded in half by its half-turn, as 222∞ is the punctured torus folded: three half-turn points and a funnel, with the same three numbers of shape as the torus.',
  ffff: 'A sphere with four flaring holes. Friedrich Schottky made such surfaces in 1877 by pairing off circles in the plane, long before anyone drew their funnels. Cut across the middle it is two pairs of pants, and how far one is turned against the other before they are joined again is its Twist.',
  oof: 'Two handles and one flaring hole. It can be cut into pants in two really different ways: by a curve that splits it in two, and by curves that do not. On surfaces with two handles Maryam Mirzakhani’s count of the closed curves that do not cross themselves (2004) tells how often each kind turns up among the long ones.',
  '2fstar': 'A cone point, a funnel and a mirror: three different kinds of end on one pair of pants. No one’s name is on it.',
  'star-bar-3': 'Three mirrors in the hyperbolic plane that never meet, even at infinity. A ray of light among them is a pinball among three bumpers: almost every shot escapes, and the few that stay for ever form a dust of paths. In 1989 physicists made the flat version of the game, three discs on a table, their model of chaotic scattering (Pierre Gaspard and Stuart Rice; Predrag Cvitanović and Bruno Eckhardt).',

  // ---- closed surfaces, pillows, crosscaps
  oo: 'The first closed surface whose shape takes six numbers to say. Bernhard Riemann counted them in 1857, for any number of handles, without saying what the numbers were; three cuts, each with a Length and a Twist, are one way to name them. Oswald Teichmüller showed in 1939 that all the shapes together make a space as simple as flat space of six dimensions.',
  ooo: 'Felix Klein found that shape in 1878, at 29, studying an equation of the seventh degree that comes from elliptic functions. Twenty-four heptagons tile it, three at every corner. Since 1993 a marble carving of it by Helaman Ferguson, The Eightfold Way, has stood at the mathematics institute in Berkeley: follow its edges, turning left and right by turns, and after eight edges you are back where you began.',
  oooo: 'One of its shapes is Bring’s curve, with 120 symmetries that keep its handedness, the permutations of five things: the most a surface with four handles can have. Hurwitz’s bound would allow 252, and no surface with four handles reaches it. Twelve pentagons tile the curve, five at every corner, in the pattern of Kepler’s small stellated dodecahedron.',
  ooooooo: 'After Klein’s quartic, the next surface with as many symmetries as Hurwitz’s bound allows has seven handles and 504 of them. Robert Fricke found it in 1899. It was forgotten, and Murray Macbeath found it again in 1965; it carries his name.',
  o2: 'A torus with one cone point. A flat torus has no room for one: a single cone point is enough to force the hyperbolic plane. It is the punctured torus o∞ with the puncture closed to a point of 180°, and it keeps the torus’s two numbers of shape. No one’s name is on it.',
  o33: 'No one’s name is on this one. It is here because it is small and has a little of everything: a handle to open, two cone points to cut between, and Twists that can be seen.',
  2223: 'The flat pillowcase 2222 with one corner sharpened from 180° to 120°: that is enough to leave the plane, and no hyperbolic orbifold without mirrors or crosscaps that can change shape is smaller. The quadrilateral with three right angles is named after Johann Heinrich Lambert, who studied it in 1766 while trying to prove Euclid’s parallel postulate. He came within a step of the hyperbolic plane: its fourth angle, he remarked, would be sharp on a sphere of imaginary radius.',
  3333: 'A pillow with four corners of 120°. It is the test piece of this page: with four points alike, every cut looks like every other, and what a Twist does shows plainly. Cut in half by a mirror it is the room ∗3333. No one’s name is on it.',
  22222: 'Each way of cutting it into pants sets two pairs of its five points apart, and two pairs can be chosen in fifteen ways. Draw a dot for each of the ten pairs and join two dots when the pairs share no point: the drawing is the Petersen graph, which Julius Petersen published in 1898, and its fifteen lines are the fifteen choices.',
  222222: 'That every surface with two handles has such a half-turn was known in the nineteenth century. Joan Birman and Hugh Hilden showed in 1971 that the fold carries everything with it: the shapes of the two surfaces match one for one, and so do the ways of stirring them. To study a surface with two handles it is enough to braid six points on a sphere.',
  'star-22222': 'A pentagon with five right angles and mirrors for sides. No such pentagon can be drawn on a flat sheet; the hyperbolic plane has a whole family of them, with two numbers of shape. Two of them sewn together make the pillow 22222. Its larger sibling, the hexagon with six right angles, is half of a pair of pants.',
  '23x': 'A cone point of order 2, one of order 3 and a crosscap. It is the modular surface’s one-sided cousin, 23∞ with the cusp traded for a crosscap, and among the hyperbolic orbifolds without mirrors that can change shape none is smaller. No one’s name is on it.',
  xxx: 'Walther Dyck, a student of Felix Klein’s, showed in 1888 that a handle beside a crosscap can be traded for two more crosscaps: three crosscaps are a torus with one. With that the list of closed surfaces could be written down: a sphere with handles, or a sphere with crosscaps. This is the smallest of the one-sided ones that is hyperbolic.',
  'star-3-star': 'A band between two mirrors, one smooth and one with a corner of 60°. On a flat sheet the band between two mirrors, ∗∗, has no shape but its width. Here the corner fixes the size of the band, and still it can be made wider or narrower. No one’s name is on it.',
  '333x': 'The pillow 3333 with one corner traded for a crosscap: a walk across it can come back mirror-reversed. No one’s name is on it.',
  '333star': 'The pillow 3333 with one corner traded for a smooth mirror. Laid against its reflection it is a sphere with six cone points. No one’s name is on it.',
};

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (n) => (n >= 0 && n < WORDS.length ? WORDS[n] : String(n));

/** What is said of a surface that is not on the famous list, by its kind. */
export const FAMILY = {
  sphere: 'A pattern on the sphere. There are fourteen kinds: seven that go with the regular solids, and seven endless rows that go with prisms. Johann Hessel found the ones a crystal can have in 1830; his list lay unread until it was printed again in 1897.',
  flat: 'A flat pattern: one of the seven strips or the seventeen wallpapers. Evgraf Fedorov proved in 1891 that there are seventeen wallpapers and no more; George Pólya, who did not know of it, proved it again in 1924.',
  triangle: 'A triangle group: the hyperbolic plane tiled by one triangle. H. A. Schwarz met such triangles in 1873, in a question about differential equations. Henri Poincaré saw in 1880 that the motions behind them are those of the hyperbolic plane; the idea came to him, he wrote, as he put his foot on the step of an omnibus at Coutances.',
  closed: (g) => `A closed surface with ${word(g)} handles. Bernhard Riemann counted in 1857 that the shape of a surface with g handles takes 6g − 6 numbers, without saying which. Here they are ${6 * g - 6}: a Length and a Twist for each of ${word(3 * g - 3)} curves.`,
  bad: 'One of the bad orbifolds: no pattern on the sphere, the plane or the hyperbolic plane folds up into it. William Thurston listed them in his notes of 1978–80: the teardrop, the spindle with two unlike points, and each of the two cut in half by a mirror.',
  hyperbolic: 'Henri Poincaré showed in 1882 how every surface like this comes from a polygon in the hyperbolic plane: when the polygon’s angles fit together round each corner, its copies fill the plane with no gap and no overlap. That the motions behind such tilings are those of the hyperbolic plane had come to him two years before, he wrote, as he put his foot on the step of an omnibus at Coutances.',
};

/** The account of the cut: what it is, then who thought of it. Folded away on the card until it is asked for. */
export const CUT_STORY = {
  key: 'cut',
  title: 'Cutting into pairs of pants',
  paras: [
    'Cut a hyperbolic surface along closed curves that do not cross, until nothing more can be cut, and it falls into pairs of pants: pieces with three ends. An end may be a cut, a cone point, a cusp, a funnel, a mirror or a crosscap. A pair of pants has no freedom left, for the sizes of its three ends fix its shape. So the whole surface is known from two numbers for each cut: its Length, and the Twist with which the two sides are joined again. These are the Fenchel–Nielsen coordinates, and the sliders of this page. A funnel or a smooth mirror brings a Length of its own, and a cut from mirror to mirror has no Twist: the line above counts them for this surface.',
    'Bernhard Riemann counted in 1857 that a closed surface with g handles has 6g − 6 numbers of shape, without saying which. The cuts say which: 3g − 3 Lengths and 3g − 3 Twists. Werner Fenchel and Jakob Nielsen worked this out in Copenhagen, in a book Nielsen had begun before the Second World War. Nielsen, a Dane, had studied the maps of a surface to itself since his thesis of 1913. Fenchel had come from Göttingen in 1933, when the Nazi laws put Jews out of their posts. Their manuscript went from hand to hand for decades and was printed only in 2003, after both had died.',
    'William Thurston made pants an everyday tool in the 1970s. In the 1980s Scott Wolpert found that Lengths and Twists are exactly the right pairs for measuring volume in the space of all shapes. Maryam Mirzakhani used that in 2004 to compute those volumes and to count the closed curves on a surface that do not cross themselves, work for which she received the Fields Medal in 2014.',
  ],
};

/** The account of the word: what an orbifold is, then where the idea and the name come from. Folded away likewise. */
export const ORBIFOLD_STORY = {
  key: 'orb',
  title: 'Orbifolds, and who named them',
  paras: [
    'An orbifold is a pattern folded up, every repeat laid on one copy. What is left is a surface with a few special places: cone points, where the pattern turns about a point; mirrors, and corners where mirrors meet; and handles, crosscaps, cusps and open ends. The signature at the head of this card lists them in John Conway’s notation of 1992: a number for a cone point, ∗ for a mirror with the numbers of its corners after it, o for a handle, × for a crosscap. On this page ∞ is a cusp and f a funnel.',
    'Such surfaces are older than their name. Henri Poincaré and Felix Klein folded the hyperbolic plane by groups of motions in the 1880s. Ichirô Satake defined the general object in 1956 and called it a V-manifold. The word orbifold was chosen by a vote in William Thurston’s course at Princeton in 1976–77, after he had tried “manifolded”; his notes say the terminology “should not be blamed on me”.',
  ],
};

// The famous surface that a signature is, however it is written (732 is 237): describe.js's key of a signature to
// the first entry of the list with that key. (∗245 and ∗452 are one triangle and two entries: the first has the key.)
let byKey = null;
function idOfKey(key) {
  if (!byKey) {
    byKey = new Map();
    for (const e of FAMOUS.entries) {
      const r = parseSignature(e.ascii);
      if (!r || !r.orders) continue;
      const k = keyOfSig(r);
      if (!byKey.has(k)) byKey.set(k, e.id);
    }
  }
  return byKey.get(key) || null;
}

function familyOf(sig) {
  const cl = classifySignature(sig);
  if (cl.kind === 'B') return FAMILY.bad;
  if (cl.kind === 'S') return FAMILY.sphere;
  if (cl.kind === 'E') return FAMILY.flat;
  const orders = sig.orders || [], H = sig.handles || 0, mirrors = sig.mirrors || [];
  const plain = !(sig.cross || 0) && !(sig.funnels || 0) && !(sig.halfFunnels || 0);
  if (plain && !mirrors.length && !orders.length && H >= 2) return FAMILY.closed(H);
  if (plain && !H && !mirrors.length && orders.length === 3) return FAMILY.triangle;
  if (plain && !H && !orders.length && mirrors.length === 1 && mirrors[0].length === 3) return FAMILY.triangle;
  return FAMILY.hyperbolic;
}

/**
 * The story of a surface: { id, text, own }. `sig` is its signature as parseSignature and sigOf give it; `id` is its
 * id on the famous list where the page knows it (the surface as the list writes it), which is asked first. own: the
 * story is this surface's; otherwise it is its kind's.
 */
export function storyOf(sig, id = null) {
  if (id && STORIES[id]) return { id, text: STORIES[id], own: true };
  let k = null;
  try { k = idOfKey(keyOfSig(sig)); } catch { k = null; }
  if (k && STORIES[k]) return { id: k, text: STORIES[k], own: true };
  let text = '';
  try { text = familyOf(sig); } catch { text = ''; }
  return { id: null, text, own: false };
}
