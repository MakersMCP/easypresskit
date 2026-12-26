"use strict";

// The answer of a run and PRESSKIT.md, out of one list of parts (design 12). What stands first
// is what a person has to act on: how press.md was read, then under one heading whatever can
// keep the kit from going online and the facts that speak against the site or the release, then
// what writers will miss. Both texts have the same parts, and the report has
// more in them, so that the answer never says what the report does not.
//
// A part is { title, lines }, a line a text or { line, under: [texts] }.

const { arrange } = require("./arrange");
const { momentWords, utcWords, clockWords } = require("./embargo");
const { programOf, paramsJson } = require("./suggest");
const { count, list, quoted, short, size: sizeOf, wordCount } = require("./text");

// The most bytes a ZIP has that some mail servers still take.
const LARGE_MOST = 14.6e6;

const says = (text, most = 80) => `"${short(text, most)}"`;
const size = (bytes) => sizeOf(bytes).replace("\u00a0", " ");
// Not in the name of a file or a folder, "photos/lamp.jpg".
const upper = (text) => text.replace(/^\p{Ll}(?!\S*[/.]\S)/u, (letter) => letter.toUpperCase());

// ─── the first lines ──────────────────────────────────────────────────────

function head({ press, running, call, now, look, zipSize }, place) {
  const [send, by] = zipSize <= LARGE_MOST ? ["Send", " by mail"] : ["Give", ""];
  if (running) return [
    `Made the press kit for ${press.name}, under embargo until ${dayOfWeek(running)}${momentWords(running)}` +
      `${utcWords(running)}. The clock here says ${clockWords(now)}.`,
    `${send} embargoed/${look.files.zip}${by} to people who agreed to wait; put nothing of this folder online. ` +
      'After the hour the same call makes press/. Until then give "embargo" in every call.',
  ];
  const what = call.pageZip
    ? "press-page.zip holds the folder press/: unpack it on your server as it is." : "Upload the folder press/ as a whole.";
  return [`Made the press kit for ${press.name} in ${place}. ${what}`];
}
const dayOfWeek = ({ date }) =>
  `${new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`))}, `;

const languageName = (tag) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(tag);
  } catch {
    return tag;
  }
};

// How press.md was read, in one line: a wrong reading is seen nowhere else.
function readAs(job) {
  const { press, release, language, found, logos, film } = job;
  const contacts = press.contacts.map(({ name, role, mail, phone, when }) => [name, role, mail, phone, when].filter(Boolean).join(", "));
  const portraits = found.pictures.filter(({ person }) => person !== null).length;
  const pictures = found.pictures.length - portraits;
  const counts = [
    count(press.facts.length, "fact"), count(pictures, "picture"), portraits && count(portraits, "portrait"),
    `${count(logos.length, "logo")}${logos.some(({ fromBrand }) => fromBrand) ? " from the brand's folder" : ""}`,
    film && (film.link ? "a link to a film" : "1 film"),
    press.coverage.length && count(press.coverage.length, "article"),
  ];
  const texts = press.texts.map(({ title }) => (title ? says(title) : "one without a title"));
  const speakers = [...new Set(press.quotes.map(({ by }) => by || "nobody named"))];
  const parts = [
    `${languageName(language.tag)}, ${language.by === "lang" ? 'as "lang" says' : `told from ${language.by}`}`,
    contacts.length ? `${contacts.length > 1 ? "contacts" : "contact"} ${contacts.join(" and ")}` : "no contact",
    counts.filter(Boolean).join(", "), texts.length && `${texts.length > 1 ? "texts" : "text"} ${list(texts)}`,
    press.people.length && `people ${list(press.people.map(({ name }) => name))}`,
    speakers.length && `${press.quotes.length > 1 ? "quotes" : "quote"} by ${list(speakers)}`,
    release && `release ${says(release.head, 120)}`,
  ];
  return `Read as: ${parts.filter(Boolean).join("; ")}. Look whether that is what was meant.`;
}

// ─── the facts ────────────────────────────────────────────────────────────

const placeOf = ({ page, day }) => [page, day && `read ${day}`].filter(Boolean).join(", ");
const nearest = (one) => `nearest on the site: ${quoted(one.quote)} (${placeOf(one)})`;
const factLine = ({ label, value }, under) => ({ line: `${label}: ${short(value, 200)}`, under });

// The facts nothing was found for on the site, with what to do: whoever reads that facts were held
// against it takes all of them for held. A brand kit saves few pages, and often not the product's.
function unheldLine(labels, { of, pages }) {
  const them = labels.length > 1 ? "them" : "it";
  return `Held against nothing, ${labels.length} of ${count(of, "fact")}: ${list(labels)}. Nothing near ${them} stands on the ` +
    `${pages === 1 ? "one page" : count(pages, "page")} of the site read, so hold ${them} yourself against its other pages, ` +
    "above all the product's own.";
}

// { first, parts }: the lines to read before all others, and the parts behind them.
function factParts({ held }, isReport) {
  const { site, release, pages } = held;
  const near = (first) => (site || []).filter((one) => one.is === "nearest" && one.first === first);
  const differ = release ? release.differ : [];
  const names = [...new Set([...near(true), ...differ].map(({ label }) => label))];
  const first = names.map((label) => {
    const [here, there] = [near(true).find((one) => one.label === label), differ.find((one) => one.label === label)];
    return factLine(here || there, [here && nearest(here), there && `in the release: ${quoted(there.quote)}`].filter(Boolean));
  });
  first.push(...amountLines(release));
  if (first.length) first.push("Where they speak of the same thing, ask which value is right. Nothing was changed.");
  const others = near(false);
  const on = (site || []).filter(({ is }) => is === "on");
  const nothing = (site || []).filter(({ is }) => is === "nothing").map(({ label }) => label);
  if (nothing.length) first.push(unheldLine(nothing, { of: site.length, pages }));
  const lines = [
    on.length && !isReport && `On the site with the same value: ${list(on.map(({ label }) => label))}`,
    release && releaseLine(release),
  ].filter(Boolean);
  const withQuote = (one) => factLine(one, [`${quoted(one.quote)} (${placeOf(one)})`]);
  const title = `Nearest on the site, for ${count(others.length, names.length ? "more fact" : "fact")}`;
  const parts = [
    { title, lines: others.map((one) => factLine(one, [nearest(one)])) },
    ...(isReport ? [{ title: "On the site with the same value", lines: on.map(withQuote) }] : []), { title: "", lines },
  ];
  return { first, parts };
}
// The amounts of money of the release that no fact has, a line for each sentence.
const MOST_AMOUNTS = 5;
function amountLines(release) {
  const all = release ? release.amounts : [];
  const lines = all.slice(0, MOST_AMOUNTS).map(({ said, quote }) => factLine({ label: "In the release, and in no fact",
    value: list(said) }, [quoted(quote)]));
  return all.length > MOST_AMOUNTS ? [...lines,
    `And ${count(all.length - MOST_AMOUNTS, "more sentence")} of it with such an amount.`] : lines;
}
function releaseLine({ of, same, untold }) {
  const told = `In the release: ${same.length} of ${count(of, "fact")} with the same value`;
  return untold.length ? `${told}; not told there, or in other words: ${list(untold)}` : told;
}

// ─── the files ────────────────────────────────────────────────────────────

const MAIL_MOST = 7.3e6;
// Under an embargo the page has no address yet.
function mailWords(bytes, running) {
  if (bytes <= MAIL_MOST) return "passes as a mail";
  if (bytes <= LARGE_MOST) return "is too large for some mail servers";
  return `is too large for a mail${running ? "" : "; send the page's address"}`;
}
const pagesWords = ({ pages, pt }) => `${count(pages, "page")} at ${pt} pt`;

function fileLines({ look, web, sheet, letter, release, zipSize, call, film, fonts, run, inPage, running }) {
  const { files } = look;
  const at = (name) => (inPage ? name : `${web}/${name}`);
  const filmPlace = film && `${inPage ? "press-page.zip > press" : web}/film/${film.file}`;
  const pageZip = call.pageZip && run.files().find(({ file }) => file === "press-page.zip");
  return [
    pageZip && `press-page.zip: ${size(pageZip.bytes)}, the whole page to unpack on a server`,
    `${at(files.zip)}: ${size(zipSize)}, ${mailWords(zipSize, running)}`, sheet && `${at(files.sheet)}: ${pagesWords(sheet)}`,
    letter && `${at(files.releasePdf)}: ${count(wordCount(release.text), "word")}, ${pagesWords(letter)}`,
    film && film.file && `${filmPlace}: ${size(film.size)}, not in the ZIP`,
    fonts.licenses.length && fonts.licenses.map(({ say }) => say).join(" "),
  ].filter(Boolean);
}

// ─── the next call ────────────────────────────────────────────────────────

const TEXT = "<the whole text, changed>";
const hourOf = ({ isLifted, day, time, zone }) => (isLifted ? "lifted" : `${day} ${time} ${zone}`);
// The parameters that make this kit again out of a changed press.md, held against this one.
function nextCall({ call, run }) {
  const { press, release, embargo, brand, fonts, files, page, lang, labels, paper, asOf, pageZip } = call;
  const told = (given) => given && (given.file === undefined ? TEXT : given.file);
  const own = Object.entries(labels).map(([key, words]) => `${key}: ${words}`);
  const all = {
    press: told(press), release: told(release), embargo: embargo && hourOf(embargo), brand, fonts, files,
    page, lang, labels: own.length ? own : null, paper: paper === "a4" ? null : paper, "as-of": asOf, "page-zip": pageZip || null,
    before: run.given,
  };
  return Object.fromEntries(Object.entries(all).filter(([, value]) => value));
}

// ─── the answer ───────────────────────────────────────────────────────────

const TITLES = {
  gap: "Not given, and writers look for it", ask: "Ask or look", days: "Days still to come", out: "Taken out", files: "Files",
};

// What an earlier kit asked in the same words is not asked again, and the gaps it told stand in one
// line. A list of places is whole in the report alone.
function partsOf(job, notes, isReport) {
  const about = (name) => {
    const all = notes.filter((one) => one.about === name && !one.known);
    const still = all.filter((one) => one.still).map((one) => one.still);
    const lines = all.filter((one) => !one.still).map((one) => (isReport && one.full) || one.words);
    return still.length ? [...lines, `Still not given: ${still.join(", ")}`] : lines;
  };
  const facts = factParts(job, isReport);
  // The weightiest first: what can keep the kit from going online, values that differ, the rest.
  const first = [...about("hold").map(upper), ...facts.first, ...about("first").map(upper)];
  return [
    { title: "Read these first", lines: first }, { title: "What is new", lines: about("new") }, ...facts.parts,
    ...["gap", "ask", "days", "out"].map((name) => ({ title: TITLES[name], lines: about(name) })),
    { title: TITLES.files, lines: [...fileLines(job), ...about("files").map(upper)] },
  ].filter(({ lines }) => lines.length);
}
const firstLines = (job, notes, place) => {
  const about = (name) => notes.filter((one) => one.about === name && !one.known).map(({ words }) => upper(words));
  return [...about("lifted"), ...head(job, place), readAs(job), ...about("read")];
};
// What to look at, and how far page.jpg goes. Its column of a phone goes further down a page
// than the one of a computer, so where that one ends early the rest is nowhere in it.
function lookAt({ sheet, letter, shown, web, inPage }) {
  const first = `Look at page.jpg${sheet || letter ? " and prints.jpg" : ""} before you hand the kit on.`;
  const { share } = shown.find(({ on }) => on === "on a phone");
  if (share === 100) return `${first} page.jpg has the whole page in its phone column.`;
  const page = inPage ? "press/index.html of press-page.zip" : `${web}/index.html`;
  return `${first} page.jpg has the first ${share} % of the page in its phone column: open ${page} for the rest.`;
}

// How a change is made. A call that came through stdin was made by a program with a way of its
// own to make the next one, so it is told no file and no command.
function changeWords({ piped }) {
  if (piped) return "To change something, change press.md and make this call again:";
  return `To change something, change press.md, write these parameters to a new file and run ${programOf()} --params-once <that file>:`;
}

function answerText(job, notes) {
  const part = ({ title, lines }) => {
    const [step, deeper] = title ? ["  ", "    "] : ["", "  "];
    const both = ({ line: first, under }) => [step + first, ...under.map((each) => deeper + each)].join("\n");
    const line = (one) => (typeof one === "string" ? step + one : both(one));
    return [title, ...lines.map(line)].filter(Boolean).join("\n");
  };
  return [
    ...firstLines(job, notes, job.run.given), "", partsOf(job, notes, false).map(part).join("\n\n"), "", lookAt(job),
    changeWords(job),
    paramsJson(nextCall(job)),
  ].join("\n");
}

// ─── PRESSKIT.md ──────────────────────────────────────────────────────────

const LAYOUT = {
  band: "the first picture over the whole width, the facts right below it", side: "a column with the name and the contact beside the rest",
  screens: "a wall of pictures of one shape",
};

// How the page is made, which only its report tells.
function madeLines({ pictures, look }) {
  const { layout, why } = arrange(pictures);
  return [
    `The page is laid out as ${layout}: ${LAYOUT[layout]}. ${upper(why)}.`,
    ...(look.page ? [] : ["No address of the page was given, so the PDFs and the release name none."]),
  ];
}

const AT_HOME = "This report and presskit.json name what was taken out: keep them, and hand neither on.";

// `place` is the kit's folder as the report calls it.
function kitMarkdown(job, notes, place) {
  const line = (one) => (typeof one === "string" ? `- ${one}` : [`- ${one.line}`, ...one.under.map((each) => `  - ${each}`)].join("\n"));
  const part = ({ title, lines }) => [title && `## ${title}\n`, lines.map(line).join("\n")].filter(Boolean).join("\n");
  const parts = [...partsOf(job, notes, true), { title: "The page", lines: madeLines(job) }];
  const all = [`# The press kit of ${job.press.name}`, AT_HOME, ...firstLines(job, notes, place), ...parts.map(part), lookAt(job)];
  return `${all.join("\n\n")}\n`;
}

module.exports = { answerText, kitMarkdown, nextCall, readAs, lookAt };
