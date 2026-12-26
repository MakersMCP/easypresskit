"use strict";

// The hour before which nothing may be public (design 7), and every day in the words that
// is still to come. Four steps, as build() may open nothing:
//
//   judgeEmbargo   the form of `embargo` alone: a day, an hour and a zone by the name of a place,
//                  or "lifted" for the hour of an earlier kit that no longer counts
//   judgeHour      what build() can tell by the clock and by the words of the call: an hour that
//                  is none or long past, and a release that says it may go out at once
//   placeEmbargo   the moment it is, by the zones of this computer, and what is over
//   hoursOf        the words against it: an earlier kit under embargo that this call
//                  forgets, the release's own line, days still to come, wrong weekdays
//
// A kit made too early is the one mistake nobody can take back, so whatever stays open is
// refused with the words to write, and no hour and no place is ever guessed.

const { fault, note } = require("./faults");
const { realDay, said } = require("./call");
const { days, monthYears, dayWords, dayTold, toCome, wrongWeekdays } = require("./days");
const { wordsOf, releaseWords } = require("./pressmd");
const { folderOf } = require("./paths");
const { count, list, namesUpTo, quoted, short, shown } = require("./text");
const { DATED, PAST, OWN, heldIn, namesEmbargo, namesOtherDay, saysWhen } = require("./held");
const { MEANT_IN_NAME } = require("./heldwords");
const { atOnceIn, embargoWords, fold, opensWords, placeOf, tableLanguage } = require("./words");

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// An hour further back than this is more likely a year written wrong than an embargo that ended.
const LONG_PAST = 30;
// How many days still to come an answer names one by one.
const MOST_DAYS = 8;

// ─── the form ─────────────────────────────────────────────────────────────

const two = (number) => String(number).padStart(2, "0");
const wrong = (words) => {
  throw new Error(words);
};

// "2027-03-03 08:00 Europe/Istanbul" as { day, time, zone }, and "lifted" as { isLifted }. What it
// throws follows "embargo: ". Pure, as build() calls it: whether a clock has that hour is the next
// step's.
function judgeEmbargo(given) {
  const text = String(given).trim();
  if (/^lifted$/i.test(text)) return { isLifted: true };
  const parts = /^(\d{4}-\d{2}-\d{2})(?:T|\s{1,4})(\d{1,2})[:.](\d{2})(?::\d{2})?(?:\s{0,4}(\S.*))?$/i.exec(text);
  if (!parts) wrong(`${said(text)} is no day with an hour and a place; write it as "2027-03-03 08:00 Europe/Istanbul", or as "lifted" where an earlier one was lifted`);
  const [, day, hour, minute, place = ""] = parts;
  const time = `${two(Number(hour))}:${minute}`;
  const how = `write it as "${day} ${time} Europe/Istanbul"`;
  if (!realDay(day)) wrong(`${day} is no day of the calendar`);
  if (Number(hour) > 23 || Number(minute) > 59) wrong(`${hour}:${minute} is no hour of a clock, which goes from 00:00 to 23:59`);
  if (!place) wrong(`the zone is missing, and ${time} is another hour in every country; ${how}`);
  if (/^(?:utc|z)$/i.test(place)) return { day, time, zone: "UTC" };
  if (!/^[a-z_]+(?:\/[a-z0-9_+-]+){1,2}$/i.test(place) || /^etc\/gmt[+-]/i.test(place))
    wrong(
      `${said(place)} is no zone by the name of a place, and letters such as CET or a number of hours ` +
        `mean another hour in summer; ${how}, with the place whose clock counts`,
    );
  return { day, time, zone: place };
}

// ─── days and hours in a line ─────────────────────────────────────────────

// The days of a text, where "3 March, 08:00" and "3. März, 10 Uhr" have an hour behind
// them and not the years 2008 and 2010: such a line would look long past.
const HOUR_BEHIND = /^(?:[:.]\d{2}(?!\d)|\s?(?:uhr|h|hrs?|[ap]\.?\s?m)\b|\s?時)/i;
function daysOf(text) {
  const source = text.normalize("NFC");
  return days(source).map((day) => {
    const year = /[\p{L}.,]\s{0,3},?\s{0,3}\d{2}$/u.test(day.text) && !/\d\s?\.\s?\d{2}$/.test(day.text);
    if (!year || !HOUR_BEHIND.test(source.slice(day.at + day.text.length))) return day;
    return { ...day, iso: [], text: day.text.replace(/[\s,]{0,6}\d{2}$/, "") };
  });
}

// ─── the moment ───────────────────────────────────────────────────────────

const clocks = new Map();
function clockOf(zone) {
  if (!clocks.has(zone)) {
    const parts = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" };
    clocks.set(zone, new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", calendar: "gregory", ...parts }));
  }
  return clocks.get(zone);
}

// How far the clock of a zone is before UTC at a moment, in ms.
function ahead(ms, zone) {
  const at = Object.fromEntries(
    clockOf(zone)
      .formatToParts(ms)
      .map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(at.year, at.month - 1, at.day, at.hour, at.minute, at.second) - ms;
}

// The moments at which the clock of a zone shows a day and an hour: none where it is put
// forward over it, two where it is put back. No zone is changed twice within a day.
function momentsOf({ day, time, zone }) {
  const shown = Date.parse(`${day}T${time}:00Z`);
  const offsets = new Set([-26, 0, 26].map((hours) => ahead(shown + hours * HOUR, zone)));
  return [...offsets]
    .map((offset) => shown - offset)
    .filter((ms) => ms + ahead(ms, zone) === shown)
    .sort((a, b) => a - b);
}

// The name of a zone as the list of zones writes it, or "" for one it lacks.
function zoneNamed(given) {
  if (given === "UTC") return given;
  try {
    const known = new Intl.DateTimeFormat("en", { timeZone: given }).resolvedOptions().timeZone;
    if (known.toLowerCase() === given.toLowerCase()) return known;
    // An older name of the same zone, Asia/Kolkata for Asia/Calcutta, stays as it was given.
    return given.toLowerCase().replace(/(^|[/_-])([a-z])/g, (_, sign, letter) => sign + letter.toUpperCase());
  } catch {
    return "";
  }
}

const isoOf = (ms) => new Date(ms).toISOString();
const dateOf = (ms) => isoOf(ms).slice(0, 10);

// "3 March 2027, 08:00 in Istanbul", with the hour in UTC behind it.
const momentWords = ({ date, time, zone }) => `${dayWords(date)}, ${time} ${zone === "UTC" ? "UTC" : `in ${placeOf(zone, "en").place}`}`;
const utcWords = ({ date, zone, iso }) => {
  const day = iso.slice(0, 10) === date ? "" : `${dayWords(iso.slice(0, 10))}, `;
  return zone === "UTC" ? "" : ` (${day}${iso.slice(11, 16)} UTC)`;
};
// What this computer's clock says, "2026-12-24 12:10 UTC".
const clockWords = (now) => `${isoOf(now).slice(0, 10)} ${isoOf(now).slice(11, 16)} UTC`;

// Whether the embargo of a call still runs, for whoever has to know it before the words are
// read. One that cannot be placed is refused later, and runs till then.
function runsStill(form, now) {
  const zone = zoneNamed(form.zone);
  const moments = zone ? momentsOf({ ...form, zone }) : [];
  return !moments.length || moments.at(-1) > now;
}

// The moments of an hour and the name of its zone, or `why` it can be no embargo. `isKnown` tells
// whether an earlier kit was made under this very hour, which may be long past then.
function momentOf(form, { now, isKnown }) {
  const zone = zoneNamed(form.zone);
  if (!zone) return { why: `no zone is called ${said(form.zone)}; names are as Europe/Berlin, America/New_York or Asia/Tokyo` };
  const { day: date, time } = form;
  const moments = momentsOf({ day: date, time, zone });
  if (!moments.length) {
    const how = "the clock is put forward over it; write an hour before or after";
    return { why: `${time} does not exist on ${dayWords(date)} in ${placeOf(zone, "en").place}, as ${how}` };
  }
  const ago = Math.floor((now - moments.at(-1)) / DAY);
  if (ago > LONG_PAST && !isKnown(moments.at(-1))) {
    const words = momentWords({ date, time, zone });
    return { why: `${words} was ${count(ago, "day")} ago. Write the right year, or leave "embargo" out if there is none` };
  }
  return { why: "", zone, moments };
}

// The faults of an embargo that the words of a call tell by themselves, so that who asks build()
// hears them before anything runs; the run asks them again. `release` is the release as it was
// read, or null, and `before` whether an earlier kit is given, which can have had this hour.
function judgeHour(form, { release, before, now = Date.now() }) {
  const { why, zone, moments } = momentOf(form, { now, isKnown: () => before });
  if (why) return [fault(`embargo: ${why}`)];
  const lines = [];
  if (release) releaseWords(release, (at, text) => text && lines.push({ what: RELEASE, at, text }));
  const embargo = { date: form.day, time: form.time, zone, over: now >= moments.at(-1) };
  return atOnce({ embargo, names: { release: "release.md" } }, lines);
}

// The embargo of a call at its moment, as { embargo, faults, notes }.
function placeEmbargo(form, { now, language, words, earlier = [], zones = process.versions.tz }) {
  const isKnown = (utc) => earlier.some(({ record }) => embargoOf(record)?.utc === utc);
  const { why, zone, moments } = momentOf(form, { now, isKnown });
  if (why) return { embargo: null, faults: [fault(`embargo: ${why}`)], notes: [] };
  const { day: date, time } = form;
  const utc = moments[moments.length - 1];
  const iso = isoOf(utc);
  const { place, known } = placeOf(zone, language.tag);
  const utcHour = iso.slice(11, 16);
  // Between a day and an hour Japanese has a space alone.
  const comma = { ja: " ", ar: "\u060c " }[tableLanguage(language.tag)] || ", ";
  const utcSaid = iso.slice(0, 10) === date ? utcHour : `${dayWords(iso.slice(0, 10), language.tag)}${comma}${utcHour}`;
  const line = embargoWords(words, language.tag, { date: dayWords(date, language.tag, { weekday: true }), time, place, utc: utcSaid });
  const embargo = {
    utc,
    iso,
    date,
    time,
    zone,
    place,
    line,
    opens: opensWords(words, language.tag, { date: dayWords(date, language.tag), time, place }),
    twice: moments.length > 1,
    over: now >= utc,
    prefix: `embargoed-until-${date}-`,
  };

  const notes = [];
  if (embargo.twice)
    notes.push(
      note(
        "first",
        `${time} comes twice on ${dayWords(date)} in ${placeOf(zone, "en").place}, as the clock is put back. ` +
          `The later one counts${utcWords(embargo)}.`,
      ),
    );
  if (embargo.over) notes.push(note("hold", `The embargo of ${momentWords(embargo)} is over: the clock here says ${clockWords(now)}.`));
  else {
    const old = agedZones(zones, now);
    if (old) notes.push(note("first", `The time zones of this Node are from ${old}; compare ${utcHour} UTC with a clock you trust.`));
  }
  if (!known && zone !== "UTC")
    notes.push(
      note(
        "first",
        `${place} stands in English on the page, as easypresskit has no name for it in "${language.tag}". ` +
          `Give the line yourself in "labels", as "embargo: ...", if it is another.`,
      ),
    );
  return { embargo, faults: [], notes };
}

// The year of the time zones of this Node where they are more than a year old, or "".
// They come out several times a year and are counted as from the middle of theirs.
function agedZones(version, now) {
  const year = /^\d{4}/.exec(String(version || ""));
  return year && now - Date.UTC(Number(year[0]), 6, 1) > 365 * DAY ? year[0] : "";
}

// The embargo an earlier kit was made under, from its presskit.json, as { utc, form } or
// null. The file can have been written by anybody, so its words are read again and never quoted.
function embargoOf(record) {
  const settings = record && Object.hasOwn(record, "settings") && record.settings;
  const held = settings && typeof settings === "object" && Object.hasOwn(settings, "embargo") && settings.embargo;
  if (!held || typeof held !== "object" || typeof held.given !== "string" || held.given.length > 100) return null;
  try {
    const { day, time, zone: given } = judgeEmbargo(held.given);
    const zone = zoneNamed(given);
    const utc = zone ? momentsOf({ day, time, zone }).pop() : undefined;
    return utc === undefined ? null : { utc, iso: isoOf(utc), date: day, time, zone };
  } catch {
    return null;
  }
}
const isHeldNow = (record, now) => (embargoOf(record)?.utc ?? 0) > now;

// ─── the words against the hour ───────────────────────────────────────────

// Everything in the words that has to do with a day or an hour, in a call without an
// embargo too: { faults, notes }.
function hoursOf(job) {
  const faults = [];
  const notes = [];
  const lines = wordsOf(job.press, job.release, job.names);
  const take = (found) => {
    faults.push(...found.faults);
    notes.push(...found.notes);
  };
  const inPress = pressLines(job, lines);
  // An embargo that was refused is told already, and is no missing one.
  const isRefused = job.call.embargo && !job.embargo && !job.lifts;
  if (job.lifts) notes.push(...liftNotes(job));
  if (!isRefused) {
    take(forgotten(job));
    take(ownLines(job, lines));
    take(asideLines(job));
    take(inPress);
    faults.push(...atOnce(job, lines));
  }
  const found = daysIn(lines, job);
  const untold = lines.filter((line) => line.what !== RELEASE && !inPress.lines.has(line));
  notes.push(...embargoesIn(untold, job), ...weekdaysIn(lines), ...found);
  if (found.length || lines.some(({ text }) => hasMonthToCome(text, job.now)))
    notes.push(note("days", 'Only whole days are looked for: words like "in March" or "next week" are not found.'));
  return { faults, notes };
}

// The hours of earlier kits that are still to come, the latest first, each with the kits made
// under it: [{ hour, kits }].
function hoursAhead(earlier, now) {
  const ahead = new Map();
  for (const kit of earlier) {
    if (!isHeldNow(kit.record, now)) continue;
    const hour = embargoOf(kit.record);
    if (!ahead.has(hour.utc)) ahead.set(hour.utc, { hour, kits: [] });
    ahead.get(hour.utc).kits.push(kit);
  }
  return [...ahead.values()].sort((a, b) => b.hour.utc - a.hour.utc);
}
const KITS_NAMED = 10;
const namesOf = (kits) => namesUpTo(kits.map(({ given }) => shown(folderOf(given))), KITS_NAMED, ["more kit"]);
// What an earlier kit is of. Its record can be anybody's, so the name stands in a code span.
const nameIn = ({ record }) => quoted(record.name, 60);
const calledIn = (kit) => (typeof kit.record.name === "string" && kit.record.name.trim() ? `, of ${nameIn(kit)},` : "");
const hourWords = (hour) => `${momentWords(hour)}${utcWords(hour)}`;
const hourGiven = ({ date, time, zone }) => `"embargo": "${date} ${time} ${zone}"`;

// An earlier kit whose hour is still to come, and a call that knows nothing of it: refused, as
// what it makes is there to be uploaded. Where the call names an earlier kit with "before", its
// words can be those of that one, so of the kits that only lie beside it is told. So it is of
// those of nearly this name, which can be of another thing.
function forgotten({ call, embargo, lifts, earlier = [], beside = [], now }) {
  const nothing = { faults: [], notes: [] };
  if (lifts || (embargo && !embargo.over)) return nothing;
  const isTold = (kit) => Boolean(call.before && kit.isBeside);
  const here = embargo ? "the one in this call is over" : "this call has no embargo";
  const [held] = hoursAhead(earlier.filter((kit) => !isTold(kit)), now);
  if (held) {
    const { hour, kits } = held;
    const words = `The earlier kit in ${namesOf(kits.slice(0, 1))}${calledIn(kits[0])} is under embargo until ${hourWords(hour)}, and ${here}`;
    const ask = 'Ask whether it was lifted; if it was, give "embargo": "lifted"';
    return { ...nothing, faults: [fault(`${words}. Add ${hourGiven(hour)}. ${ask}`)] };
  }
  const notes = hoursAhead(earlier.filter(isTold), now).map(({ hour, kits }) => {
    const [kit, are] = kits.length > 1 ? ["kits", "are"] : ["kit", "is"];
    const words = `The earlier ${kit} of this name in ${namesOf(kits)} ${are} under embargo until ${hourWords(hour)}, and ${here}`;
    return note("hold", `${words}: if what is new there stands in this kit too, upload nothing and give ${hourGiven(hour)}.`);
  });
  const near = hoursAhead(beside.filter(({ isNear }) => isNear), now).map(({ hour, kits }) => {
    const [begins, are] = kits.length > 1 ? ["Kits of nearly this name,", "are"] : ["A kit of nearly this name,", "is"];
    const all = namesUpTo(kits.map((kit) => `${nameIn(kit)} in ${shown(kit.given)}`), KITS_NAMED, ["more kit"]);
    const words = `${begins} ${all}, ${are} under embargo until ${hourWords(hour)}, and ${here}`;
    return note("hold", `${words}: if one is of the same thing as this kit, upload nothing and give ${hourGiven(hour)}.`);
  });
  return { ...nothing, notes: [...notes, ...near] };
}

// What a call with "lifted" lifts: each hour of an earlier kit that is still to come. Nobody can
// take back what goes online now, so this stands before all else.
function liftNotes({ earlier = [], now }) {
  const ahead = hoursAhead(earlier, now);
  if (!ahead.length)
    return [note("first", 'Nothing was lifted by "embargo": "lifted": no earlier kit of the same thing that this run knows of has an hour still to come.')];
  return ahead.map(({ hour, kits }) =>
    note("lifted", `This call lifts the embargo until ${hourWords(hour)}, under which ${namesOf(kits)} ${kits.length > 1 ? "were" : "was"} made. ` +
      `That hour is not over: the clock here says ${clockWords(now)}.`));
}

// A line that says when the release may go out: with a word for it, or "For release on
// 3 March 2027, 08:00", which says the same.
const RELEASED_ON = /\b(?:for release|for publication|for broadcast|zur veroffentlichung|freigabe)\b/;
const isOwnLine = (text) =>
  namesEmbargo(text) || heldIn(text) !== null || (RELEASED_ON.test(fold(text)) && (daysOf(text).length > 0 || hoursIn(text).length > 0));

// The hours of a line as "08:00", once its days are out of it: "8AM", "8.00 Uhr", "8 h", "8時".
const HOURS = /(?<![\d.:])(?:(\d{1,2})[:.](\d{2})|(\d{1,2})(?=\s{0,2}(?:[ap]\.?\s?m\b|uhr|h\b|時)))(?![\d:])\s{0,2}([ap]\.?\s?m\b)?/gi;
function hoursIn(line) {
  let text = line.normalize("NFC");
  for (const day of daysOf(text).reverse()) text = `${text.slice(0, day.at)} ${text.slice(day.at + day.text.length)}`;
  const out = /\bnoon\b/i.test(text) ? ["12:00"] : [];
  for (const [, hour, minute = "00", alone, half = ""] of text.matchAll(HOURS)) {
    const number = Number(hour ?? alone);
    const on = /^p/i.test(half) && number < 12 ? 12 : /^a/i.test(half) && number === 12 ? -12 : 0;
    if (number < 25 && Number(minute) < 60) out.push(`${two((number + on) % 24)}:${minute}`);
  }
  return out;
}

// Whether a day that was found can be `iso`, in one of its readings.
const isDay = (day, iso) => (day.iso.length ? day.iso.includes(iso) : day.monthDay.includes(iso.slice(5)));

// The lines of the release that hold it back, as { text, at, begins, isOver }: above its headline
// any name of an embargo, of whatever kind it seems to be, right under it the weaker words with a
// day, and anywhere else a sentence that is meant for this text, or has a day still to come.
// `doubtful` are those that can well mean something else.
function heldLines(release, lines, now) {
  const [first] = release.blocks;
  const isTop = ({ text, at }) => release.when.some((one) => one.text === text && one.at === at);
  const isUnder = ({ text, at }) =>
    text === release.sub || (first?.k === "p" && first.at === at && text.length < 200) || (text === release.head && at === release.headAt);
  const held = [];
  const doubtful = [];
  for (const { text, at } of lines) {
    const line = { text, at, begins: true };
    if (isTop(line) && isOwnLine(text)) {
      held.push({ ...line, isOver: isPast(text, now) });
      continue;
    }
    const found = heldIn(text, { isOver: (sentence) => isPast(sentence, now) });
    if (!found) continue;
    const begins = isUnder(line);
    if (found.level >= PAST || (found.level === OWN && found.when && begins))
      held.push({ text: text.length > 200 ? found.text : text, at, begins, isOver: found.level === PAST });
    else if (isDoubtful(found, now)) doubtful.push({ text: found.text, at, name: found.name });
  }
  return { held, doubtful };
}

// Whether words that can mean something else are worth a question: "Confidential until 1990" is none.
const isDoubtful = ({ level, name, text }, now) => name || (level !== OWN && !isPast(text, now));

// Whether the days of a line are all over. A day is over once it is over everywhere on
// earth, and one without a year can be next year's. Of a line without a day its years count.
function isPast(text, now) {
  const said = daysOf(text);
  const latest = dateOf(now - 12 * HOUR);
  if (said.length)
    return (
      said.every((day) => day.iso.length > 0 && !toCome(day, latest)) &&
      !namesOtherDay(text.normalize("NFC"), said.map((day) => [day.at, day.at + day.text.length]))
    );
  const years = text.match(/(?<!\d)(?:1[89]|20)\d\d(?!\d)/g) || [];
  return years.length > 0 && !saysWhen(text) && years.every((year) => year < latest.slice(0, 4));
}

// A line that holds its text back beside the hour of the call, as one or none of { fault } and
// { question }: refused where the call's is over and the line names a later day, asked about
// where one that runs is another.
function besideCall(says, text, isOver, embargo) {
  const said = daysOf(text);
  if (!differsFrom(text, said, embargo)) return {};
  const both = `${says}, and this call says ${momentWords(embargo)}${utcWords(embargo)}`;
  if (!embargo.over) return { question: `${both}. Which is right?` };
  if (isOver || !said.length) return {};
  return { fault: `${both}, which is over. Give the hour that is right as "embargo", or take that line out` };
}
// What such a line is refused with where no hour of the call stands beside it.
const NO_EMBARGO = 'and the call has no embargo: give "embargo" with day, hour and place, or take that line out';
const LIFTED = "and this call says that the embargo was lifted: take that line out";
const withoutHour = ({ lifts }) => (lifts ? LIFTED : NO_EMBARGO);

// What the release itself says of an embargo: against the call's hour, and where there is none.
function ownLines({ embargo, lifts, release, now, names }, lines) {
  const faults = [];
  const notes = [];
  if (!release) return { faults, notes };
  const { held, doubtful } = heldLines(release, lines.filter(({ what }) => what === RELEASE), now);
  for (const { text, at, begins, isOver } of held) {
    const line = `"${short(text, 200)}"`;
    const place = { file: names.release, line: at };
    const old =
      `Your release still ${begins ? "begins" : "says"} ${line}, which now stands on a public page. ` +
      `Take that line out of ${names.release} and make the call again.`;
    if (!embargo && isOver) notes.push(note("hold", old, place));
    else if (!embargo) faults.push(fault(`The release says ${line} ${withoutHour({ lifts })}`, place));
    else {
      const beside = besideCall(`The release says ${line}`, text, isOver, embargo);
      if (beside.fault) faults.push(fault(beside.fault, place));
      else if (embargo.over) notes.push(note("hold", old, place));
      else if (beside.question) notes.push(note("hold", beside.question, place));
    }
  }
  if (!embargo)
    for (const { text, at, name } of doubtful) {
      const says = name ? "speaks of an embargo" : "says of something that it has to wait";
      const what = lifts ? "If this release is meant, take that out." : 'If this release is meant, give "embargo".';
      const words = `The release ${says}: "${short(text, 200)}". ${what}`;
      notes.push(note("hold", words, { file: names.release, line: at }));
    }
  return { faults, notes };
}

// The sentence, a heading, a text or the terms of press.md that hold themselves back: these words
// go out with the page as a release's do, so they are read against the call as a release's are.
// `lines` are the ones that are told here.
function pressLines({ embargo, lifts, now }, all) {
  const [faults, notes, lines] = [[], [], new Set()];
  for (const line of all.filter(({ holds }) => holds)) {
    const { what, file, at } = line;
    const found = heldIn(line.text, { isOver: (sentence) => isPast(sentence, now) });
    if (!found || found.level < DATED || (what === THE_NAME && !isMeantIn(line.text, found))) continue;
    const text = line.text.length > 200 ? found.text : line.text;
    const says = `${what.replace(/^the/, "The")} ${what === "the terms" ? "say" : "says"} "${short(text, 200)}"`;
    const beside = embargo ? besideCall(says, text, isPast(text, now), embargo) : { fault: `${says} ${withoutHour({ lifts })}` };
    if (beside.fault) faults.push(fault(beside.fault, { file, line: at }));
    if (beside.question) notes.push(note("hold", beside.question, { file, line: at }));
    if (beside.fault || beside.question) lines.add(line);
  }
  return { faults, notes, lines };
}

// Whether the name of a product speaks of an embargo, and is not Embargo itself, a line that
// nobody could take out.
const isMeantIn = (text, { name, when }) => !name || when || MEANT_IN_NAME.test(fold(text));

// An embargo among the words that are left out unseen, the settings of another tool or a
// remark: nobody would see that it was meant. Such a line is told by its place alone.
function asideLines({ embargo, lifts, press, release, now, names }) {
  const faults = [];
  const notes = [];
  // It goes out nowhere, so nothing is to be done about it once the hour is lifted.
  if (lifts) return { faults, notes };
  const of = (one, file) => (one && one.aside ? one.aside.map((line) => ({ ...line, file })) : []);
  const all = [...of(press, names.press), ...of(release, names.release)];
  for (const { where, text: whole, at, file } of all) {
    const { level, name, text } = heldIn(whole, { isOver: (sentence) => isPast(sentence, now) });
    const place = { file, line: at };
    const stands = `an embargo stands in ${where}, which ${where.endsWith("top") ? "are" : "is"} left out`;
    const isSure = level >= DATED;
    if (embargo) {
      if (isSure && !embargo.over && differsFrom(text, daysOf(text), embargo))
        notes.push(note("hold", `In ${file} ${stands}, and it names another day or hour than this call. Which is right?`, place));
    } else if (isSure)
      faults.push(fault(`${stands}, and the call has none: give "embargo" with day, hour and place, or take that line out`, place));
    else if (name && !isPast(text, now)) notes.push(note("hold", `In ${file} ${stands}. If this kit is meant, give "embargo".`, place));
  }
  return { faults, notes };
}

// A release that says it may go out now, in a call that holds it back: whoever gets both
// lines can go by the wrong one.
function atOnce({ embargo, names }, lines) {
  if (!embargo || embargo.over) return [];
  return lines
    .filter(({ what, text }) => what === RELEASE && atOnceIn(text))
    .map(({ text, at }) =>
      fault(
        `The release says "${short(text, 80)}" and this call has an embargo until ${momentWords(embargo)}: ` +
          `take that line out, or leave "embargo" out if it may go out now`,
        { file: names.release, line: at },
      ),
    );
}

// Whether a line names another day than the embargo's, or an hour that is neither the one
// of its place nor the one in UTC. Of two days of one month the last counts, as it is the end.
function differsFrom(text, all, { date, time, iso }) {
  const said = all.filter(({ begins }) => !begins);
  if (said.length && !said.some((day) => isDay(day, date) || isDay(day, iso.slice(0, 10)))) return true;
  const hours = hoursIn(text);
  return hours.length > 0 && !hours.includes(time) && !hours.includes(iso.slice(11, 16));
}

// ─── days still to come ───────────────────────────────────────────────────

const RELEASE = "the release";
const THE_NAME = "the name";
const placesOf = (lines) => [...new Set(lines.map(({ what }) => what))];

// Words outside the release that speak of an embargo where they go out with the page. Where
// the call has none, that is among the first lines, as the kit made is one to upload.
function embargoesIn(lines, { embargo, lifts, now }) {
  const isOver = (text) => isPast(text, now);
  return lines.flatMap(({ what, file, at, text }) => {
    const found = heldIn(text, { isOver });
    if (!found || (found.level < PAST && !(found.name && !isOver(found.text)))) return [];
    const [about, says] = found.name
      ? ["An embargo is spoken of", "it still runs"]
      : ["Words that hold a text back stand", "they are meant"];
    const place = { file, line: at };
    if (embargo || lifts) return [note("days", `${about} in ${what}, and those words go out as they are.`, place)];
    const ask = `if ${says}, give "embargo" and upload nothing.`;
    return [note("hold", `${about} in ${what}, and this call has ${found.name ? "none" : "no embargo"}: ${ask}`, place)];
  });
}

function weekdaysIn(lines) {
  return lines.flatMap(({ what, file, at, text }) =>
    wrongWeekdays(text).map(({ day, said, real }) =>
      note("ask", `${dayTold(day)} is a ${real}, and ${what} says "${short(said, 20)}". Which is right?`, { file, line: at }),
    ),
  );
}

// The days still to come in some lines of words, [{ what, file, at, text }], as notes.
// Those a photo says of itself are asked for by whoever cleaned it, in the same way.
function daysIn(lines, { embargo, earlier = [], now }) {
  const today = dateOf(now);
  const runs = embargo && !embargo.over;
  const moved = new Set(earlier.map(({ record }) => embargoOf(record)?.date).filter((date) => date && date !== embargo?.date));
  const found = new Map();
  for (const line of lines) {
    for (const day of daysOf(line.text)) {
      const wasHour = day.iso.some((iso) => moved.has(iso));
      if ((!toCome(day, today) && !wasHour) || (embargo && isDay(day, embargo.date))) continue;
      const told = dayTold(day);
      if (!found.has(told)) found.set(told, { day, wasHour, lines: [] });
      found.get(told).lines.push(line);
    }
  }
  const notes = [...found].slice(0, MOST_DAYS).map(([told, one], i) => dayNote(told, one, { runs, isFirst: i === 0 }));
  const more = found.size - MOST_DAYS;
  if (more > 0) notes.push(note("days", `And ${count(more, "more day")} still to come.`));
  return notes;
}

// "In March 2027", which is no day.
function hasMonthToCome(text, now) {
  const all = daysOf(text);
  const isDay = ({ at }) => all.some((day) => at >= day.at && at < day.at + day.text.length);
  return monthYears(text).some((month) => month.iso.some((iso) => iso >= dateOf(now).slice(0, 7)) && !isDay(month));
}

function dayNote(told, { day, wasHour, lines }, { runs, isFirst }) {
  const where = list(placesOf(lines));
  const name = told.replace(/, no year$/, " (no year)");
  const stands = day.iso.length > 1 ? `${name} is still to come and stands in ${where}.` : `${name} stands in ${where}.`;
  const at = { file: lines[0].file, line: lines[0].at };
  if (wasHour) return note("days", `${stands} It is the day of the earlier embargo. Is it still meant?`, at);
  if (runs) return note("days", `${stands} It is another day than the embargo's: look whether it may stand there.`, at);
  if (!isFirst) return note("days", `${stands} The same goes for it.`, at);
  const example = `${day.iso.length === 1 ? day.iso[0] : "YYYY-MM-DD"} HH:MM Area/City`;
  const ask = "If it is not public yet, ask for the hour and for the place whose clock counts, then give";
  return note("days", `${stands} ${ask} "embargo": "${example}".`, at);
}

module.exports = { judgeEmbargo, judgeHour, placeEmbargo, runsStill, hoursOf, embargoOf, isHeldNow, embargoesIn, daysIn, clockWords, momentWords, utcWords };
