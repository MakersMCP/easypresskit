"use strict";

// What runs in a finished page to look at it as a reader sees it: whether all of it is there
// and nothing of it is cut, covered or too pale to read. It knows nothing of how the page was
// made. Its functions go into the page as text, so none of them uses anything of this file but
// the others named beside it in lookAt().

// The lines of words the page draws, each { node, box, rects }: a piece of text, the block it
// stands in, and where each of its lines is now.
function linesOf() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const lines = [];
  for (let node; (node = walker.nextNode()); ) {
    if (!node.data.trim() || node.parentElement.closest("video,title,style")) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter(({ width, height }) => width > 1 && height > 1);
    if (!rects.length) continue;
    let box = node.parentElement;
    while (getComputedStyle(box).display.startsWith("inline") && box.parentElement) box = box.parentElement;
    lines.push({ node, box, rects, range });
  }
  return lines;
}

const begins = (text) => text.trim().replace(/\s+/g, " ").slice(0, 40);

// The words that leave the window, each with the piece of text it stands in.
const isCut = ({ rects }) => rects.some(({ left, right }) => left < -1 || right > document.documentElement.clientWidth + 1);

// Words that leave the window, and those a reader does not see as something lies over them or
// their own box ends before they do: five points of each line are asked what is drawn there.
function coveredOf(lines) {
  const found = [];
  const isSeen = (parent, x, y) => {
    const top = document.elementFromPoint(x, y);
    return Boolean(top) && (top === parent || parent.contains(top) || top.contains(parent));
  };
  for (const line of lines) {
    const { node, range, rects } = line;
    const parent = node.parentElement;
    const isHidden = () => rects.some((_, at) => {
      const now = () => [...range.getClientRects()].filter(({ width, height }) => width > 1 && height > 1)[at];
      const from = now();
      if (from.top < 0 || from.bottom > innerHeight) scrollBy({ top: from.top - innerHeight / 2, behavior: "instant" });
      const { left, top, width, height } = now();
      return [0.02, 0.25, 0.5, 0.75, 0.98].some((share) => !isSeen(parent, left + width * share, top + height / 2));
    });
    if (isCut(line)) found.push(`words are cut: "${begins(node.data)}"`);
    else if (isHidden()) found.push(`words lie under something: "${begins(node.data)}"`);
  }
  scrollTo(0, 0);
  return found;
}

// Words of two boxes that stand side by side in one line with less than a letter between them.
// The box of a line is as high as its font says, and that of an Arabic one reaches far into the
// lines above and below, so a line counts as high as its letters are, about its own middle.
function touchingOf(lines) {
  const letters = ({ left, right, top, bottom }, size) => {
    const [middle, half] = [(top + bottom) / 2, Math.min(bottom - top, size) / 2];
    return { left, right, top: middle - half, bottom: middle + half };
  };
  const sizeOf = ({ parentElement }) => parseFloat(getComputedStyle(parentElement).fontSize);
  const all = lines.flatMap(({ node, box, rects }) => rects.map((rect) => ({ node, box, rect: letters(rect, sizeOf(node)) })));
  all.sort((a, b) => a.rect.top - b.rect.top);
  const found = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length && all[j].rect.top < all[i].rect.bottom - 4; j++) {
      const [one, other] = [all[i], all[j]];
      if (one.box === other.box || one.box.contains(other.box) || other.box.contains(one.box)) continue;
      const [left, right] = one.rect.left < other.rect.left ? [one, other] : [other, one];
      if (right.rect.left - left.rect.right < 4) found.push(`"${begins(left.node.data)}" touches "${begins(right.node.data)}"`);
    }
  }
  return found;
}

// A short word of a value or a label broken in its middle, as the column beside it takes the room.
function brokenOf(cells) {
  const found = [];
  const range = document.createRange();
  const short = /(?<![\p{L}\p{N}])[\p{Script=Latin}\p{Script=Arabic}\p{N}]{2,8}(?![\p{L}\p{N}])/gu;
  for (const cell of cells) {
    const { paddingLeft, paddingRight } = getComputedStyle(cell);
    const room = cell.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode()); ) {
      for (const { 0: word, index } of node.data.matchAll(short)) {
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        const rects = [...range.getClientRects()].filter(({ width }) => width > 0);
        if (new Set(rects.map(({ top }) => Math.round(top))).size < 2) continue;
        if (rects.reduce((sum, { width }) => sum + width, 0) > room - 1)
          found.push(`"${word}" is broken beside "${begins(cell.parentElement.textContent)}"`);
      }
    }
  }
  return found;
}

// Words too pale for their ground: 4.5 to 1, and 3 to 1 for those of 24 px and more.
function paleOf(lines) {
  const pen = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  // Any color of CSS as three numbers of 0 to 1 and how much of it is there.
  const partsOf = (color) => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = color;
    pen.fillRect(0, 0, 1, 1);
    const [red, green, blue, clear] = pen.getImageData(0, 0, 1, 1).data;
    return [red / 255, green / 255, blue / 255, clear / 255];
  };
  const light = (color) => {
    const [red, green, blue] = color.map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const groundOf = (box) => {
    for (let at = box; at; at = at.parentElement) {
      const [red, green, blue, there] = partsOf(getComputedStyle(at).backgroundColor);
      if (there > 0.99) return [red, green, blue];
    }
    return [1, 1, 1];
  };
  const known = new Map();
  const found = [];
  for (const { node } of lines) {
    const parent = node.parentElement;
    if (!known.has(parent)) {
      const style = getComputedStyle(parent);
      const [ink, ground] = [light(partsOf(style.color).slice(0, 3)), light(groundOf(parent))];
      const contrast = (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05);
      known.set(parent, contrast < (parseFloat(style.fontSize) >= 24 ? 3 : 4.5) ? contrast.toFixed(2) : "");
    }
    if (known.get(parent)) found.push(`words have a contrast of ${known.get(parent)} alone: "${begins(node.data)}"`);
  }
  return found;
}

const LIVE = "h1,h2,h3,h4,p,th,td,li,figcaption,a,img,video,figure";

// { wrong, cut, links, ids, words }: what is wrong with the page at this width, the lines of
// words that leave it, where its links lead, the ids it has and all its words.
async function lookAt() {
  for (const image of document.images) image.loading = "eager";
  await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  await document.fonts.ready;
  const wide = document.documentElement.clientWidth;
  const wrong = [];
  if (document.documentElement.scrollWidth > wide) wrong.push("it scrolls sideways");
  const isShown = (one) => one.getClientRects().length > 0;
  for (const image of document.images)
    if (!image.complete || !image.naturalWidth) wrong.push(`a picture does not show here: ${image.getAttribute("src")}`);
  for (const one of [...document.querySelectorAll(LIVE)].filter(isShown)) {
    const { left, right } = one.getBoundingClientRect();
    // The logo of the head is moved by the empty border inside its file, and that alone may lie
    // off the page.
    const moved = one.matches(".logo img") ? new DOMMatrix(getComputedStyle(one).transform).m41 : 0;
    if (left - moved < -1 || right - moved > wide + 1)
      wrong.push(`a ${one.localName} stands outside the page: "${begins(one.textContent)}"`);
  }
  const lines = linesOf();
  wrong.push(...coveredOf(lines), ...touchingOf(linesOf()), ...paleOf(lines));
  wrong.push(...brokenOf([...document.querySelectorAll("th,td")].filter(isShown)));
  const sources = (one) => (one.getAttribute("srcset") || "").split(",").map((part) => part.trim().split(" ")[0]);
  const links = [...document.querySelectorAll("[href],[src],[poster],[srcset]")]
    .flatMap((one) => [...["href", "src", "poster"].map((name) => one.getAttribute(name)), ...sources(one)]);
  const ids = [...document.querySelectorAll("[id]")].map(({ id }) => id);
  const cut = lines.filter(isCut).map(({ node }) => node.data);
  return { wrong: [...new Set(wrong)], cut, links: [...new Set(links.filter(Boolean))], ids, words: document.body.textContent };
}

// The sources of the pictures that do not show, each size of each, as a reader's window may take
// another than this one did.
async function brokenPictures() {
  const sources = [...document.images].flatMap((one) => [one.getAttribute("src"), ...(one.getAttribute("srcset") || "").split(",")]);
  const names = [...new Set(sources.map((part) => part && part.trim().split(" ")[0]).filter(Boolean))];
  const isBroken = async (name) => {
    const image = new Image();
    image.src = name;
    return image.decode().then(() => !image.naturalWidth, () => true);
  };
  const broken = await Promise.all(names.map(isBroken));
  return names.filter((_, at) => broken[at]).map((name) => `a picture does not show: ${name}`);
}

// The expression that looks at the page it is run in.
const LOOK = `(async () => {
  const begins = ${begins};
  const isCut = ${isCut};
  const LIVE = ${JSON.stringify(LIVE)};
  ${[linesOf, coveredOf, touchingOf, brokenOf, paleOf, lookAt].join("\n")}
  return lookAt();
})()`;

const PICTURES = `(${brokenPictures})()`;

// The same for a page of paper: whether a short word of its table is broken.
const BROKEN = `(() => {
  const begins = ${begins};
  ${brokenOf}
  return brokenOf([...document.querySelectorAll("th,td")]).length > 0;
})()`;

module.exports = { LOOK, PICTURES, BROKEN };
