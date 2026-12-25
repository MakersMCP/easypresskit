"use strict";

// lib/days.js: every day in a text, however it is written, and none that is not there.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, inTime } = require("./helpers");
const { days, monthYears, dayWords, dayTold, toCome, wrongWeekdays } = require(path.join(LIB, "days"));

const PLACES = (
  "en-GB en-US de-DE de-AT tr fr-FR fr-CA es-ES es-MX it nl pt-PT pt-BR pl sv da nb fi cs hu ro ru uk el ar-EG ar-MA he ja " +
  "zh-CN ko id bg hr sk vi sl ca"
).split(" ");
const FORMS = [
  { dateStyle: "full" },
  { dateStyle: "long" },
  { dateStyle: "medium" },
  { day: "numeric", month: "long", year: "numeric", weekday: "short" },
  { day: "2-digit", month: "short", year: "numeric" },
  { day: "2-digit", month: "2-digit", year: "numeric" },
];
const isos = (text) => days(text).map((day) => day.iso);

test("a day of every month is found in each of six forms in 37 places of 31 languages, the first reading or the second", () => {
  const missed = [];
  let asked = 0;
  for (const place of PLACES) {
    for (const form of FORMS) {
      const written = new Intl.DateTimeFormat(`${place}-u-ca-gregory`, { ...form, timeZone: "UTC" });
      for (let month = 0; month < 12; month++) {
        const day = new Date(Date.UTC(2027, month, [3, 17, 28][month % 3]));
        const found = days(`Out ${written.format(day)} for all.`);
        asked++;
        if (found.length !== 1 || !found[0].iso.includes(day.toISOString().slice(0, 10))) missed.push(`${place}: ${written.format(day)}`);
      }
    }
  }
  assert.deepEqual([asked, missed], [2664, []]);
  assert.equal(new Set(PLACES.map((place) => place.split("-")[0])).size, 31);
});

test("a day between slashes or dashes has both readings where both are days, and one between dots begins with the day", () => {
  assert.deepEqual(isos("3/4/2027"), [["2027-04-03", "2027-03-04"]]);
  assert.deepEqual(isos("13/4/2027 and 4/13/2027 and 3/3/2027"), [["2027-04-13"], ["2027-04-13"], ["2027-03-03"]]);
  assert.deepEqual(isos("04.03.2027 and 3-4-2027"), [["2027-03-04"], ["2027-04-03", "2027-03-04"]]);
});

test("Arabic has three sets of names for the months, and each counts", () => {
  assert.deepEqual(isos("عمّان، ٢ شباط ٢٠٢٧."), [["2027-02-02"]]);
  assert.deepEqual(isos("12 تشرين الثاني 2027 و5 فبراير 2027 و3 جانفي 2027"), [["2027-11-12"], ["2027-02-05"], ["2027-01-03"]]);
});

test("the short forms count too: 17-Mar-2027, 17.3.27, 2027-03-17, capitals, a day without its year", () => {
  for (const text of [
    "17-Mar-2027",
    "17.3.27",
    "2027-03-17",
    "17 MARCH 2027",
    "March 17th, 2027",
    "the 17th of March 2027",
    "2027/03/17",
    "2027年3月17日",
  ]) {
    assert.deepEqual(isos(text), [["2027-03-17"]], text);
  }
  for (const text of ["17 March", "March 17", "17. März", "17 Mart", "3月17日"]) {
    assert.deepEqual(
      days(text).map(({ iso, monthDay }) => [iso, monthDay]),
      [[[], ["03-17"]]],
      text,
    );
  }
});

test("a day without its year has that of the other end of its stretch of time, in ten languages", () => {
  for (const text of [
    "12 March to 26 September 2027", "12 March \u2013 26 September 2027", "from Friday, 12 March until Sunday, 26 September 2027",
    "between 12 March and 26 September 2027", "Vom 12. März bis 26. September 2027", "vom 12. März bis zum Sonntag, 26. September 2027",
    "12 Mart ile 26 Eylül 2027 arasında", "12 Mart'tan 26 Eylül 2027'ye kadar", "du 12 mars au 26 septembre 2027",
    "del 12 de marzo al 26 de septiembre de 2027", "de 12 de março a 26 de setembro de 2027", "dal 12 marzo al 26 settembre 2027",
    "12 maart tot en met 26 september 2027", "2027年3月12日～9月26日", "2027年3月12日から9月26日まで", "من 12 مارس إلى 26 سبتمبر 2027",
    "March 12 to September 26, 2027",
  ])
    assert.deepEqual(isos(text), [["2027-03-12"], ["2027-09-26"]], text);
  assert.deepEqual(isos("20 December to 9 January 2028"), [["2027-12-20"], ["2028-01-09"]]);
  assert.deepEqual(isos("2027年12月20日～1月9日"), [["2027-12-20"], ["2028-01-09"]]);
  // Two days that no word ties together, and one that does not exist in that year.
  assert.deepEqual(isos("The doors open 12 March. On 26 September 2027 they close."), [[], ["2027-09-26"]]);
  assert.deepEqual(isos("On 3 March 2027 and 5 January"), [["2027-03-03"], []]);
  assert.deepEqual(isos("29 February to 3 March 2027"), [[], ["2027-03-03"]]);
});

// How people write two days of one month, in ten languages.
const TWO_DAYS = {
  en: [
    "12 to 26 September 2027", "12-26 September 2027", "12 - 26 September 2027", "12\u201326 September 2027", "12 \u2013 26 September 2027",
    "from the 12th to the 26th of September 2027", "Saturday 12 through Saturday 26 September 2027", "Sat, 12 to Sat, 26 Sept 2027",
    "September 12 to 26, 2027", "September 12\u201326, 2027", "Sept. 12-26, 2027", "between 12 and 26 September 2027",
    "between September 12 and 26, 2027", "Out 12 to 26 September 2027",
  ],
  de: [
    "12. bis 26. September 2027", "vom 12. bis zum 26. September 2027", "12.-26. September 2027", "12.\u201326. September 2027",
    "12. \u2013 26. September 2027", "vom Samstag, dem 12., bis Samstag, dem 26. September 2027", "Sa., 12. bis Sa., 26. September 2027",
    "12.-26.09.2027", "12.\u201326.9.2027", "zwischen dem 12. und dem 26. September 2027",
  ],
  tr: [
    "12-26 Eylül 2027", "12 \u2013 26 Eylül 2027 tarihleri arasında", "12 ile 26 Eylül 2027 arasında", "12 ve 26 Eylül 2027 arasında",
    "12\u2019den 26 Eylül 2027\u2019ye kadar",
  ],
  fr: ["du 12 au 26 septembre 2027", "du samedi 12 au samedi 26 septembre 2027", "12-26 septembre 2027", "entre le 12 et le 26 septembre 2027"],
  es: [
    "del 12 al 26 de septiembre de 2027", "del sábado 12 al sábado 26 de septiembre de 2027", "12\u201326 de septiembre de 2027",
    "desde el 12 hasta el 26 de septiembre de 2027", "entre el 12 y el 26 de septiembre de 2027",
  ],
  it: ["dal 12 al 26 settembre 2027", "da sabato 12 a sabato 26 settembre 2027", "12 - 26 settembre 2027", "tra il 12 e il 26 settembre 2027"],
  pt: [
    "de 12 a 26 de setembro de 2027", "do dia 12 ao dia 26 de setembro de 2027", "12-26 de setembro de 2027",
    "entre 12 e 26 de setembro de 2027",
  ],
  nl: ["12 t/m 26 september 2027", "van zaterdag 12 tot en met zaterdag 26 september 2027", "12\u201326 september 2027", "tussen 12 en 26 september 2027"],
  ja: ["2027年9月12日から26日", "2027年9月12日(日)～26日(日)", "2027年9月12日〜26日", "2027年9月12-26日"],
  ar: [
    "من 12 إلى 26 سبتمبر 2027", "من ١٢ إلى ٢٦ سبتمبر ٢٠٢٧", "من الأحد 12 إلى الأحد 26 سبتمبر 2027", "12 \u2013 26 سبتمبر 2027",
    "بين 12 و26 سبتمبر 2027",
  ],
};
test("two days of one month are both read, the first with the month and the year of the last, in ten languages", () => {
  for (const texts of Object.values(TWO_DAYS))
    for (const text of texts) assert.deepEqual(isos(`It is open ${text}.`), [["2027-09-12"], ["2027-09-26"]], text);
  // Without a year neither has one, and each day is told as it stands there.
  for (const text of ["12 to 26 September", "September 12 to 26 at the fair", "9月12日から26日まで", "du 12 au 26 septembre"])
    assert.deepEqual(days(text).map(({ iso, monthDay }) => [iso, monthDay]), [[[], ["09-12"]], [[], ["09-26"]]], text);
  const text = "Out 1 to 8 March 2027";
  assert.deepEqual(days(text).map((day) => [day.at, day.text]), [[4, "1"], [9, "8 March 2027"]]);
  assert.deepEqual(isos("dal 1º all'8 marzo 2027, du 1er au 8 mars 2027"), [["2027-03-01"], ["2027-03-08"], ["2027-03-01"], ["2027-03-08"]]);
  assert.deepEqual(isos("20 December to 3-9 January 2028"), [["2027-12-20"], ["2028-01-03"], ["2028-01-09"]]);
  assert.deepEqual(isos("2027年3月12日(金)～9月26日(日)"), [["2027-03-12"], ["2027-09-26"]]);
  assert.deepEqual(
    wrongWeekdays("Sunday 12 to Saturday 26 September 2027").map(({ said, real }) => [said, real]),
    [["Saturday", "Sunday"]],
  );
});

test("behind a capital word a number before a spaced dash is a day only with a sign for one, a day of the week or a from", () => {
  const both = [["2027-09-12"], ["2027-09-26"]];
  for (const text of [
    "From 12 \u2013 26 September 2027", "Ausstellung 12. \u2013 26. September 2027", "Open 12th \u2013 26th September 2027",
    "SA 12 \u2013 SO 26 September 2027", "Samedi 12 \u2013 dimanche 26 septembre 2027", "Utrecht, 12 \u2013 26 September 2027",
    "Fair Week 12\u201326 September 2027", "del d\u00eda 12 hasta el d\u00eda 26 de septiembre de 2027",
    "Tues 12 to Thurs 26 September 2027", "12'sinden 26 Eyl\u00fcl 2027'ye",
  ])
    assert.deepEqual(isos(text), both, text);
  for (const text of ["Heronbox 2 \u2013 26 September 2027", "Hall 3 - 26 September 2027", "Open 12 \u2013 26 September 2027",
    "iPhone 4 \u2013 26 September 2027", "in hall 3 \u2013 26 September 2027", "in week 10 \u2013 26 September 2027",
    "\u0627\u0644\u0642\u0627\u0639\u0629 3 \u2013 26 \u0633\u0628\u062a\u0645\u0628\u0631 2027"])
    assert.deepEqual(isos(text), [["2027-09-26"]], text);
});

test("a day of two readings keeps both beside a number and a spaced dash, and has one beside a word or a tied dash", () => {
  const both = ["2027-12-03", "2027-03-12"];
  for (const text of ["Heronbox 2 \u2013 3/12/2027", "heronbox 2 - 3/12/2027", "2 \u2013 3/12/2027"]) assert.deepEqual(isos(text), [both], text);
  for (const text of ["2 to 3/12/2027", "2-3/12/2027"]) assert.deepEqual(isos(text), [["2027-12-02"], ["2027-12-03"]], text);
  assert.deepEqual(isos("2 \u2013 13/12/2027"), [["2027-12-02"], ["2027-12-13"]]);
  // The first of two days of one month says so.
  assert.deepEqual(days("2 to 12 March 2027 and March 2 to 12, 2027, 5 April 2027").map(({ begins }) => begins),
    [true, undefined, true, undefined, undefined]);
});

test("a price, a size, a page, an hour or a list beside a day is no first day of two", () => {
  for (const text of ["3 to 5 people", "12 to 26 watts", "pages 12 to 26, September 2027", "5 to 10 may be used", "72 x 58 x 31 cm"])
    assert.deepEqual(days(text), [], text);
  for (const [text, iso] of [
    ["pages 12 to 26 September 2027", "2027-09-26"],
    ["No. 2 - 12 March 2027", "2027-03-12"],
    ["version 2 \u2013 12 March 2027", "2027-03-12"],
    ["\u20ac5 to 12 March 2027", "2027-03-12"],
    ["EUR 5 to 12 March 2027", "2027-03-12"],
    ["1.5 to 12 March 2027", "2027-03-12"],
    ["10:05 \u2013 12 March 2027", "2027-03-12"],
    ["89 to 26 September 2027", "2027-09-26"],
    ["26 to 12 September 2027", "2027-09-12"],
    ["12 and 26 September 2027", "2027-09-26"],
    ["LF12-26 September 2027", "2027-09-26"],
    ["Watts: 12\n- 26 September 2027", "2027-09-26"],
    ["Sep 12 to 26 October 2027", "2027-10-26"],
    // Another word than a day of the week between the two, and a Turkish ending that is no "from".
    ["9 \u2013 since 12 March 2027", "2027-03-12"],
    ["12 \u2013 open 26 September 2027", "2027-09-26"],
    ["saat 9'da 12 Mart 2027", "2027-03-12"],
    ["6'sı 12 Mart 2027'de", "2027-03-12"],
    ["10 h 15 \u2013 26 mars 2027", "2027-03-26"],
    ["10 Uhr 15 \u2013 26. März 2027", "2027-03-26"],
    // The same number twice, none, and a month of its own behind the "to".
    ["12 to 12 March 2027", "2027-03-12"],
    ["0 to 12 March 2027", "2027-03-12"],
    ["5 to Mar 12, 2027", "2027-03-12"],
  ])
    assert.deepEqual(isos(text), [[iso]], text);
  for (const text of ["on March 12 to 26 euros", "on March 12 to 26 people", "On March 12 - 15:00", "March 12 to 26.5 kg", "3月12日から26日間",
    "March 12 \u2013 opened 26"])
    assert.deepEqual(days(text).map((day) => day.monthDay), [["03-12"]], text);
  // In small letters "may" can be the word, and without a year nothing says that it is the month.
  assert.deepEqual(days("may 3 to 5."), []);
  assert.deepEqual(isos("may 3 to 5, 2027"), [["2027-05-03"], ["2027-05-05"]]);
});

test("a number that is no day is none: an address, a telephone, a version, 30 February, and a word that is a month only sometimes", () => {
  for (const text of [
    "192.168.1.20",
    "+31 30 123 45 67",
    "v1.2.3",
    "30.02.2027",
    "31 April 2027",
    "29.2.2027",
    "it may 5 times",
    "10 may be used",
    "89 euros 2027",
    "72 x 58 x 31",
    "13.13.2027",
    "LF-1 2027",
    "",
  ])
    assert.deepEqual(isos(text), [], text);
  assert.deepEqual(isos("10 May 2027, 29.2.2028"), [["2027-05-10"], ["2028-02-29"]]);
});

test("each day has its place and its words, in the order they stand in", () => {
  const text = "On sale 3 March 2027.\nThe fair ends on 21.\u00a0März 2027";
  const found = days(text);
  assert.deepEqual(
    found.map((day) => day.text),
    ["3 March 2027", "21. März 2027"],
  );
  assert.deepEqual(
    found.map((day) => day.at),
    [text.indexOf("3 March"), text.indexOf("21.")],
  );
});

test(
  "a day is told with both its readings and without a year it does not have, and is still to come in " +
    "either of them, on its own day too",
  () => {
    const [both] = days("3/4/2027");
    const [none] = days("17 March");
    const [one] = days("03.03.2027");
    assert.deepEqual([both, none, one].map(dayTold), ["3/4/2027 (3 April or 4 March)", "17 March, no year", "3 March 2027"]);
    for (const [day, today, is] of [
      [both, "2027-03-05", true],
      [both, "2027-04-03", true],
      [both, "2027-04-04", false],
      [none, "2099-01-01", true],
      [one, "2027-03-03", true],
      [one, "2027-03-04", false],
    ])
      assert.equal(toCome(day, today), is, today);
  },
);

test("a day in a language's own words is the same day read again, in digits all ten can be read in", () => {
  assert.equal(dayWords("2027-03-03"), "3 March 2027");
  assert.equal(dayWords("2027-03-03", "de", { weekday: true }), "Mittwoch, 3. März 2027");
  for (const place of PLACES) assert.deepEqual(isos(dayWords("2027-03-03", place)), [["2027-03-03"]], place);
  // The first of a month has a sign of its own in three of them, "1er mars" and "1º marzo".
  for (const place of PLACES) assert.deepEqual(isos(dayWords("2027-03-01", place)), [["2027-03-01"]], place);
});

test("a day of the week that is not that day's is told, in the languages of the days", () => {
  const wrong = (text) => wrongWeekdays(text).map(({ said, real }) => [said, real]);
  assert.deepEqual(wrong("Tuesday, 3 March 2027"), [["Tuesday", "Wednesday"]]);
  assert.deepEqual(wrong("Dienstag, den 3. März 2027 und mardi 3 mars 2027"), [
    ["Dienstag", "Wednesday"],
    ["mardi", "Wednesday"],
  ]);
  assert.deepEqual(wrong("Wednesday, 3 March 2027, Mittwoch, 3. März 2027 and shops 3 March 2027"), []);
  assert.deepEqual(wrong("Tuesday, 3/4/2027"), []);
});

test("a month with its year is found as such", () => {
  assert.deepEqual(
    monthYears("since March 2027, im Mai 2028, 2027年3月").map(({ iso, text }) => [iso, text]),
    [
      [["2027-03"], "March 2027"],
      [["2028-05"], "Mai 2028"],
      [["2027-03"], "2027年3月"],
    ],
  );
  assert.deepEqual(monthYears("model 2027, room 2028"), []);
});

test("100,000 bytes of what days begin with are read in well under a second each", { timeout: 180_000 }, () => {
  days("3 March 2027");
  for (const part of ["1 ", "1.1.", "17 ", "may ", "2027 ", "1/", "3 march ", "三月1日", "1", " ", "march 3", "1-", "1 to ", "12. bis ", "march 1-2 ", "3月1日~"]) {
    const text = part.repeat(Math.round(100_000 / Buffer.byteLength(part)));
    assert.ok(inTime(400, () => [days(text), monthYears(text), wrongWeekdays(text)]), JSON.stringify(part));
  }
});
