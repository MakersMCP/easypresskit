"use strict";

// The page pictures, drawings and films are looked at in: functions of the browser,
// handed over as text, that see no variable of this file and no module of the kit; and
// the desk, which is what the files that clean them are given.
//
// Each file is handed over by the name it is asked for with. What the page makes stays
// there until it is taken, in pieces, as one message of the browser takes 128 MB.

const LATE = new Error("too late");

// ─── in the page ──────────────────────────────────────────────────────────

async function fileOf(name) {
  return (await fetch(name)).blob();
}

// A file as a picture, turned as it says of itself.
async function opened(name) {
  const image = new Image();
  image.src = URL.createObjectURL(await fileOf(name));
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

function sheet(w, h) {
  const canvas = new OffscreenCanvas(w, h);
  return { canvas, pen: canvas.getContext("2d", { willReadFrequently: true }) };
}

// The sides of a picture as it is seen, or null for one that is cut short: an <img>
// draws half of such a file, and createImageBitmap refuses it.
async function sidesOf(name) {
  try {
    const bitmap = await createImageBitmap(await fileOf(name));
    const sides = [bitmap.width, bitmap.height];
    bitmap.close();
    return sides;
  } catch {
    return null;
  }
}

// Two files beside each other, 512 lines at a time: by how many steps of 255 the point
// that differs most does, in any channel, or 256 for two of other sides; and whether
// the first has a point that is not solid.
async function compared(one, other) {
  const [first, second] = [await opened(one), await opened(other)];
  const [w, h] = [first.naturalWidth, first.naturalHeight];
  if (w !== second.naturalWidth || h !== second.naturalHeight) return { steps: 256, clear: false };
  const lines = Math.min(512, h);
  const [mine, yours] = [sheet(w, lines), sheet(w, lines)];
  let steps = 0;
  let clear = false;
  for (let top = 0; top < h; top += lines) {
    const pixels = [[mine, first], [yours, second]].map(([{ pen }, image]) => {
      pen.clearRect(0, 0, w, lines);
      pen.drawImage(image, 0, -top);
      return pen.getImageData(0, 0, w, Math.min(lines, h - top)).data;
    });
    const [p, q] = pixels;
    // Four channels at once: most points are the same.
    const [P, Q] = pixels.map(({ buffer }) => new Uint32Array(buffer));
    for (let at = 0; at < P.length; at++) {
      if (P[at] >>> 24 !== 255) clear = true;
      if (P[at] === Q[at]) continue;
      for (let k = 4 * at; k < 4 * at + 4; k++) steps = Math.max(steps, Math.abs(p[k] - q[k]));
    }
    if (steps > 1) break;
  }
  return { steps, clear };
}

// The share of the points from line `from` to line `to` of one JPEG that are far from
// the color of another with nothing coded in it, but for its first block.
async function strangePoints(name, empty, { from, to, block }) {
  const flat = async (file) => createImageBitmap(await fileOf(file), { imageOrientation: "none" });
  const [picture, nothing] = [await flat(name), await flat(empty)];
  const { pen } = sheet(picture.width, to - from);
  pen.drawImage(nothing, 0, 0);
  const none = pen.getImageData(32, 32, 1, 1).data;
  pen.drawImage(picture, 0, -from);
  const [wide, high] = block;
  if (picture.width > wide) pen.clearRect(0, 0, wide, high);
  const { data } = pen.getImageData(0, 0, picture.width, to - from);
  picture.close();
  nothing.close();
  let strange = 0;
  for (let at = 0; at < data.length; at += 4) if (data[at + 3] && [0, 1, 2].some((k) => Math.abs(data[at + k] - none[k]) > 24)) strange++;
  return strange / (data.length / 4);
}

// ─── what is made of one ──────────────────────────────────────────────────

// `made` is the page's own list of them, see SCRIPT.
function keep(blob, w, h) {
  made.push(blob);
  return { id: made.length - 1, size: blob.size, w, h };
}
async function piece(id, from, to) {
  const bytes = new Uint8Array(await made[id].slice(from, to).arrayBuffer());
  let text = "";
  for (let at = 0; at < bytes.length; at += 32766) text += btoa(String.fromCharCode(...bytes.subarray(at, at + 32766)));
  return text;
}
function letGo() {
  made.length = 0;
}

function copyOf(image, w, h, ground) {
  const copy = sheet(w, h);
  copy.pen.imageSmoothingQuality = "high";
  if (ground) {
    copy.pen.fillStyle = ground;
    copy.pen.fillRect(0, 0, w, h);
  }
  copy.pen.drawImage(image, 0, 0, w, h);
  return copy;
}

// Copies of a picture, each { w, h, type, quality, ground }.
async function drawn(name, copies) {
  const image = await opened(name);
  const files = [];
  for (const { w, h, type, quality, ground } of copies) {
    const { canvas } = copyOf(image, w, h, ground);
    files.push(keep(await canvas.convertToBlob({ type, quality }), w, h));
  }
  return files;
}

// What is seen of a picture: whether some of it is clear, how sharp its sharpest parts
// are, and of each ground whether an edge of the picture is lost in it.
async function seen(name, grounds) {
  const image = await opened(name);
  const [w, h] = [image.naturalWidth, image.naturalHeight];
  const share = Math.min(1, 2000 / Math.max(w, h));
  const [wide, high] = [w, h].map((side) => Math.max(4, Math.round(side * share)));
  const { data } = copyOf(image, wide, high).pen.getImageData(0, 0, wide, high);
  return { clear: data.some((value, at) => at % 4 === 3 && value < 250), sharp: sharpness(data, wide, high), lost: lostIn(image, grounds) };
}

// How much the brightness jumps from point to point, in squares of 64: that of the
// square with a tenth of all above it, as a photo with a soft background is sharp too.
function sharpness(data, w, h) {
  const light = new Float32Array(w * h);
  for (let at = 0; at < light.length; at++) light[at] = 0.299 * data[4 * at] + 0.587 * data[4 * at + 1] + 0.114 * data[4 * at + 2];
  const squares = [];
  for (let top = 0; top + 64 <= h; top += 64) for (let left = 0; left + 64 <= w; left += 64) squares.push(jumps(light, w, h, left, top));
  squares.sort((a, b) => b - a);
  return squares.length ? squares[Math.floor(squares.length * 0.1)] : null;
}
function jumps(light, w, h, left, top) {
  let [sum, squared, count] = [0, 0, 0];
  for (let y = Math.max(1, top); y < Math.min(h - 1, top + 64); y++) {
    for (let x = Math.max(1, left); x < Math.min(w - 1, left + 64); x++) {
      const at = y * w + x;
      const jump = 4 * light[at] - light[at - 1] - light[at + 1] - light[at - w] - light[at + w];
      sum += jump;
      squared += jump * jump;
      count++;
    }
  }
  return squared / count - (sum / count) ** 2;
}

// Of each ground, whether one side of the picture has it, or is clear, for 60 % of its
// length: such a picture has no edge on a page of that ground.
function lostIn(image, grounds) {
  const w = Math.min(800, image.naturalWidth);
  const h = Math.max(1, Math.round((image.naturalHeight * w) / image.naturalWidth));
  const { pen } = copyOf(image, w, h);
  const [right, bottom] = [Math.max(0, w - 2), Math.max(0, h - 2)];
  const places = [[0, Math.min(1, bottom), w, 1], [0, bottom, w, 1], [Math.min(1, right), 0, 1, h], [right, 0, 1, h]];
  const sides = places.map((place) => pen.getImageData(...place).data);
  return grounds.map((ground) => {
    const color = [1, 3, 5].map((at) => parseInt(ground.slice(at, at + 2), 16));
    return sides.some((data) => {
      let alike = 0;
      for (let at = 0; at < data.length; at += 4)
        if (data[at + 3] < 128 || color.every((value, k) => Math.abs(data[at + k] - value) <= 14)) alike++;
      return alike / (data.length / 4) > 0.6;
    });
  });
}

// ─── a logo ───────────────────────────────────────────────────────────────

// How a logo looks: its ink, the share of its width before and behind it, a ground of
// its own, and whether that one is the grey and white squares a program shows for clear.
async function logoSeen(name) {
  const image = await opened(name);
  const share = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
  const [w, h] = [image.naturalWidth, image.naturalHeight].map((side) => Math.max(8, Math.round(side * share)));
  const { data } = copyOf(image, w, h).pen.getImageData(0, 0, w, h);
  const edge = edgeOf(data, w, h);
  const own = edge.flat ? edge.color : null;
  const inks = new Map();
  const lights = [];
  let [left, right] = [w, -1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = 4 * (y * w + x);
      if (data[at + 3] <= 40 || (own && own.every((value, k) => Math.abs(data[at + k] - value) <= 12))) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      if (data[at + 3] <= 200) continue;
      const color = [data[at], data[at + 1], data[at + 2]];
      const near = color.map((value) => value >> 3).join();
      const there = inks.get(near) || { count: 0, color };
      there.count++;
      inks.set(near, there);
      lights.push(lightOf(color));
    }
  }
  lights.sort((a, b) => a - b);
  // The share of it that a white page swallows, and that a nearly black one does.
  const shareOf = (lost) => lights.filter(lost).length / (lights.length || 1);
  const [most] = [...inks.values()].sort((a, b) => b.count - a.count);
  return {
    ink: most ? hexOf(most.color) : null, light: lights.length ? lights[lights.length >> 1] : null,
    ground: own && hexOf(own),
    lostOnWhite: shareOf((light) => light > 0.73), lostOnBlack: shareOf((light) => light < 0.03),
    squares: edge.squares, left: right < 0 ? 0 : left / w, right: right < 0 ? 0 : (w - 1 - right) / w,
  };
}
function lightOf(color) {
  const [r, g, b] = color.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function hexOf(color) {
  return `#${color.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

// The outermost points of a picture but two: whether 97 % of them are solid and of one
// color, and whether they are of two greys in turn.
function edgeOf(data, w, h) {
  const ring = [];
  const take = (x, y) => ring.push([...data.subarray(4 * (y * w + x), 4 * (y * w + x) + 4)]);
  for (let n = 0; n < 400; n++) {
    const [x, y] = [w, h].map((side) => Math.round(((side - 5) * n) / 399) + 2);
    take(x, 2);
    take(x, h - 3);
    take(2, y);
    take(w - 3, y);
  }
  const solid = ring.filter((point) => point[3] > 247);
  const color = [0, 1, 2].map((k) => solid.map((point) => point[k]).sort((a, b) => a - b)[solid.length >> 1] || 0);
  const alike = solid.filter((point) => color.every((value, k) => Math.abs(point[k] - value) <= 12)).length / ring.length;
  const tones = new Map();
  for (const point of ring) tones.set(point[0] >> 3, (tones.get(point[0] >> 3) || 0) + 1);
  const second = [...tones.values()].sort((a, b) => b - a)[1] || 0;
  const grey = ring.every(([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 10);
  return { color, flat: alike > 0.97, squares: solid.length / ring.length > 0.97 && alike < 0.9 && grey && second / ring.length > 0.3 };
}

// ─── a film ───────────────────────────────────────────────────────────────

// Plays a film at five moments: its sides, its length and the still that varies most. An
// earlier one stays unless a later one varies by a seventh more. Null where it does not play.
async function filmSeen(name, wait) {
  const video = document.createElement("video");
  Object.assign(video, { muted: true, preload: "auto", crossOrigin: "anonymous", src: name });
  // What keeps it from `event`: "" where that came, "fault" where it does not play, and
  // "slow" where neither was heard in `wait` ms.
  const kept = (event) =>
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve("slow"), wait);
      const end = (why) => () => (clearTimeout(timer), resolve(why));
      video.addEventListener(event, end(""), { once: true });
      video.addEventListener("error", end("fault"), { once: true });
    });
  const stop = (why) => (video.removeAttribute("src"), video.load(), { why });
  const first = await kept("loadeddata");
  if (first) return stop(first);
  if (!video.videoWidth || !Number.isFinite(video.duration)) return stop("fault");
  const [w, h, seconds] = [video.videoWidth, video.videoHeight, video.duration];
  const { canvas, pen } = sheet(w, h);
  let best = null;
  for (const share of [0.15, 0.3, 0.45, 0.6, 0.75]) {
    // The picture of that moment is there a little after "seeked": until then the one before
    // it is drawn. A film that shows no new one is drawn as it stands after a while.
    const shown = new Promise((resolve) => video.requestVideoFrameCallback(resolve));
    const there = kept("seeked");
    video.currentTime = seconds * share;
    const why = await there;
    if (why) return stop(why);
    await Promise.race([shown, new Promise((resolve) => setTimeout(resolve, 3000))]);
    pen.drawImage(video, 0, 0);
    const varies = varied(pen.getImageData(0, 0, w, h).data);
    if (best && varies <= best.varies * 1.15) continue;
    best = { varies, still: await canvas.convertToBlob({ type: "image/jpeg", quality: 0.86 }) };
  }
  return { ...stop(""), w, h, seconds, still: keep(best.still, w, h) };
}
function varied(data) {
  let [sum, squared, count] = [0, 0, 0];
  for (let at = 0; at < data.length; at += 404) {
    const light = data[at] + data[at + 1] + data[at + 2];
    sum += light;
    squared += light * light;
    count++;
  }
  return squared / count - (sum / count) ** 2;
}

// ─── the desk ─────────────────────────────────────────────────────────────

const FUNCTIONS = [
  fileOf, opened, sheet, sidesOf, compared, strangePoints, keep, piece, letGo, copyOf, drawn, seen, sharpness, jumps, lostIn,
  logoSeen, lightOf, hexOf, edgeOf, filmSeen, varied,
];
const SCRIPT = `globalThis.kit = (() => {
  const made = [];
  ${FUNCTIONS.map(String).join("\n")}
  return { ${FUNCTIONS.map(({ name }) => name).join(", ")} };
})(); true`;

// The page loads nothing but what it is handed, and nothing in it runs but what the kit
// calls over the browser's own pipe: a drawing is put into it to be measured.
const RULES = [
  "default-src 'none'", "connect-src 'self'", "img-src 'self' blob: data:", "media-src 'self'",
  "style-src 'unsafe-inline'", "font-src data:",
].join("; ");
const PAGE = [
  '<!doctype html><meta charset="utf-8">', `<meta http-equiv="Content-Security-Policy" content="${RULES}">`,
  "<title>-</title><body></body>",
].join("");

// What one message brings of a file, about 25 MB: a multiple of what piece() turns into
// base64 at a time, which is one of three.
const PIECE = 768 * 32766;
// For a picture of 60 million points on a computer with much else to do.
const LONG = 300_000;
// For all pictures, logos and the film of a run together. 750 million points, the most a run
// takes, needed 242 s on two processors, and a run nobody waits for any more should end.
const TOGETHER = 20 * 60_000;
const outOfTime = () => Object.assign(new Error("the time of all pictures together is over"), { outOfTime: true });

//   give(files)          the files the page has now, { name: { bytes, mime } }, and no other
//   run(name, ...args)   a function of the page above
//   take(made)           what the page made, as bytes
//   apart(text, ...args) a function in a world of its own, where nothing of a drawing
//                        that was put into the page can reach it
//   within(ms, work)     the work, or, where it takes longer or Chrome's page breaks on
//                        it, { late: true, broke } from a Chrome started anew, `broke`
//                        where it did: a drawing that hangs holds the one it is drawn in
//   close()
//
// Once `time` ms are over since it was opened, each of the first five fails with outOfTime.
async function openPictures(studio, { time = TOGETHER } = {}) {
  const ends = performance.now() + time;
  // A timer may fire a little before the clock has come to its end, and what is over stays over.
  let isOver = false;
  async function inTime(work) {
    const left = ends - performance.now();
    if (isOver || left <= 0) throw outOfTime();
    let timer = null;
    const end = (reject) => {
      isOver = true;
      reject(outOfTime());
    };
    const over = new Promise((_, reject) => (timer = setTimeout(end, left, reject)));
    const working = work();
    working.catch(() => {});
    try {
      return await Promise.race([working, over]);
    } finally {
      clearTimeout(timer);
    }
  }
  let page = null;
  let world = null;
  let given = [];
  const open = async () => {
    page = await studio.openPage(PAGE, { width: 800, height: 600 });
    world = null;
    given = [];
    await page.evaluate(SCRIPT);
  };
  await open();

  async function apart(text, ...args) {
    if (world === null) {
      const { frameTree } = await page.call("Page.getFrameTree");
      world = (await page.call("Page.createIsolatedWorld", { frameId: frameTree.frame.id })).executionContextId;
    }
    const asked = { functionDeclaration: text, executionContextId: world, arguments: args.map((value) => ({ value })) };
    const { result, exceptionDetails } = await inTime(() =>
      page.call("Runtime.callFunctionOn", { ...asked, returnByValue: true, awaitPromise: true }, LONG));
    if (exceptionDetails) {
      const { exception, text: said } = exceptionDetails;
      throw Object.assign(new Error(String((exception || {}).description || said).split("\n")[0]), { inPage: true });
    }
    return result.value;
  }

  async function within(ms, work) {
    let timer = null;
    const late = new Promise((_, reject) => (timer = setTimeout(() => reject(LATE), ms)));
    const working = work();
    working.catch(() => {});
    try {
      return await Promise.race([working, late]);
    } catch (err) {
      if (err !== LATE && !/crashed/.test(err.message)) throw err;
      await studio.again();
      await open();
      return { late: true, broke: err !== LATE };
    } finally {
      clearTimeout(timer);
    }
  }

  const run = (name, ...args) => inTime(() => page.evaluate(`kit.${name}(...${JSON.stringify(args)})`, LONG));
  return {
    apart,
    within,
    run,
    async give(files) {
      for (const name of given) page.give(name, undefined);
      given = Object.keys(files);
      for (const [name, file] of Object.entries(files)) page.give(name, file);
      await run("letGo");
    },
    async take({ id, size }) {
      const pieces = [];
      for (let at = 0; at < size; at += PIECE) pieces.push(Buffer.from(await run("piece", id, at, at + PIECE), "base64"));
      return Buffer.concat(pieces);
    },
    close: () => page.close(),
  };
}

module.exports = { openPictures, TOGETHER };
