"use strict";

// What writers look for and the kit does not say (design 9), and what only a person can
// answer about it. Nothing here is a fault: a kit without a price is made, and the
// answer gives the line that would tell it. Terms are named as missing and never
// proposed, and no law is named.

const { note } = require("./faults");
const { plain } = require("./inline");
const { numbersIn } = require("./quantity");
const { count, list, shown } = require("./text");
const { fold, GAP_LINES, GAPS, partWord, tableLanguage } = require("./words");

// The width of an A4 page across at 300 dots an inch, and half a column for a face.
const PRINT_LONG = 2_480;
const FACE_LONG = 1_200;
const MOST_NAMES = 6;

const SAID = { price: "the price", sale: "the day of sale", founded: "the founding year", seat: "the seat" };

// Whether a fact fills a gap that its label and words do not name: money is a price,
// a day or a month of a year is one of sale, and "Maker: Nordlast, Flensburg" has a seat.
const MAKER = new RegExp(
  "\\b(?:maker|made by|manufacturer|company|publisher|developer|studio|hersteller|firma|unternehmen|verlag|entwickler|uretici|sirket|" +
    "yayinci|gelistirici|fabricant|entreprise|editeur|fabricante|empresa|editora|produttore|azienda|editore|fabrikant|bedrijf|" +
    "uitgever)\\b|" +
    "メーカー|会社|運営|الشركة|المصنع|الناشر",
);
const IS_FILLED = {
  price: ({ numbers }) => numbers.some(({ kind }) => kind === "money"),
  sale: ({ label, numbers }) =>
    !founded(label) && numbers.some(({ kind, value }) => kind === "date" || (kind === "month" && value.length > 0)),
  founded: () => false,
  seat: ({ label, value }) => MAKER.test(label) && /[,،、]/.test(value),
};
const founded = (label) => GAPS.find(({ key }) => key === "founded").known.test(label);

// The facts nobody told, each with the line that tells it: `the day of sale: add "- On sale from: " under Facts`.
function factGaps({ facts, heads }, tag) {
  const language = tableLanguage(tag) || "en";
  const read = facts.map(({ label, value }) => {
    const words = plain(value);
    return { label: fold(plain(label)), value: fold(words), numbers: numbersIn(words, language) };
  });
  const where = heads.facts ? `under "${heads.facts}"` : `under "## ${partWord("facts", tag)}"`;
  const lines = GAP_LINES[language] || GAP_LINES.en;
  return GAPS.filter(
    ({ key, known }) => !read.some((fact) => known.test(fact.label) || known.test(fact.value) || IS_FILLED[key](fact)),
  ).map(({ key }) => `${SAID[key]}: add "- ${lines[key]} " ${where}`);
}

function peopleGaps({ contacts, people }, tag) {
  if (people.length || contacts.some(({ name }) => name)) return [];
  return [
    `a person by name: add one under "## ${partWord("contact", tag)}", or "### Name, role" under "## ${partWord("people", tag)}"`,
  ];
}

const nameOf = ({ called, file }) => shown(called || file);
const namesOf = (files) => {
  const names = files.map(nameOf);
  return names.length > MOST_NAMES
    ? `${names.slice(0, MOST_NAMES).join(", ")} and ${count(names.length - MOST_NAMES, "more", "more")}`
    : list(names);
};

// Of the pictures: that there are some, and who took each. A credit that stands in a
// file itself, `from` as whoever cleaned it read it, is one too, and of a screenshot or a
// drawing nobody is asked. Those of an earlier kit have a line of their own.
function pictureGaps(pictures, tag) {
  const line = `and a line ![what it shows](photo.jpg "Photo: name") for each`;
  if (!pictures.length) return [{ words: `pictures: add "## ${partWord("pictures", tag)}" ${line}` }];
  const bare = pictures.filter(({ credit, from, isDrawn }) => !credit && !from?.creator && !from?.credit && !isDrawn);
  return [true, false].flatMap((isNew) => {
    const some = bare.filter(({ isKnown = false }) => isKnown !== isNew);
    return some.length ? [{ words: `who took ${namesOf(some)}: add "Photo: name" behind the file's name`, isNew }] : [];
  });
}

const isDrawing = ({ kind, ext }) => kind === "svg" || ext === "svg";
// Which ground a logo is for shows once it is cleaned, as `on`.
function logoGaps(logos, tag) {
  if (!logos.length) return [`the logo: add "## ${partWord("logos", tag)}" with the original file, best as SVG`];
  const out = logos.some(isDrawing) ? [] : ["the logo as a drawing (SVG), as a picture of it gets soft on a poster"];
  if (!logos.every(({ on }) => on)) return out;
  for (const ground of ["light", "dark"]) if (!logos.some(({ on }) => on === ground)) out.push(`a logo for ${ground} grounds`);
  return out;
}

// What only a person can answer: who agreed to be shown, and whether there is a larger file.
// It is asked of a picture once, so what is asked of those an earlier kit had is `known`.
const askedOf = (pictures) => [
  ...questions(pictures.filter(({ isKnown }) => !isKnown)).map((words) => note("ask", words)),
  ...questions(pictures.filter(({ isKnown }) => isKnown)).map((words) => ({ ...note("ask", words), known: true })),
];
function questions(pictures) {
  if (!pictures.length) return [];
  const out = [`Are people to be seen in these pictures, and did they agree to be shown? ${namesOf(pictures)}`];
  const sides = ({ w, h }) => `${w} x ${h}`;
  const longest = ({ w, h }) => Math.max(w, h);
  const told = (files) =>
    files
      .slice(0, MOST_NAMES)
      .map((one) => `${nameOf(one)} (${sides(one)})`)
      .join(", ") + (files.length > MOST_NAMES ? ` and ${count(files.length - MOST_NAMES, "more", "more")}` : "");
  const isFace = ({ person }) => person !== null && person !== undefined;
  const small = pictures.filter((one) => !isFace(one) && longest(one) < PRINT_LONG);
  if (small.length)
    out.push(
      `${count(small.length, "picture has", "pictures have")} less than 2,480 pixels on the long side, ` +
        `which print wants for the width of a page: ` +
        `${told(small)}. A screenshot is right as it is; of a photo ask for the original.`,
    );
  const faces = pictures.filter((one) => isFace(one) && longest(one) < FACE_LONG);
  if (faces.length)
    out.push(`${count(faces.length, "portrait has", "portraits have")} less than 1,200 pixels: ${told(faces)}. Ask for the original.`);
  return out;
}

const NO_CONTACT = (tag) =>
  `No press contact: a writer has nobody to ask. Add "## ${partWord("contact", tag)}" with a name and a mail address.`;

// `found` holds the files of press.md, before they are cleaned or after, `isKnown` those an
// earlier kit had.
function gapsOf(press, { found, lang }) {
  const tag = lang || "en";
  const { pictures = [], logos = [] } = found || {};
  const notes = [];
  if (!press.contacts.length && !press.contactWords.length) notes.push(note("first", NO_CONTACT(tag)));
  else if (!press.contacts.some(({ mail }) => mail)) notes.push(note("gap", "a mail address of the press contact"));
  const told = (gaps) => gaps.map((words) => ({ words }));
  const gaps = [
    ...told([...factGaps(press, tag), ...peopleGaps(press, tag)]),
    ...pictureGaps(pictures, tag),
    ...told(logoGaps(logos, tag)),
  ];
  const terms = `what may be done with the pictures and texts: add "## ${partWord("terms", tag)}" with a sentence of your own`;
  if (!press.terms.length) gaps.push({ words: terms });
  notes.push(...gaps.map(({ words, isNew = false }) => ({ ...note("gap", words), ...(isNew ? { isNew } : {}) })), ...askedOf(pictures));
  return { notes };
}

module.exports = { gapsOf };
