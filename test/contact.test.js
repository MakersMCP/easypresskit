"use strict";

// lib/contact.js: what is a telephone, a name, a role and an hour, beside what only looks
// like one. The ways people write a contact are in fixtures/b/contacts.json.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { readPress } = require(path.join(LIB, "pressmd"));

function read(text) {
  const { press, faults } = readPress(`# Lanternfish One\nA light.\n\n## Press contact\n${text}\n\n## Facts\n- Price: 9 euros\n`, {
    file: "press.md",
  });
  return { people: press.contacts, faults: faults.map(({ line, words }) => `${line}: ${words}`) };
}
const one = (text) => {
  const { people, faults } = read(text);
  assert.deepEqual([people.length, faults], [1, []], `${text}: ${faults}`);
  return people[0];
};
const MAIL = "ada@lanternfish.example";

test("a telephone has six to sixteen digits, and days, years, hours and prices are none", () => {
  const phone = (text) => one(`Ada Lind, ${MAIL}, ${text}`).tel;
  assert.equal(phone("555 012"), "555012");
  assert.equal(phone("+44 (0)20 5550 0112"), "+442055500112");
  assert.equal(phone("+٩٠ ٥٥٥ ٠٠٠ ٠٠ ٠٠"), "+905550000000");
  assert.equal(phone("030/555 01 20-9"), "03055501209");
  for (const other of ["55 01", "since 2019-2026", "2027-03-03", "3.3.2027", "9.00-17.00", "room 12 34"]) assert.ok(!phone(other), other);
});

test("a second telephone and the words around a number stay readable", () => {
  const { phone, tel, when } = one(`Ada Lind, ${MAIL}, office +44 1422 555 0112, mobile +44 7700 900 123`);
  assert.equal(phone, "office +44 1422 555 0112");
  assert.equal(tel, "+4414225550112");
  assert.equal(when, "mobile +44 7700 900 123");
});

test("a name is the first words, a role what follows, and words such as and and or go", () => {
  const who = (text) => {
    const { name, role, mail, when } = one(text);
    return [name, role, mail, when].join(" | ");
  };
  assert.equal(who(`Ada Lind, founder, ${MAIL}`), `Ada Lind | founder | ${MAIL} | `);
  assert.equal(who(`Ada Lind and ${MAIL}`), `Ada Lind |  | ${MAIL} | `);
  assert.equal(who(`Mail: ${MAIL}`), ` |  | ${MAIL} | `);
  assert.equal(who(`Ada Lind (press office), ${MAIL}`), `Ada Lind | press office | ${MAIL} | `);
  assert.equal(who(`ADA LIND\n${MAIL}`), `ADA LIND |  | ${MAIL} | `);
  assert.equal(who(`Contact Ada Lind at ${MAIL}`), `Ada Lind |  | ${MAIL} | `);
});

test("an address of the web and a mail address in brackets are read, and half of one is refused", () => {
  assert.equal(one(`Ada Lind, <${MAIL}>`).mail, MAIL);
  assert.equal(one(`Ada Lind, ada.lind+press@mail.lanternfish.example`).mail, "ada.lind+press@mail.lanternfish.example");
  assert.match(read("Ada Lind, ada@lanternfish").faults[0], /^5: an @ stands here in no whole mail address/);
});

test("three people are three contacts, each by its own paragraph or item", () => {
  const names = (text) => read(text).people.map(({ name }) => name);
  assert.deepEqual(names(`Ada Lind, ${MAIL}\n\nBen Okoye, ben@lanternfish.example\n\nCan Yilmaz, +90 555 000 00 00`), [
    "Ada Lind",
    "Ben Okoye",
    "Can Yilmaz",
  ]);
  assert.deepEqual(names(`- Ada Lind, ${MAIL}\n- Ben Okoye, ben@lanternfish.example`), ["Ada Lind", "Ben Okoye"]);
  // One person, a line for each thing.
  assert.deepEqual(names(`Ada Lind\n\n${MAIL}\n\n+44 1422 555 0112`), ["Ada Lind"]);
});
