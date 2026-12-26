"use strict";

// An embargo, each call a whole run: what to do with the kit, and an earlier one that is out without the hour.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { WITHOUT_CHROME } = require("./helpers");
const { smallKit, make, well, lineWith, everyFile, unzipped } = require("./whole");

const chrome = { skip: WITHOUT_CHROME, timeout: 120_000 };

test("under an embargo the answer says what to do with the kit, and that an earlier one is out without the hour", chrome, () => {
  const at = smallKit("held");
  fs.writeFileSync(path.join(at, "release.md"), "# A light that opens with one screw\n\nUtrecht. It goes on sale for 89 euros.\n");
  const clock = path.join(__dirname, "fixtures", "clock.js");
  const before = { load: clock, env: { CLOCK_NOW: String(Date.UTC(2027, 1, 1)) } };
  const open = well(make(at, { out: "open" }));
  // One a run made by itself, which nobody names in this call.
  well(make(at, { out: undefined }));
  const call = { release: "release.md", embargo: "2027-02-16 07:00 Europe/London", page: "https://lanternfish.example/press", out: "held" };
  // Given by a whole path: both name its folder as it is called, and no folder of this computer.
  const held = well(make(at, { ...call, before: path.join(open.kit, "presskit.json") }, before));
  const zip = "embargoed-until-2027-02-16-lanternfish-one-press-kit.zip";
  assert.ok(held.out.includes(
    `\nSend embargoed/${zip} by mail to people who agreed to wait; put nothing of this folder online. ` +
      'After the hour the same call makes press/. Until then give "embargo" in every call.\n'));
  const OPEN = "/press/ has these words without the hour: do not upload it, and take it down if it is online.";
  const OTHER = "easypresskit-lanternfish-one/press/ is an earlier kit of this name without the hour: do not upload it, " +
    "and take it down if it is online.";
  assert.deepEqual(lineWith(held.out, "without the hour"), [`open${OPEN}`, OTHER]);
  const files = everyFile(held.kit);
  const report = files["PRESSKIT.md"].toString();
  assert.deepEqual(lineWith(report, "without the hour"), [`- open${OPEN}`, `- ${OTHER}`]);
  assert.equal(report.includes(at) || files["presskit.json"].includes(at), false);
  assert.match(report,
    /^# The press kit of Lanternfish One\n\nThis report and presskit\.json name what was taken out: keep them, and hand neither on\.\n/);
  const about = unzipped(files[`embargoed/${zip}`])["embargoed-until-2027-02-16-about-these-files.txt"].toString();
  assert.ok(about.includes("https://lanternfish.example/press (from 16 February 2027, 07:00 in London)"), about);

  // One made under the hour is no kit without it, and the lines on the embargo come again.
  const again = well(make(at, { ...call, before: "held", out: "again" }, before));
  assert.deepEqual(lineWith(again.out, "without the hour"), [
    "easypresskit-lanternfish-one/press/ and open/press/ are earlier kits of this name without the hour: do not upload them, " +
      "and take them down if they are online."]);
  assert.equal(lineWith(again.out, "Send embargoed/").length, 1);
  assert.equal(lineWith(again.out, "Only whole days are looked for").length, lineWith(held.out, "Only whole days are looked for").length);

  // The first call after the hour, against the last kit under it: the page to upload, with the same names.
  const after = { ...before, env: { CLOCK_NOW: String(Date.UTC(2027, 1, 17)) } };
  const out = well(make(at, { ...call, before: "again", out: "public" }, after));
  assert.match(out.out, /^Made the press kit for Lanternfish One in public\. Upload the folder press\/ as a whole\.\n/);
  const inWeb = (kit, web) => Object.keys(everyFile(kit)).filter((name) => name.startsWith(`${web}/`));
  const bare = inWeb(again.kit, "embargoed").map((name) => name.replace("embargoed/", "press/").replace("embargoed-until-2027-02-16-", ""));
  assert.deepEqual(inWeb(out.kit, "press").sort(), bare.sort());
  assert.deepEqual([" is now ", "New file", "Are people", "embargoed/"].flatMap((words) => lineWith(out.out, words)), []);
  // The same call once more into that folder is held up by nothing but the browser it lacks here.
  const twice = make(at, { ...call, before: "again", out: "public" }, { ...after, env: { ...after.env, CHROME_PATH: "/bin/false" } });
  assert.deepEqual([twice.code, twice.err.includes("may be online")], [1, false], twice.err);
});
