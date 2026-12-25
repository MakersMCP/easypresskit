"use strict";

// ZIPs made byte by byte for the tests: names and what they hold, stored as they are.

const { crc32 } = require("node:zlib");
const u16 = (value) => Buffer.from([value & 255, value >> 8]);
const u32 = (value) => Buffer.from([value & 255, (value >> 8) & 255, (value >> 16) & 255, value >>> 24]);

// `files` is a list of [name, bytes]. `later` writes each size behind its file, as a
// program does that packs while it sends; `remark` stands at the end; `large` is a ZIP64.
function zip(files, { later = false, remark = "", large = false } = {}) {
  const parts = [];
  const listed = [];
  let at = 0;
  for (const [name, held = "x"] of files) {
    const [called, bytes] = [Buffer.from(name), Buffer.from(held)];
    const sum = crc32(bytes);
    const numbers = Buffer.concat([u32(sum), u32(bytes.length), u32(bytes.length)]);
    const about = Buffer.concat([u16(20), u16(later ? 0x808 : 0x800), u16(0), u16(0), u16(0x5921)]);
    const lengths = Buffer.concat([u16(called.length), u16(0)]);
    const head = Buffer.concat([Buffer.from("PK\x03\x04"), about, later ? Buffer.alloc(12) : numbers, lengths, called]);
    const behind = later ? Buffer.concat([Buffer.from("PK\x07\x08"), numbers]) : Buffer.alloc(0);
    parts.push(head, bytes, behind);
    listed.push(Buffer.concat([Buffer.from("PK\x01\x02"), u16(20), about, numbers, lengths, Buffer.alloc(10), u32(at), called]));
    at += head.length + bytes.length + behind.length;
  }
  const list = Buffer.concat(listed);
  const count = u16(large ? 0xffff : files.length);
  const end = Buffer.concat([
    Buffer.from("PK\x05\x06"), Buffer.alloc(4), count, count, u32(large ? 0xffffffff : list.length), u32(at),
    u16(Buffer.byteLength(remark)), Buffer.from(remark),
  ]);
  return Buffer.concat([...parts, list, ...(large ? [largeEnd(files.length, list.length, at)] : []), end]);
}

const u64 = (value) => Buffer.concat([u32(value), u32(0)]);
function largeEnd(count, size, at) {
  const numbers = [u64(44), u16(45), u16(45), u32(0), u32(0), u64(count), u64(count), u64(size), u64(at)];
  return Buffer.concat([Buffer.from("PK\x06\x06"), ...numbers, Buffer.from("PK\x06\x07"), u32(0), u64(at + size), u32(1)]);
}

module.exports = { zip };
