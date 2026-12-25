"use strict";

// A font without the ready made Arabic letter forms in its table of letters (cmap).
//
// Arabic letters change by their neighbors, and a font holds each of those forms. Many name
// them by numbers of their own too, U+FB50 to U+FDFF and U+FE70 to U+FEFE, which are there for
// programs of the past. Chrome then writes these numbers into a PDF as what the letters stand
// for, piece by piece from last to first, and whoever copies a line out of it gets its words
// backwards. Without them it writes the plain letters, and the drawing is the same to the
// pixel, as a font finds its forms by its own rules and not by these numbers.
//
// The table is written anew at the end of the file, and the row that names it changed, so no
// other table moves.

const refuse = (words) => {
  throw new Error(`The font ${words}`);
};

// The two runs of such forms. U+FEFF behind the second is the byte order mark.
const FORMS = [
  [0xfb50, 0xfdff],
  [0xfe70, 0xfefe],
];
// More runs of letters than any font has: the largest for Chinese has some 20,000.
const RUNS_MOST = 100_000;
const LAST = 0x10ffff;

// ─── reading the letters ──────────────────────────────────────────────────

// The place of the subtable that holds the most letters: the one for all of Unicode where
// there is one, else that for its first 65,536. A font of signs alone has neither: { at, format }
// or null.
function bestIn(table) {
  const count = table.readUInt16BE(2);
  if (4 + 8 * count > table.length) refuse("has a table of letters that runs out");
  let best = null;
  for (let n = 0; n < count; n++) {
    const [platform, coding] = [table.readUInt16BE(4 + 8 * n), table.readUInt16BE(6 + 8 * n)];
    const at = table.readUInt32BE(8 + 8 * n);
    if (at + 16 > table.length) continue;
    const format = table.readUInt16BE(at);
    const whole = format === 12 && ((platform === 3 && coding === 10) || (platform === 0 && coding >= 4));
    const first = format === 4 && ((platform === 3 && coding === 1) || (platform === 0 && coding <= 3));
    if (whole) return { at, format };
    if (first && !best) best = { at, format };
  }
  return best;
}

// The letters as runs [first, last, glyph of the first], of the one kind of subtable.
function wholeRuns(table, at) {
  const count = table.readUInt32BE(at + 12);
  if (count > RUNS_MOST || at + 16 + 12 * count > table.length) refuse("has a table of letters that runs out");
  return Array.from({ length: count }, (_, n) => [0, 4, 8].map((more) => table.readUInt32BE(at + 16 + 12 * n + more)));
}

// And of the other: segments whose letters count on from a number, or are looked up one by
// one in a list behind them.
function segmentRuns(table, at) {
  const twice = table.readUInt16BE(at + 6) & ~1;
  const [lasts, firsts, deltas, places] = [14, 16 + twice, 16 + 2 * twice, 16 + 3 * twice].map((more) => at + more);
  if (places + twice > table.length) refuse("has a table of letters that runs out");
  const runs = [];
  let letters = 0;
  for (let n = 0; n < twice; n += 2) {
    const [first, last] = [table.readUInt16BE(firsts + n), Math.min(table.readUInt16BE(lasts + n), 0xfffe)];
    const [delta, place] = [table.readUInt16BE(deltas + n), table.readUInt16BE(places + n)];
    // Each letter stands in one segment, so all of them together are no more than there are.
    letters += Math.max(0, last - first + 1);
    if (letters > 0x10000) refuse("has a broken table of letters");
    for (let letter = first; letter <= last; letter++) {
      const listed = places + n + place + 2 * (letter - first);
      const held = place === 0 ? letter : listed + 2 <= table.length ? table.readUInt16BE(listed) : 0;
      const glyph = place === 0 || held ? (held + delta) & 0xffff : 0;
      if (glyph) joinRun(runs, letter, letter, glyph);
    }
  }
  return runs;
}

// Puts a run behind the others, or makes the last one longer where it goes on.
function joinRun(runs, first, last, glyph) {
  const before = runs.at(-1);
  if (before && first === before[1] + 1 && glyph === before[2] + (first - before[0])) before[1] = last;
  else runs.push([first, last, glyph]);
}

// The runs of a table of letters in their order, or null for one that has none of Unicode.
function runsIn(table) {
  if (table.length < 4) refuse("has a table of letters that runs out");
  const best = bestIn(table);
  if (!best) return null;
  const runs = best.format === 12 ? wholeRuns(table, best.at) : segmentRuns(table, best.at);
  if (runs.some(([first, last]) => first > last || last > LAST)) refuse("has a broken table of letters");
  return runs.sort((a, b) => a[0] - b[0]);
}

// ─── the table without the forms ──────────────────────────────────────────

// What is left of a run once the letters from `from` to `to` are out of it.
function without([first, last, glyph], [from, to]) {
  if (last < from || first > to) return [[first, last, glyph]];
  const left = [];
  if (first < from) left.push([first, from - 1, glyph]);
  if (last > to) left.push([to + 1, last, glyph + (to + 1 - first)]);
  return left;
}

// A table of letters with one subtable, for all of Unicode, of these runs.
function tableOf(runs) {
  const table = Buffer.alloc(28 + 12 * runs.length);
  table.writeUInt16BE(1, 2);
  table.writeUInt16BE(3, 4);
  table.writeUInt16BE(10, 6);
  table.writeUInt32BE(12, 8);
  table.writeUInt16BE(12, 12);
  table.writeUInt32BE(16 + 12 * runs.length, 16);
  table.writeUInt32BE(runs.length, 24);
  runs.forEach((run, n) => run.forEach((value, k) => table.writeUInt32BE(value, 28 + 12 * n + 4 * k)));
  return table;
}

// The table of letters without the forms, or null where it has none of them.
function tableWithoutForms(table) {
  const runs = runsIn(table);
  if (!runs || !runs.some(([first, last]) => FORMS.some(([from, to]) => first <= to && last >= from))) return null;
  const left = [];
  for (const run of FORMS.reduce((all, form) => all.flatMap((one) => without(one, form)), runs)) joinRun(left, ...run);
  return tableOf(left);
}

// ─── a TTF or OTF ─────────────────────────────────────────────────────────

const sumOf = (table) => {
  let sum = 0;
  for (let at = 0; at < table.length; at += 4) sum = (sum + table.readUInt32BE(at)) >>> 0;
  return sum;
};

// The font without the forms, or the very font it was given where it has none.
function withoutForms(font) {
  const count = font.readUInt16BE(4);
  if (12 + 16 * count > font.length) refuse("is cut short");
  const row = Array.from({ length: count }, (_, n) => 12 + 16 * n).find((at) => font.toString("latin1", at, at + 4) === "cmap");
  if (row === undefined) return font;
  const [from, long] = [font.readUInt32BE(row + 8), font.readUInt32BE(row + 12)];
  if (from + long > font.length) refuse("is cut short");
  const table = tableWithoutForms(font.subarray(from, from + long));
  if (!table) return font;
  const fill = -font.length & 3;
  const out = Buffer.concat([font, Buffer.alloc(fill), table]);
  [sumOf(table), font.length + fill, table.length].forEach((value, n) => out.writeUInt32BE(value, row + 4 + 4 * n));
  return out;
}

module.exports = { FORMS, runsIn, tableWithoutForms, withoutForms };
