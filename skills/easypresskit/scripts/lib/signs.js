"use strict";

// The signs with a stroke through them, such as ≠, on paper and in the pictures to look at. Many
// a font has none of its own and is given the plain sign with a stroke laid over it, and one
// that places no such mark, as Noto Sans, has the stroke beside the sign. So such a sign is drawn
// by a font of this computer that has it in one piece, by a face for these signs alone, and the
// words keep their font. The press page itself is left to each reader's computer. After
// easycarouselkit's lib/accents.js.

const { WHOLE } = require("./fonts");
const { fontsDrawn } = require("./stand");

const STROKE = "\u0338";

// Those of some letters that Unicode has as one character, as it has ≠, and not a letter somebody
// struck out.
const struckIn = (letters) => [...new Set(letters.map((letter) => letter.normalize("NFC")))]
  .filter((letter) => [...letter].length === 1 && letter.normalize("NFD").endsWith(STROKE));

// A page's HTML with each such sign as one character: text copied out of a PDF can have "=" and
// the stroke by itself, and that no font draws in one piece.
const HTML_OF = { "<": "&lt;", ">": "&gt;" };
const TWO_PARTS = new RegExp(`(&lt;|&gt;|[^\\s<>"'&;])${STROKE}`, "gu");
const withWholeSigns = (html) => html.replace(TWO_PARTS, (both, sign) => {
  const plain = Object.keys(HTML_OF).find((one) => HTML_OF[one] === sign) || sign;
  const whole = `${plain}${STROKE}`.normalize("NFC");
  return [...whole].length === 1 ? whole : both;
});

// Those that are the mirror image of one another, two by two: between words from right to left
// Chrome draws the other one, of a font that has it.
const MIRRORED = "∉∌∤⫮≮≯≰≱≴≵≸≹⊀⊁⊄⊅⊈⊉⋠⋡⋢⋣⋪⋫⋬⋭";
const mirrorOf = (sign) => (MIRRORED.includes(sign) ? MIRRORED[MIRRORED.indexOf(sign) ^ 1] : "");

// The families that are tried: the computer's first font, those with every accent, and at the
// end those made for signs, of macOS and of Windows. Menlo comes first of these, as it has a bold
// face too.
const FAMILIES = ["system-ui", ...WHOLE, "Menlo", '"Apple Symbols"', '"Segoe UI Symbol"'];
const WEIGHTS = [400, 700];

// ─── in the page ──────────────────────────────────────────────────────────

// Writes each { font, sign } in a line of its own and gives for each whether its stroke comes
// beside it: its ink reaches further to the right than the plain sign's does, or out of the
// room it takes, as the plain sign can come from another font, a wider one.
function writeSigns(place, asked) {
  const box = document.body.appendChild(Object.assign(document.createElement("div"), { id: place }));
  const pen = new OffscreenCanvas(8, 8).getContext("2d");
  const reach = (text) => {
    const { actualBoundingBoxLeft, actualBoundingBoxRight, width } = pen.measureText(text);
    return [actualBoundingBoxLeft, actualBoundingBoxRight, width];
  };
  const beside = asked.map(({ font, sign }) => {
    box.appendChild(Object.assign(document.createElement("p"), { textContent: sign, style: `font:${font}` }));
    pen.font = font;
    const [[left, right, width], [from, to]] = [reach(sign), reach(sign.normalize("NFD")[0])];
    return Math.max(right - to - (left - from), right - width) > 0.1 * 100;
  });
  box.getBoundingClientRect();
  return beside;
}

// Whether each { name, sign, weight }, a font by its PostScript name, has the sign itself: as a
// face for this sign alone holds none of its pieces, one that has it not lets it fall through to
// the `probes`, which are of two widths.
function haveSigns(asked, probes) {
  const pen = new OffscreenCanvas(8, 8).getContext("2d");
  return Promise.all(asked.map(async ({ name, sign, weight }, at) => {
    const family = `easypresskit try ${at}`;
    const face = new FontFace(family, `local(${JSON.stringify(name)})`, { unicodeRange: `U+${sign.codePointAt(0).toString(16)}` });
    if (!(await face.load().then(() => true, () => false))) return false;
    document.fonts.add(face);
    const [one, other] = probes.map((probe) => {
      pen.font = `${weight} 100px "${family}", "${probe}"`;
      return pen.measureText(sign).width;
    });
    document.fonts.delete(face);
    return Math.abs(one - other) < 1;
  }));
}

// ─── which font draws a sign ──────────────────────────────────────────────

const PLACE = "signs-with-a-stroke";
const run = (page, work, ...given) => page.evaluate(`(${work})(${given.map((one) => JSON.stringify(one)).join()})`);

// Draws each { families, weight, sign } and gives it with `name`, the PostScript name of the font
// that drew it, `family`, and `isApart`, whether its stroke is a piece of its own beside it.
async function drawn(page, asked) {
  const written = asked.map(({ families, weight, sign }) => ({ font: `${weight} 100px ${families}`, sign }));
  const beside = await run(page, writeSigns, PLACE, written);
  const fonts = await fontsDrawn(page, `#${PLACE} > p`);
  await page.evaluate(`document.getElementById("${PLACE}").remove()`);
  return asked.map((one, at) => {
    const [{ postScriptName: name = "", familyName: family = "" } = {}] = fonts[at];
    const pieces = fonts[at].reduce((sum, { glyphCount }) => sum + glyphCount, 0);
    return { ...one, name, family, isApart: beside[at] && pieces > 1 };
  });
}

// For { sign, weight } the PostScript name of a font that has the sign whole, or "". For a family
// that is not here Chrome takes a font of its own, once a regular one for bold words, so that
// answer is good only where no family of the list has the sign itself.
async function fontFor(page, { sign, weight }, probes) {
  const tried = await drawn(page, FAMILIES.map((families) => ({ families, sign, weight })));
  const have = await run(page, haveSigns, tried, probes);
  const good = tried.filter((_, at) => have[at]);
  const isNamed = ({ families, family }) => families === "system-ui" || families.replaceAll('"', "") === family;
  return (good.find(isNamed) || good[0] || { name: "" }).name;
}

// The rules of the face `name` for one sign, `fonts` having its font for each of WEIGHTS. Where one
// serves both it is named once, and Chrome makes the bold sign of it.
function rulesOf(name, sign, fonts) {
  const range = [sign, mirrorOf(sign)].filter(Boolean).map((one) => `U+${one.codePointAt(0).toString(16)}`).join();
  const weights = fonts[0] === fonts[1] ? WEIGHTS.slice(0, 1) : WEIGHTS;
  return weights.map((weight, at) =>
    `@font-face{font-family:${name};src:local(${JSON.stringify(fonts[at])});font-weight:${weight};unicode-range:${range}}`);
}

// How the signs with a stroke among `letters` come out in each of `stacks`, lists of families as
// CSS has them: { css, names, apart }. `css` holds the faces, "" where all come out well, `names`
// by its stack those to go before it (withSigns), and `apart` the signs no font here has whole.
// Each sign has a face of a name of its own: of one name Chrome takes the bold faces alone for bold
// words, and a sign whose font has no bold one would be left to the font of the words.
async function signsFor(page, stacks, letters, probes) {
  const none = { css: "", names: {}, apart: [] };
  const signs = struckIn(letters);
  if (!signs.length) return none;
  const each = stacks.flatMap((families) => signs.flatMap((sign) => WEIGHTS.map((weight) => ({ families, sign, weight }))));
  const all = await drawn(page, each);
  const broken = all.filter(({ isApart }) => isApart);
  const found = new Map();
  const key = ({ sign, weight }) => `${sign} ${weight}`;
  for (const one of broken) if (!found.has(key(one))) found.set(key(one), await fontFor(page, one, probes));
  const [css, names] = [[], {}];
  for (const [nth, stack] of stacks.entries()) {
    const faces = [];
    for (const sign of signs) {
      const both = all.filter((one) => one.families === stack && one.sign === sign);
      const fonts = both.map((one) => (one.isApart ? found.get(key(one)) : one.name));
      if (!both.some(({ isApart }) => isApart) || fonts.includes("")) continue;
      faces.push(`"easypresskit sign ${sign.codePointAt(0).toString(16)} ${nth + 1}"`);
      css.push(...rulesOf(faces.at(-1), sign, fonts));
    }
    if (faces.length) names[stack] = faces.join();
  }
  const apart = broken.filter((one) => !found.get(key(one))).map(({ sign }) => sign);
  return { css: css.join("\n"), names, apart: [...new Set(apart)] };
}

module.exports = { signsFor, withWholeSigns };
