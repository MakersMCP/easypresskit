"use strict";

// Color profiles made for the tests: the numbers of a common one, and whatever a program
// can write beside them.

const tag = (kind) => Buffer.concat([Buffer.from(kind, "latin1"), Buffer.alloc(4)]);
const fixed = (value) => {
  const bytes = Buffer.alloc(4);
  bytes.writeInt32BE(Math.round(value * 65536));
  return bytes;
};
const xyz = (...values) => Buffer.concat([tag("XYZ "), ...values.map(fixed)]);
const curve = (numbers) => {
  const bytes = Buffer.alloc(12 + 2 * numbers.length);
  bytes.write("curv", 0, "latin1");
  bytes.writeUInt32BE(numbers.length, 8);
  numbers.forEach((number, n) => bytes.writeUInt16BE(number, 12 + 2 * n));
  return bytes;
};
// A text as the newer version writes one.
const words = (text) => {
  const letters = Buffer.from(text, "utf16le").swap16();
  const head = Buffer.alloc(28);
  head.write("mluc", 0, "latin1");
  head.writeUInt32BE(1, 8);
  head.writeUInt32BE(12, 12);
  head.write("enUS", 16, "latin1");
  head.writeUInt32BE(letters.length, 20);
  head.writeUInt32BE(28, 24);
  return Buffer.concat([head, letters]);
};

// The colors of a wide screen, D50, with a curve of 2.2.
const GAMMA = curve([563]);
const P3 = {
  rXYZ: xyz(0.51512, 0.2412, -0.00105),
  gXYZ: xyz(0.29198, 0.69225, 0.04189),
  bXYZ: xyz(0.1571, 0.06657, 0.78407),
  wtpt: xyz(0.9642, 1, 0.8249),
  rTRC: GAMMA,
  gTRC: GAMMA,
  bTRC: GAMMA,
};

// The profile of these tags: { name: bytes }. `behind` stands after the last one.
function profile(tags, { version = 4, behind = "", day = false } = {}) {
  const head = Buffer.alloc(128);
  head[8] = version;
  head.write("mntrRGB XYZ ", 12, "latin1");
  if (day) Buffer.from([7, 235, 0, 3, 0, 17, 0, 9, 0, 30, 0, 0]).copy(head, 24);
  head.write("acsp", 36, "latin1");
  xyz(0.9642, 1, 0.8249).copy(head, 68, 8);
  const names = Object.keys(tags);
  const list = Buffer.alloc(4 + 12 * names.length);
  list.writeUInt32BE(names.length, 0);
  const pieces = [];
  let end = head.length + list.length;
  names.forEach((name, n) => {
    const value = tags[name];
    list.write(name, 4 + 12 * n, "latin1");
    list.writeUInt32BE(end, 8 + 12 * n);
    list.writeUInt32BE(value.length, 12 + 12 * n);
    pieces.push(value, Buffer.alloc(-value.length & 3));
    end += value.length + (-value.length & 3);
  });
  const bytes = Buffer.concat([head, list, ...pieces, Buffer.from(behind)]);
  bytes.writeUInt32BE(bytes.length, 0);
  return bytes;
}

module.exports = { profile, tag, xyz, curve, words, P3 };
