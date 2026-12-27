"use strict";

// Which of the computer's own fonts the PDFs and the pictures to look at are set in where the
// kit has no font with the letters. Paper has no reader's computer that could choose, so this
// one has to: on Ubuntu 22.04 with Noto's fonts for Japanese its first font is one of those,
// which has no ż or İ of its own and sets the accent beside the letter. The press page keeps
// its list of families, as each reader's own computer draws it. After easyphotokit's lib/words.js.

const { stackOf } = require("./fonts");

const ALPHABET = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u;
const PLACE = "stand-letters";

// Whether words are spelled with this letter. Unicode counts signs as Latin too that no word
// needs, such as Ⅳ and the wide Ａ of Japanese, and a font may well leave those to another. A
// letter that somebody struck out is none either.
const isSpelledWith = (letter) =>
  ALPHABET.test(letter) && /^\p{L}/u.test(letter) && !letter.includes("\u0338") && letter.normalize("NFKC") === letter.normalize("NFC");

// In the page: writes the letters once in each weight, and gives those whose accent comes
// beside them. An accent over its letter reaches out as far on both sides. A font that has the
// letter and the accent and no place for it draws the accent 0.37 to 0.74 of the letters'
// height to the right; no accent in its place comes over 0.23. The caron of ď, ľ and ť stands
// beside them by right.
function writeLetters(place, families, letters) {
  const box = document.body.appendChild(Object.assign(document.createElement("div"), { id: place }));
  const pen = new OffscreenCanvas(8, 8).getContext("2d");
  const reach = (text) => {
    const { actualBoundingBoxLeft, actualBoundingBoxRight } = pen.measureText(text);
    return [actualBoundingBoxLeft, actualBoundingBoxRight];
  };
  const isBeside = (letter) => {
    const [bare, ...marks] = letter.normalize("NFD");
    if (!marks.some((one) => one >= "\u0300" && one <= "\u030c") || (marks.includes("\u030c") && "dltL".includes(bare))) return false;
    const [[left, right], [from, to]] = [reach(letter), reach(bare)];
    return right - to - (left - from) > 0.3 * 60;
  };
  const beside = [400, 700].flatMap((weight) => {
    const words = box.appendChild(Object.assign(document.createElement("p"), { textContent: letters.join("") }));
    words.style.cssText = `font:${weight} 60px ${families}`;
    pen.font = `${weight} 60px ${families}`;
    return letters.filter(isBeside);
  });
  box.getBoundingClientRect();
  return [...new Set(beside)];
}

// The fonts Chrome took for the words of each place `selector` names, as it tells them itself.
async function fontsDrawn(page, selector) {
  await page.call("DOM.enable");
  await page.call("CSS.enable");
  const { root } = await page.call("DOM.getDocument", { depth: 0 });
  const { nodeIds } = await page.call("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
  const fonts = [];
  for (const nodeId of nodeIds) fonts.push((await page.call("CSS.getPlatformFontsForNode", { nodeId })).fonts);
  return fonts;
}

async function drawnIn(page, families, letters) {
  const beside = await page.evaluate(`(${writeLetters})(${[PLACE, families, letters].map((one) => JSON.stringify(one)).join()})`);
  const isOne = (await fontsDrawn(page, `#${PLACE} > p`)).every((fonts) => fonts.length === 1);
  await page.evaluate(`document.getElementById("${PLACE}").remove()`);
  return { beside, isOne };
}

// { whole, beside }: whether stackOf() has to put families with every accent before the
// computer's first font, as that has only some of the letters and a word would come out in two
// fonts, or sets accents beside them; and the letters that no such family mends here.
async function standFor(page, all, lang) {
  const letters = all.filter(isSpelledWith);
  if (!letters.length) return { whole: false, beside: [] };
  const first = await drawnIn(page, stackOf(null, lang), letters);
  if (first.isOne && !first.beside.length) return { whole: false, beside: [] };
  const { beside } = await drawnIn(page, stackOf(null, lang, { whole: true }), letters);
  return { whole: true, beside };
}

module.exports = { standFor, fontsDrawn };
