"use strict";

// Every picture, logo and film of a kit made clean and written into its web folder under the
// name it has from then on (design 4 and 5), one after the other, so that no more than one is
// held at a time. What each cleaner says of its file is gathered for the answer.

const { note, refusal, gather, stopAt } = require("./faults");
const { openPictures, TOGETHER } = require("./page-pictures");
const { cleanPicture, isDrawn } = require("./pictures");
const { cleanLogo } = require("./logos");
const { cleanFilm, readClean, filmFault } = require("./film");
const { embargoesIn, daysIn } = require("./embargo");
const { keepsName, productOf } = require("./compare");
const { freeName } = require("./paths");
const { wordsOf } = require("./pressmd");
const { slug, quoted, list, count } = require("./text");
const { plain } = require("./inline");

const PIECE = 16 * 1024 * 1024;
// A picture whose sharpest places are less sharp than this looks soft (page-pictures.js).
const SOFT = 12;

// ─── names ────────────────────────────────────────────────────────────────

const stemOf = (name) => name.replace(/\.[^.]*$/, "");
const DAY = /^embargoed-until-\d{4}-\d{2}-\d{2}-/;

// The names files of this kit may not take, in small letters and without their endings: those
// of the earlier kit, so that an old link never shows something else.
function namesTaken({ before }) {
  const files = before && Array.isArray(before.record.files) ? before.record.files : [];
  const names = files.map((one) => (one && typeof one.name === "string" ? one.name.split("/").pop().replace(DAY, "") : ""));
  return new Set(names.filter(Boolean).map((name) => stemOf(name).toLowerCase()));
}

// The first words of a caption as they stand in a file's name. The name of the kit stands
// there already.
function captionStem(job, caption, instead) {
  const { press, root, language } = job;
  const isDouble = caption.toLowerCase().startsWith(press.name.toLowerCase());
  const rest = isDouble ? caption.slice(press.name.length) : caption;
  return `${root}-${slug(rest, { most: 44, words: 6, german: language.tag.startsWith("de") }) || instead}`;
}

// A name as this kit gives them. An earlier presskit.json can be anybody's, and a name out of
// it goes into the pages.
const OURS = /^(?:embargoed-until-\d{4}-\d{2}-\d{2}-)?([a-z0-9][a-z0-9-]{0,120})\.[a-z0-9]{2,5}$/;

// The name of a file without its ending: the one it had in the earlier kit, or a new one.
// `wordsNow` is all this kit says, by which a name with somebody's in it that was taken out
// is given up.
function nameOf(job, one, stem) {
  const { usedNames, prefix, wordsNow } = job;
  const [, known] = OURS.exec(one.name) || [];
  if (known && keepsName(one.name, one.was, wordsNow)) return `${prefix}${known}`;
  return freeName(stem, "", usedNames, { prefix });
}

// Writes a file of the web folder and keeps what presskit.json says of it.
function put(job, name, bytes, about = {}) {
  const written = job.run.write(`${job.web}/${name}`, bytes);
  job.about.set(written.file, about);
  return written;
}

// ─── pictures ─────────────────────────────────────────────────────────────

const captionOf = (job, one) => one.caption || (one.person === null ? "" : job.press.people[one.person].name);

async function takePicture(job, desk, one) {
  const { press, theme, call } = job;
  const caption = captionOf(job, one);
  const terms = press.terms.flatMap(({ text, items }) => items || [text]).map(plain).join(" ");
  const about = { caption, credit: one.credit, terms, page: call.page || "", grounds: [theme.ground, "#ffffff"] };
  const clean = await cleanPicture(desk, one, about);
  if (clean.why) job.notes.push(note("out", `${one.called} ${clean.why} and was drawn anew; it looks the same and is another file.`));
  toldInside(job, one, clean.from);
  if (clean.sharp < SOFT && one.person === null)
    job.notes.push(note("ask", `${one.called} looks soft: look whether the original is sharper.`, { once: true }));
  job.went.push(clean.held);
  return written(job, { ...one, caption }, clean);
}

// The files of one picture: in full size, small for the page, and for the ZIP.
function written(job, one, clean) {
  const { from, w, h, ext, label, print, clear, sharp, lost } = clean;
  const stem = nameOf(job, one, captionStem(job, one.caption, "picture"));
  const file = `${stem}.${ext}`;
  const credit = one.credit || from.credit || from.creator;
  const said = { source: one.source, width: w, height: h, alt: one.caption, credit };
  const full = put(job, `pictures/${file}`, clean.bytes, said);
  const { sha256, bytes: size } = full;
  // A portrait stands small on the page, so one copy does.
  const web = (one.person === null ? clean.web : clean.web.slice(0, 1)).map((copy) => {
    const small = `${stem}-${copy.w}.webp`;
    put(job, `pictures/web/${small}`, copy.bytes, { of: `${job.web}/pictures/${file}`, width: copy.w, height: copy.h });
    return { file: small, w: copy.w };
  });
  // The ZIP holds none of more than 3,000 px; its smaller copy waits beside the kit.
  const zipName = clean.zip ? `${stem}.${clean.zip.ext}` : file;
  const zipFrom = clean.zip ? job.run.write(`aside/${zipName}`, clean.zip.bytes) : full;
  return {
    file, w, h, label, size, caption: one.caption, credit, fromFile: one.credit ? "" : credit, source: one.source, sha256, web, print,
    zipName, zipFrom, clear, sharp, lost: lost[0], lostPaper: lost[1], at: one.at, person: one.person, called: one.called, from,
    isDrawn: isDrawn(one, clean.held), isKnown: one.name !== "",
  };
}

// What a photo says of itself goes out with it, so it is shown, and looked through for days
// and an embargo as the words of press.md are.
function toldInside(job, one, from) {
  const said = [["rights", from.rights], ["creator", from.creator], ["credit", from.credit]]
    .filter(([, words], at, all) => words && all.findIndex(([, other]) => other === words) === at);
  if (!said.length) return;
  const place = { file: one.file, line: one.at };
  const words = list(said.map(([what, text]) => `${what} ${quoted(text)}`));
  job.notes.push(note("ask", `${one.called} says of itself: ${words}, and keeps that. Is it right?`, { ...place, once: true }));
  const lines = said.map(([what, text]) => ({ what: `what ${one.called} says of its ${what}`, file: one.file, at: one.at, text }));
  job.notes.push(...embargoesIn(lines, job), ...daysIn(lines, job));
}

async function takePictures(job, desk) {
  const { pictures } = job.found;
  const taken = [];
  for (const [at, one] of pictures.entries()) {
    job.log(`Cleaning picture ${at + 1} of ${pictures.length}`);
    job.isAt = `picture ${at + 1} of ${pictures.length}, ${one.called}`;
    taken.push(await gather(job, () => takePicture(job, desk, one)));
  }
  const all = taken.filter(Boolean);
  job.pictures = all.filter(({ person }) => person === null);
  job.portraits = all.filter(({ person }) => person !== null);
}

// ─── logos ────────────────────────────────────────────────────────────────

// The words that stand under a logo: none where they say no more than that it is one. What was
// written stays beside them (`said`), as it tells whether the logo has the name in it.
function toldOf(caption, name) {
  const bare = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  return ["", "logo", bare(name), bare(`${name} logo`), bare(`logo ${name}`)].includes(bare(caption)) ? "" : caption;
}

async function takeLogo(job, desk, one) {
  const clean = await cleanLogo(desk, one, job);
  job.notes.push(...clean.notes);
  job.went.push(clean.held);
  const stem = nameOf(job, one, `${job.root}-logo-on-${clean.on}`);
  const file = `${stem}.${clean.ext}`;
  const { w, h, png, bytes } = clean;
  put(job, `logos/${file}`, bytes, { source: one.source, width: Math.round(w), height: Math.round(h), alt: one.caption });
  const large = png && { file: `${stem}.png`, w: png.w, h: png.h };
  if (large) put(job, `logos/${large.file}`, png.bytes, { of: `${job.web}/logos/${file}`, width: png.w, height: png.h });
  const { on, ground, label, ext, ink, left, right, drawn = null } = clean;
  const caption = toldOf(one.caption, job.press.name);
  const words = { caption, said: one.caption, fromBrand: one.fromBrand, source: one.source, kind: clean.kind, called: one.called };
  return { file, w, h, on, ground, label, ext, ink, left, right, bytes, drawn, png: large, ...words };
}

// A logo of the brand's folder that cannot be taken is left out, as nobody named it. One that
// was too slow is the last that is looked at: the run ends with it, or with the brand's is left
// with those before it, and `behind` it are those that nobody looks at then.
async function leaveOut(job, one, behind, step) {
  try {
    return await step();
  } catch (err) {
    if (!err.faults) throw err;
    job.isSlow = Boolean(err.slow);
    if (!one.fromBrand) {
      job.faults.push(...err.faults);
      if (err.slow) stopAt(job.faults);
      return null;
    }
    const words = err.faults.map((each) => each.words.replace(one.called, `${one.called} of the brand's folder`)).join("; ");
    const [were, them] = behind.length > 1 ? ["were", "them"] : ["was", "it"];
    const rest = err.slow && behind.length
      ? `, and ${list(behind.map(({ called }) => called))} behind it ${were} not looked at; name ${them} under "## Logos" to have ${them}`
      : "";
    job.notes.push(note("ask", `${words}. It was left out${rest}.`, { once: true }));
    return null;
  }
}

// The drawings of a call have DRAWINGS ms together, as one of them can take several steps of
// STEP_MS and none is worth more: a plain logo takes under a second.
const DRAWINGS = 120_000;
async function takeLogos(job, whole, { time = DRAWINGS } = {}) {
  const ends = performance.now() + time;
  const desk = { ...whole, within: (ms, work) => whole.within(Math.max(1, Math.min(ms, ends - performance.now())), work) };
  // One that began late is not the slow one, so that is said another way.
  const tooLongTogether = ({ called }) => (err) => {
    if (!err.slow || !job.logos.length || performance.now() < ends) throw err;
    const words = `the drawings took more than ${time / 1000} seconds together, and the run was at ${called}; save them simpler, or give them as PNGs`;
    throw Object.assign(refusal(words), { slow: true });
  };
  job.logos = [];
  for (const [at, one] of job.found.logos.entries()) {
    if (job.isSlow) break;
    job.log(`Cleaning ${one.called}`);
    job.isAt = `the logo ${one.called}`;
    const logo = await leaveOut(job, one, job.found.logos.slice(at + 1), () => takeLogo(job, desk, one).catch(tooLongTogether(one)));
    if (logo) job.logos.push(logo);
  }
}

// ─── the film ─────────────────────────────────────────────────────────────

async function takeFilm(job, desk) {
  const { film: said } = job.press;
  job.film = said && said.link ? { link: said.ref, caption: said.caption, credit: said.credit } : null;
  const one = job.found.film;
  if (!one) return;
  job.log(`Cleaning ${one.called}`);
  job.isAt = `the film ${one.called}`;
  const clean = await gather(job, () => cleanFilm(desk, one));
  if (!clean) return;
  job.notes.push(...clean.notes);
  job.went.push(clean.held);
  const stem = nameOf(job, one, captionStem(job, one.caption, "film"));
  const [file, poster] = [`${stem}.${clean.ext}`, `${stem}-still.jpg`];
  const { w, h, size, seconds, label, mime } = clean;
  const { sha256 } = await writeFilm(job, `${job.web}/film/${file}`, clean);
  job.about.set(`${job.web}/film/${file}`, { source: one.source, width: w, height: h, alt: one.caption, credit: one.credit });
  put(job, `film/${poster}`, clean.still, { of: `${job.web}/film/${file}`, width: w, height: h });
  const of = { caption: one.caption || job.press.name, credit: one.credit, source: one.source, sha256, called: one.called };
  job.film = { file, poster, w, h, mime, label, size, seconds, ...of };
}

async function writeFilm(job, name, clean) {
  const out = job.run.open(name);
  for (let from = 0; from < clean.size; from += PIECE) out.write(readClean(clean, from, Math.min(clean.size, from + PIECE)));
  const written = out.end();
  const wrong = await filmFault(job.run.placeOf(name));
  if (wrong) throw new Error(`the film of the kit holds ${wrong}`);
  return written;
}

// ─── all of them ──────────────────────────────────────────────────────────

const tookTooLong = ({ isAt }, time) =>
  `the pictures, logos and the film took more than ${count(Math.round(time / 60_000), "minute")} together, and the run was at ${isAt}. ` +
  "Give fewer or smaller ones, or run again once the computer is less busy";

// Fills job.pictures, job.portraits, job.logos and job.film, job.went with the kinds of what
// each file held, and job.about with what presskit.json says of each. All of them get `time` ms
// together, and then the run ends with what it was at.
async function takeFiles(job, { time = TOGETHER } = {}) {
  const said = wordsOf(job.press, job.release, job.names).map(({ text }) => text);
  // The old name of the product is nobody who wanted to be out of the kit.
  const wordsNow = [...said, productOf(job.before)].join("\n");
  Object.assign(job, { about: new Map(), went: [], usedNames: namesTaken(job), wordsNow });
  const desk = await openPictures(job.studio, { time });
  try {
    await takePictures(job, desk);
    await takeLogos(job, desk);
    await takeFilm(job, desk);
  } catch (err) {
    if (err.outOfTime) throw new Error(tookTooLong(job, time));
    // A fault names its file, and what the system says is of none. Any other failure is named here.
    if (!err.faults && !err.code && job.isAt) err.message = `${job.isAt}: ${err.message}`;
    throw err;
  } finally {
    await desk.close();
  }
}

module.exports = { takeFiles, takeLogos, put };
