"use strict";

// lib/embargo.js, the hour itself: its form, the moment it is in each zone, and what an
// answer says of it. The words of the texts against it are test/hours.test.js.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { judgeEmbargo, placeEmbargo, runsStill, embargoOf, clockWords } = require(path.join(LIB, "embargo"));
const { PLACES, pageWords } = require(path.join(LIB, "words"));

const NOW = Date.UTC(2026, 11, 24, 12, 10);
// The zones of this Node as fresh, so that no answer depends on the one the test runs in.
const place = (given, { now = NOW, tag = "en", earlier = [], zones = "2026b" } = {}) =>
  placeEmbargo(judgeEmbargo(given), { now, language: { tag }, words: pageWords(tag).words, earlier, zones });
const words = (all) => all.map((one) => one.words);
const refused = (given) => {
  try {
    judgeEmbargo(given);
    return "";
  } catch (err) {
    // A plain error, whose words build() puts behind "embargo: ".
    assert.equal(err.constructor, Error);
    return err.message;
  }
};

test("an embargo is a day, an hour and the name of a place, in the few ways these are written", () => {
  const wanted = { day: "2027-03-03", time: "08:00", zone: "Europe/Istanbul" };
  for (const given of [
    "2027-03-03 08:00 Europe/Istanbul",
    "2027-03-03T08:00 Europe/Istanbul",
    " 2027-03-03  8.00 Europe/Istanbul ",
    "2027-03-03 08:00:00 Europe/Istanbul",
  ])
    assert.deepEqual(judgeEmbargo(given), wanted, given);
  assert.deepEqual(judgeEmbargo("2027-03-03 23:59 America/Argentina/Buenos_Aires").zone, "America/Argentina/Buenos_Aires");
  for (const given of ["2027-03-03 08:00 UTC", "2027-03-03T08:00Z", "2027-03-03 08:00 utc"]) assert.equal(judgeEmbargo(given).zone, "UTC");
});

test("the hour of an earlier kit that was lifted is said by one word", () => {
  for (const given of ["lifted", " Lifted "]) assert.deepEqual(judgeEmbargo(given), { isLifted: true });
  assert.match(refused("lifted 2027-03-03"), /is no day with an hour and a place/);
});

test("what is no such hour is refused with the words to write", () => {
  const like = 'write it as "2027-03-03 08:00 Europe/Istanbul"';
  assert.equal(refused("2027-03-03 08:00"), `the zone is missing, and 08:00 is another hour in every country; ${like}`);
  assert.equal(refused("3 March, 8 am"), `"3 March, 8 am" is no day with an hour and a place; ${like}, or as "lifted" where an earlier one was lifted`);
  for (const given of ["2027-03-03", "08:00 Europe/Istanbul", "", "tomorrow"])
    assert.match(refused(given), /is no day with an hour and a place/);
  for (const zone of ["CET", "EST", "+03:00", "GMT+1", "Etc/GMT+5", "Istanbul time", "GMT"])
    assert.match(
      refused(`2027-03-03 08:00 ${zone}`),
      /is no zone by the name of a place.*in summer; write it as "2027-03-03 08:00 Europe\/Istanbul"/,
      zone,
    );
  assert.equal(refused("2027-02-29 08:00 Europe/Istanbul"), "2027-02-29 is no day of the calendar");
  for (const hour of ["24:00", "25:10", "08:60"]) assert.match(refused(`2027-03-03 ${hour} Europe/Istanbul`), /is no hour of a clock/);
});

test("the moment is the one the clock of the place shows, across the day in UTC, half hours and the date line", () => {
  const iso = (given) => place(given).embargo.iso;
  assert.equal(iso("2027-03-03 08:00 Europe/Istanbul"), "2027-03-03T05:00:00.000Z");
  assert.equal(iso("2027-07-03 08:00 Europe/Berlin"), "2027-07-03T06:00:00.000Z");
  assert.equal(iso("2027-03-03 08:00 Asia/Kolkata"), "2027-03-03T02:30:00.000Z");
  assert.equal(iso("2027-03-03 23:30 America/New_York"), "2027-03-04T04:30:00.000Z");
  assert.equal(iso("2027-03-03 00:15 Pacific/Kiritimati"), "2027-03-02T10:15:00.000Z");
  assert.equal(iso("2027-03-03 08:00 UTC"), "2027-03-03T08:00:00.000Z");
});

// Each quarter of an hour of the days around a change of the clocks, held against the
// zone itself: a moment is right where its clock shows the hour asked for.
test("around a change of the clocks each quarter of an hour is placed, refused in the gap and the later of two", () => {
  // The days are looked up in what this Node knows, as a country can give its changes up: by the rules
  // of 2025 Casablanca has two in 2027, by those of late 2026 none.
  const HOUR = 3.6e6;
  let changing = 0;
  for (const zone of ["Europe/Berlin", "America/New_York", "Africa/Casablanca", "Australia/Lord_Howe"]) {
    const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "short" });
    const names = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" });
    const offset = (ms) => names.formatToParts(ms).find(({ type }) => type === "timeZoneName").value;
    const changes = [];
    for (let ms = Date.UTC(2027, 0, 1); ms < Date.UTC(2028, 0, 1); ms += HOUR)
      if (offset(ms) !== offset(ms + HOUR)) changes.push(clock.format(ms).slice(0, 10));
    if (!changes.length) continue;
    changing++;
    let gaps = 0;
    let twice = 0;
    for (const day of changes)
      for (let quarter = 0; quarter < 96; quarter++) {
        const time = `${String(quarter >> 2).padStart(2, "0")}:${String((quarter % 4) * 15).padStart(2, "0")}`;
        const { embargo, faults } = place(`${day} ${time} ${zone}`);
        const near = Date.parse(`${day}T${time}:00Z`);
        const real = [];
        for (let ms = near - 27 * HOUR; ms <= near + 27 * HOUR; ms += 9e5) if (clock.format(ms) === `${day} ${time}`) real.push(ms);
        if (!real.length) {
          gaps++;
          assert.match(faults[0].words, /does not exist on .* as the clock is put forward over it; write an hour before or after$/);
        } else {
          twice += embargo.twice;
          assert.deepEqual([embargo.utc, embargo.twice], [real[real.length - 1], real.length > 1], `${day} ${time} ${zone}`);
        }
      }
    assert.ok(gaps > 0 && twice > 0, `${zone}: ${gaps} in a gap, ${twice} twice`);
  }
  assert.ok(changing >= 3, `${changing} of the zones change their clocks`);
});

test("an hour that comes twice is said, with the one that counts", () => {
  const { notes } = place("2027-11-07 01:30 America/New_York");
  assert.deepEqual(words(notes), [
    "01:30 comes twice on 7 November 2027 in New York, as the clock is put back. The later one counts (06:30 UTC).",
  ]);
});

test("the zone is known by this computer, and its letters are put right", () => {
  assert.equal(place("2027-03-03 08:00 europe/istanbul").embargo.zone, "Europe/Istanbul");
  assert.equal(place("2027-03-03 08:00 america/argentina/buenos_aires").embargo.place, "Buenos Aires");
  const { embargo, faults } = place("2027-03-03 08:00 Europe/Atlantis");
  assert.equal(embargo, null);
  assert.deepEqual(words(faults), [
    'embargo: no zone is called "Europe/Atlantis"; names are as Europe/Berlin, America/New_York or Asia/Tokyo',
  ]);
});

test("the line for the page is in the kit's language, with the city as that language writes it", () => {
  const line = (tag) => place("2027-03-03 08:00 Europe/Istanbul", { tag }).embargo.line;
  assert.equal(line("en"), "Embargo until Wednesday, 3 March 2027, 08:00 in Istanbul (05:00 UTC)");
  assert.equal(line("de"), "Sperrfrist: Mittwoch, 3. März 2027, 08:00 Uhr in Istanbul (05:00 UTC)");
  assert.match(line("tr"), /3 Mart 2027 Çarşamba.*İstanbul/);
  assert.match(line("ja"), /2027年3月3日.*イスタンブール/);
  // Where the day is another one in UTC, it says which.
  assert.match(place("2027-03-03 23:30 America/New_York").embargo.line, /23:30 in New York \(4 March 2027, 04:30 UTC\)$/);
  assert.equal(place("2027-03-03 08:00 Europe/Istanbul").embargo.prefix, "embargoed-until-2027-03-03-");
});

test("a place of the table is told in each language, and one that is not there is said to stand in English", () => {
  for (const zone of Object.keys(PLACES)) {
    const { embargo, notes } = place(`2027-03-03 08:00 ${zone}`);
    assert.equal(embargo.place, PLACES[zone].en, zone);
    assert.deepEqual(notes, [], zone);
  }
  const [note] = place("2027-03-03 08:00 Pacific/Kiritimati", { tag: "de" }).notes;
  assert.match(note.words, /^Kiritimati stands in English on the page.*in "labels", as "embargo: \.\.\."/);
});

test("before its hour an embargo runs, from its hour on it is over and says so", () => {
  const given = "2027-03-03 08:00 Europe/Istanbul";
  const at = (hour, minute) => place(given, { now: Date.UTC(2027, 2, 3, hour, minute) });
  assert.deepEqual([at(4, 59).embargo.over, at(5, 0).embargo.over], [false, true]);
  assert.deepEqual(at(4, 59).notes, []);
  assert.deepEqual(words(at(5, 2).notes), [
    "The embargo of 3 March 2027, 08:00 in Istanbul is over: the clock here says 2027-03-03 05:02 UTC.",
  ]);
  assert.equal(clockWords(NOW), "2026-12-24 12:10 UTC");
});

test("whether an embargo still runs is known before the words are read, and one nobody can place runs", () => {
  const runs = (given, now) => runsStill(judgeEmbargo(given), now);
  const given = "2027-03-03 08:00 Europe/Istanbul";
  assert.deepEqual([runs(given, Date.UTC(2027, 2, 3, 4, 59)), runs(given, Date.UTC(2027, 2, 3, 5))], [true, false]);
  assert.equal(runs("2020-03-03 08:00 Europe/Atlantis", NOW), true);
});

test("an hour more than thirty days back is taken for a wrong year, but for the hour of an earlier kit", () => {
  const now = Date.UTC(2027, 3, 2, 6);
  assert.equal(place("2027-03-03 08:00 Europe/Istanbul", { now }).faults.length, 0);
  const late = { now: Date.UTC(2026, 11, 24, 12) };
  const { embargo, faults } = place("2026-03-03 08:00 Europe/Istanbul", late);
  assert.equal(embargo, null);
  assert.deepEqual(words(faults), [
    'embargo: 3 March 2026, 08:00 in Istanbul was 296 days ago. Write the right year, or leave "embargo" out if there is none',
  ]);
  const earlier = [{ given: "kit", record: { settings: { embargo: { given: "2026-03-03 08:00 Europe/Istanbul" } } } }];
  assert.equal(place("2026-03-03 08:00 Europe/Istanbul", { ...late, earlier }).embargo.over, true);
});

test("time zones more than a year old are said while the embargo runs", () => {
  const notes = (zones) => words(place("2027-03-03 08:00 Europe/Istanbul", { zones }).notes);
  assert.deepEqual(notes("2025c"), ["The time zones of this Node are from 2025; compare 05:00 UTC with a clock you trust."]);
  assert.deepEqual([notes("2026a"), notes(undefined).length <= 1], [[], true]);
});

test("the embargo of an earlier kit is read again from its words, and anything else is none", () => {
  const of = (embargo) => embargoOf({ settings: { embargo } });
  assert.equal(of({ given: "2027-03-03 08:00 Europe/Istanbul", utc: "1999" }).iso, "2027-03-03T05:00:00.000Z");
  for (const other of [
    null,
    {},
    "2027-03-03",
    { given: 5 },
    { given: "soon" },
    { given: "2027-03-03 08:00 Mars/Base" },
    { given: "x".repeat(1e5) },
  ])
    assert.equal(of(other), null);
  for (const record of [null, {}, { settings: null }, { settings: [] }]) assert.equal(embargoOf(record), null);
});
