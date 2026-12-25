"use strict";

// A logo made clean: a drawing by svgclean.js, with a large PNG beside it for the
// programs that open no SVG, or a PNG or JPEG as any picture is. And how it looks, as a
// page needs it: its ink, the ground it is for, and whether it has a ground of its own.

const { refusal, note } = require("./faults");
const { read, kindOf } = require("./meta");
const { nameless } = require("./nameless");
const { luminance } = require("./color");
const { cleanDrawing, STEP_MS, SLOW } = require("./svgclean");
const { cleanFile, bytesOf, ENDING, LABEL } = require("./pictures");
const { fileFault, wholeParts } = require("./tight");
const { POINTS_MOST, SIDE_MOST } = require("./findfiles");
const { count, list } = require("./text");

const PNG_SIDE = 2400;
const DRAWING_MOST = 2e6;
// An ink lighter than this is for a dark ground: white has 1, a middle grey 0.21.
const LIGHT_INK = 0.4;

// What went, in the words a note has for it.
const WENT = { place: "the place it was taken", hour: "the hour", words: "words", camera: "the camera" };

// A PNG or JPEG inside a drawing, made clean like any other.
async function pictureInside(desk, bytes, went, points) {
  const facts = ["jpeg", "png", "webp"].includes(kindOf(bytes)) ? read(bytes) : null;
  if (!facts || !facts.whole || facts.animated) return { why: "holds a broken picture; export it again" };
  points.all += facts.w * facts.h;
  if (points.all > POINTS_MOST || Math.max(facts.w, facts.h) > SIDE_MOST)
    return { why: "holds a picture of too many pixels; export it smaller" };
  const got = await cleanFile(desk, bytes);
  if (got.fault) return { why: "holds a broken picture; export it again" };
  for (const kind of got.held) went.add(kind);
  return { mime: `image/${got.kind}`, bytes: got.bytes };
}

function fontInside(bytes) {
  try {
    return { bytes: nameless(bytes) };
  } catch {
    return { why: "holds a font whose names cannot be taken out; turn the words into outlines in the drawing program" };
  }
}

function notesOf({ hidden, dark, unseen, looked, shapes }, went, called) {
  const once = { once: true };
  const say = (words) => note("ask", `${called} ${words}`, once);
  const notes = [];
  if (hidden) notes.push(say(`had ${count(hidden, "hidden part")}; ${hidden === 1 ? "it is" : "they are"} out. Look at the logo.`));
  if (dark) notes.push(say("changes its colors in the dark; the light form was taken. Look at the logo."));
  if (unseen) {
    const seen = `${count(unseen, "shape")} cannot be seen in the drawing: look at the logo.`;
    notes.push(note("ask", `${called}: ${seen}`, once));
  }
  if (looked < shapes) notes.push(say(`has ${count(shapes, "shape")}; whether each can be seen was looked at for ${looked} of them.`));
  if (went.size) notes.push(note("out", `a picture inside ${called} held ${list([...went].map((kind) => WENT[kind] || kind))}; that went`));
  return notes;
}

// The large PNG of a drawing, 2,400 points on its longer side.
async function pngOf(desk, bytes, { w, h }) {
  const share = PNG_SIDE / Math.max(w, h);
  const [wide, high] = [w, h].map((side) => Math.max(1, Math.round(side * share)));
  await desk.give({ drawing: { bytes, mime: "image/svg+xml" } });
  const got = await desk.within(STEP_MS, () => desk.run("drawn", "drawing", [{ w: wide, h: high, type: "image/png" }]));
  if (got.late) return null;
  const png = await wholeParts(await desk.take(got[0]));
  const fault = await fileFault(png);
  if (fault) throw new Error(`the PNG of a logo holds ${fault}`);
  return { bytes: png, w: wide, h: high };
}

async function cleanVector(desk, one, refuse) {
  const text = bytesOf(one, DRAWING_MOST).toString("utf8").replace(/^\ufeff/, "");
  const went = new Set();
  const points = { all: 0 };
  const got = await cleanDrawing(desk, text, { picture: (bytes) => pictureInside(desk, bytes, went, points), font: fontInside });
  if (got.why) throw refuse(got.why);
  const bytes = Buffer.from(got.text);
  const png = await pngOf(desk, bytes, got);
  if (!png) throw refuse(SLOW);
  const { hidden, unseen, w, h } = got;
  const file = { kind: "svg", ext: "svg", label: "SVG", bytes, w, h, png, how: "parts", held: [], hidden, unseen };
  return { file, notes: notesOf(got, went, one.called) };
}

async function cleanPixels(desk, one, refuse) {
  const got = await cleanFile(desk, bytesOf(one));
  if (got.fault) throw refuse(got.fault);
  const { kind, bytes, w, h, how, why, held } = got;
  const file = { kind, ext: ENDING[kind], label: LABEL[kind], bytes, w, h, png: null, how, held, hidden: 0, unseen: 0 };
  const notes = why ? [note("out", `${one.called} ${why} and was drawn anew; it looks the same and is another file.`)] : [];
  return { file, notes };
}

// How it stands on a page: a logo with a ground of its own is for that ground.
async function lookOf(desk, { bytes, png, kind }) {
  await desk.give({ logo: { bytes: png ? png.bytes : bytes, mime: `image/${png ? "png" : kind}` } });
  const { ink, light, ground, squares, left, right, lostOnWhite, lostOnBlack } = await desk.run("logoSeen", "logo");
  await desk.give({});
  // Yellow with black lines is for a light ground: more of it is lost on a dark one. The
  // other way round nothing follows, as white letters on a blue badge are seen on both.
  const isLight = light !== null && light > LIGHT_INK && lostOnBlack <= lostOnWhite + 0.05;
  const dark = ground ? luminance(ground) < 0.18 : isLight;
  return { on: dark ? "dark" : "light", ink, ground, left, right, squares };
}

// `theme` is the look of the kit, whose page ground a logo's own is held against.
async function cleanLogo(desk, one, { theme = null } = {}) {
  const refuse = (words) => refusal(`${one.called} ${words}`, { file: one.file, line: one.at });
  const { file, notes } = await (one.kind === "svg" ? cleanVector : cleanPixels)(desk, one, refuse);
  const { squares, ...look } = await lookOf(desk, file);
  if (look.ink === null && !look.ground) throw refuse("shows nothing; look at the file");
  const say = (words) => notes.push(note("ask", `${one.called} ${words}`, { once: true }));
  if (squares) say("has the grey and white squares painted in that a program shows for clear; ask for the file with a clear ground.");
  else if (look.ground && look.ground !== (theme && theme.ground))
    say(`has a ground of its own, ${look.ground}; one with a clear ground stands on any page.`);
  return { ...file, ...look, notes };
}

module.exports = { cleanLogo };
