"use strict";

// Which of the three arrangements a page gets, and the rows of its pictures. The material
// decides and no parameter does: twelve kits were laid out by this rule, and with another
// arrangement none was plainly better and four were plainly worse.
//
//   screens   a wall of pictures of one shape, as of an app
//   band      one wide picture and at most three more
//   side      all else, no picture too

const { contrast, luminance } = require("./color");

const shapeOf = ({ w, h }) => w / h;
const sum = (numbers) => numbers.reduce((all, one) => all + one, 0);

// Two pictures have one shape where nobody sees a difference, 6 % at most.
const ALIKE = 0.06;
const WIDE = 1.45;
// The least shape of a first picture that opens a page of screens. An upright one there
// pushes the facts below the first look.
const OPENS = 1.25;

function layoutOf(shapes) {
  const alike = (shape) => shapes.filter((other) => Math.abs(Math.log(other / shape)) < ALIKE).length;
  const most = Math.max(0, ...shapes.map(alike));
  if (most >= 6 && most >= 0.7 * shapes.length) return { layout: "screens", why: `${most} of ${shapes.length} pictures have one shape` };
  if (!shapes.length) return { layout: "side", why: "there is no picture" };
  if (shapes[0] < WIDE) return { layout: "side", why: "the first picture is not wide" };
  if (shapes.length > 4) return { layout: "side", why: `there are ${shapes.length} pictures of different shapes` };
  const others = shapes.length === 1 ? "no others" : `only ${shapes.length} pictures`;
  return { layout: "band", why: `the first picture is wide and there are ${others}` };
}

// ─── the rows ─────────────────────────────────────────────────────────────

// Where a run of shapes is broken so that all rows come near one sum of shapes, which makes
// them near one height: the least cost of all ways, found from the front.
function breaksOf(shapes, { target, most }) {
  const best = [{ cost: 0, from: -1 }];
  for (let end = 1; end <= shapes.length; end++) {
    best[end] = { cost: Infinity, from: 0 };
    for (let from = Math.max(0, end - most); from < end; from++) {
      const all = sum(shapes.slice(from, end));
      // A row of less than a square is one picture as high as the window.
      const cost = best[from].cost + Math.log(all / target) ** 2 + (all < 1 ? 0.3 : 0);
      if (cost < best[end].cost - 1e-9) best[end] = { cost, from };
    }
  }
  const breaks = [];
  for (let end = shapes.length; end > 0; end = best[end].from) breaks.unshift([best[end].from, end]);
  return breaks;
}

// Pictures in rows of one height, each shown whole and in their order: [{ pictures, sum,
// capped, height }]. `target` is the sum of shapes a row should have, `most` how many stand in
// one, and a row whose sum is under `cap` is `capped`, no wider than 33rem times its sum, as
// one upright picture would else be higher than the window. `height` is the most pixels a row
// can be high before one of its pictures is drawn larger than it is. A picture lower than LOW
// is not asked, as it would make all beside it small: it ends at its own width instead.
const LOW = 240;
function rowsOf(pictures, { target, most, cap }) {
  const shapes = pictures.map(shapeOf);
  const upright = shapes.every((shape) => shape < 0.8);
  const wanted = upright ? { target: Math.min(target, 3.1), most: Math.max(most, 7) } : { target, most };
  return breaksOf(shapes, wanted).map(([from, end]) => {
    const row = pictures.slice(from, end);
    const all = sum(row.map(shapeOf));
    const heights = row.map(({ h }) => h);
    const high = heights.filter((h) => h >= LOW);
    return { pictures: row, sum: all, capped: all < cap, height: Math.min(...(high.length ? high : heights)) };
  });
}

// { layout, why, hero, rows, pairs, odd, upright }: `why` in words for PRESSKIT.md, `hero`
// whether the first picture opens the page, `rows` those of the rest. On a phone they stand
// one below the other, but `pairs`, many or upright ones, two by two; `odd` is then whether
// the first takes a whole line, so that none is left alone at the end.
function arrange(pictures) {
  const shapes = pictures.map(shapeOf);
  const { layout, why } = layoutOf(shapes);
  const isWall = layout === "screens";
  const hero = pictures.length > 0 && (!isWall || shapes[0] >= OPENS);
  const rest = hero ? pictures.slice(1) : pictures;
  const upright = rest.length > 0 && rest.every((one) => shapeOf(one) < 0.95);
  const pairs = rest.length > 3 && (upright || (isWall && rest.length > 5));
  const rows = rowsOf(rest, isWall ? { target: 4.6, most: 4, cap: 2.4 } : { target: 2.8, most: 4, cap: 1.4 });
  return { layout, why, hero, rows, pairs, odd: pairs && !upright && rest.length % 2 === 1, upright };
}

// ─── the logo of a ground ─────────────────────────────────────────────────

// The least contrast of a logo with what it stands on. It is large and no word to be read.
const SEEN = 2.6;
const isFlat = (logo) => shapeOf(logo) > 1.8;

// Whether a logo can be seen on a ground: one with a ground of its own only where that is
// the same, one of many colors where it is one for such a ground.
function reads({ ground: own, ink, on }, ground) {
  if (own) return contrast(own, ground) < 1.12;
  if (ink) return contrast(ink, ground) >= SEEN;
  return on === (luminance(ground) < 0.18 ? "dark" : "light");
}

// The logo for the head of a page on `ground`, or null: of those that read there the first
// that is wide, as that has the name in it, else the first.
function logoFor(logos, ground) {
  const seen = logos.filter((logo) => reads(logo, ground));
  return seen.find(isFlat) || seen[0] || null;
}

module.exports = { shapeOf, isFlat, arrange, rowsOf, logoFor };
