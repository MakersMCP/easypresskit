"use strict";

// Which addresses a check may ask for. The one the user gives is asked for whatever its
// host and port, and so is all on its scheme, host and port: a site on this machine, as
// http://localhost:3000, is the user's own choice, though a call that names one is refused
// before it comes here (call.js). Any other, a file the page links to, a picture, the press
// page a home page leads to and each hop of a redirect, is asked for only on port 80 or 443
// of the public internet, and not at an address of this machine's own there (ownIp): no
// page can have the kit ask another program of this machine or of its network, a router's
// page or a cloud server's metadata.
//
// MAKERSMCP_REFUSE_ADDRESSES, a comma list of IP addresses and ranges, names more that the
// host the kit runs on refuses, as a server's own public addresses, which lead back inside
// its network. They are refused for every address, the one given included.
//
// A name is judged by every address it is found at, looked up once a run, and a connection
// goes only to one of those (guardFor, dial.js).
//
// The rule is the one the kits that open a site share, after launch-film's address.js, and
// its cases are in test/address-cases.json.

const fs = require("node:fs");
const net = require("node:net");
const dns = require("node:dns");
const os = require("node:os");
const util = require("node:util");
const { spawnSync } = require("node:child_process");
const { domainToASCII, domainToUnicode } = require("node:url");

// The ranges that are not on the public internet: this machine, private and shared networks,
// link-local ones, and those kept for protocols, relays, documentation, benchmarks,
// multicast and later use. In IPv6 also Teredo (2001::/32), whose addresses hold the IPv4
// addresses of a server and of a client, either of which can be this machine, NAT64's local
// prefix (64:ff9b:1::/48) and the site local range (fec0::/10).
const V4 = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
const V6 = [
  ["::", 128], ["::1", 128], ["64:ff9b:1::", 48], ["100::", 64], ["100:0:0:1::", 64], ["2001::", 32],
  ["2001:2::", 48], ["2001:db8::", 32], ["3fff::", 20], ["5f00::", 16], ["fc00::", 7], ["fe80::", 10],
  ["fec0::", 10], ["ff00::", 8],
];
const blocked4 = new net.BlockList();
for (const [address, prefix] of V4) blocked4.addSubnet(address, prefix, "ipv4");
const blocked6 = new net.BlockList();
for (const [address, prefix] of V6) blocked6.addSubnet(address, prefix, "ipv6");

// An IP address as written, without brackets and without a zone (%eth0).
const plainIp = (raw) => String(raw || "").replace(/^\[|\]$/g, "").replace(/%.*$/, "");

// An IPv6 address as its eight groups of 16 bits, or null. A dotted tail is two groups.
function groupsOf(address) {
  let text = plainIp(address).toLowerCase();
  const tail = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (tail) {
    const [a, b, c, d] = tail.slice(1).map(Number);
    text = `${text.slice(0, tail.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const part = (half) => (half ? half.split(":") : []);
  const head = part(halves[0]);
  const rest = halves.length === 2 ? part(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  const groups = [...head, ...Array(Math.max(0, fill)).fill("0"), ...rest];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => parseInt(group, 16));
}

// The IPv4 address an IPv6 address holds, or "": mapped (::ffff:a.b.c.d), compatible
// (::a.b.c.d), translated (::ffff:0:a.b.c.d), 6to4 (2002:aabb:ccdd::/48) and NAT64's well
// known prefix (64:ff9b::/96). Each reaches that address wherever it is routed, so it is
// judged as that address: ::7f00:1 and 2002:7f00:1:: are 127.0.0.1.
function heldIpv4(raw) {
  const address = plainIp(raw);
  if (net.isIP(address) !== 6) return "";
  const groups = groupsOf(address);
  if (!groups) return "";
  const v4 = (high, low) => [high >> 8, high & 255, low >> 8, low & 255].join(".");
  const zero = (from, to) => groups.slice(from, to).every((group) => group === 0);
  if (zero(0, 5) && groups[5] === 0xffff) return v4(groups[6], groups[7]);
  if (zero(0, 6) && (groups[6] !== 0 || groups[7] > 1)) return v4(groups[6], groups[7]);
  if (zero(0, 4) && groups[4] === 0xffff && groups[5] === 0) return v4(groups[6], groups[7]);
  if (groups[0] === 0x2002) return v4(groups[1], groups[2]);
  if (groups[0] === 0x64 && groups[1] === 0xff9b && zero(2, 6)) return v4(groups[6], groups[7]);
  return "";
}

// The IPv4 addresses a Teredo address holds: its server's, and its client's with each bit
// turned over. [] for any other address.
function teredoIpv4(groups) {
  if (groups[0] !== 0x2001 || groups[1] !== 0) return [];
  const v4 = (high, low) => [high >> 8, high & 255, low >> 8, low & 255].join(".");
  return [v4(groups[2], groups[3]), v4(groups[6] ^ 0xffff, groups[7] ^ 0xffff)];
}

// Whether an address is in NAT64's local prefix, 64:ff9b:1::/48, where a network puts the
// IPv4 address in a way of its own choosing.
const localNat64 = (groups) => groups[0] === 0x64 && groups[1] === 0xff9b && groups[2] === 1;

// The IPv4 range an IPv6 range holds, in one of the forms heldIpv4 reads or in NAT64's
// local prefix, as [address, prefix], or null: ::ffff:185.137.215.0/120 holds
// 185.137.215.0/24, and ::ffff:0:0/96 every IPv4 address. A range of compatible addresses
// that holds :: and ::1 alone holds none.
function heldRange(groups, bits) {
  const v4 = (high, low) => [high >> 8, high & 255, low >> 8, low & 255].join(".");
  const zero = (from, to) => groups.slice(from, to).every((group) => group === 0);
  if (bits >= 96) {
    const prefix = bits - 96;
    const mapped = zero(0, 5) && groups[5] === 0xffff;
    const translated = zero(0, 4) && groups[4] === 0xffff && groups[5] === 0;
    const nat64 = groups[0] === 0x64 && groups[1] === 0xff9b && zero(2, 6);
    if (mapped || translated || nat64 || localNat64(groups)) return [v4(groups[6], groups[7]), prefix];
    if (zero(0, 6)) {
      const low = ((groups[6] << 16) | groups[7]) >>> 0;
      const size = 2 ** (32 - prefix);
      const first = low - (low % size);
      return first + size - 1 >= 2 ? [v4(groups[6], groups[7]), prefix] : null;
    }
  }
  if (groups[0] === 0x2002 && bits >= 16) return [v4(groups[1], groups[2]), Math.min(bits, 48) - 16];
  return null;
}

// Whether an IP address is on the public internet. What is no IP address is not.
function isPublicAddress(raw) {
  const address = plainIp(raw);
  const family = net.isIP(address);
  if (family === 4) return !blocked4.check(address, "ipv4");
  if (family !== 6) return false;
  const held = heldIpv4(address);
  if (held && !isPublicAddress(held)) return false;
  return !blocked6.check(address, "ipv6");
}

// Whether an IP address is this machine's own: "machine" for one it holds, "network" for one
// of the IPv6 network of one of its interfaces, else "". Such an address can be on the
// public internet by its range, and a site that knows it could have the kit ask a service
// of this machine, or the router of the user's own network. In IPv4 the address alone
// counts, as the rest of a server's range is other people's. An IPv6 address that holds an
// IPv4 one is judged by that one and by itself, as a 6to4 address of this machine holds the
// IPv4 address of another box. An address that leads in from outside, as a router's public
// one, cannot be told: MAKERSMCP_REFUSE_ADDRESSES is for those.
function ownIp(raw) {
  const address = plainIp(raw);
  const family = net.isIP(address);
  if (!family) return "";
  const { mine, networks } = machineNow();
  if (family === 4) return mine.check(address, "ipv4") ? "machine" : "";
  const held = heldIpv4(address);
  if ((held && mine.check(held, "ipv4")) || mine.check(address, "ipv6")) return "machine";
  return networks.check(address, "ipv6") ? "network" : "";
}

// This machine's own addresses (mine) and the IPv6 networks of them (networks), read again
// once a second has passed, as each judgement asks for them and a machine with many
// interfaces takes long to list them. A machine with many routes is read again only once a
// second has passed for each ROUTES_A_SECOND of them.
//
// os.networkInterfaces() leaves out interfaces that are down or have no link, and ranges
// routed to the machine itself. Linux takes connections to those too, so its own lists are
// read as well (kernelAddresses).
//
// A reading the system refuses, as where a service's RestrictAddressFamilies leaves out
// AF_NETLINK, leaves the last one in its place. With none it says why (interfacesUnread),
// and nothing is fetched: taken for a machine without addresses, each of its own would be
// asked for.
//
// The IPv6 network of an address is the prefix its interface gives it, /48 at the widest, as
// a wider one takes in other people's networks, and /64 at the narrowest, as DHCPv6 gives an
// address at /128 and the router of the same network is no less near.
const INTERFACES_WAIT = 1_000;
const ROUTES_A_SECOND = 20_000;
let machine = null;

// Linux's lists of this machine's addresses and routes, and how one is read, which a test
// puts another function in place of.
const KERNEL_FILES = {
  trieStats: "/proc/net/fib_triestat",
  trie: "/proc/net/fib_trie",
  inet6: "/proc/net/if_inet6",
  routeStats6: "/proc/net/rt6_stats",
  route6: "/proc/net/ipv6_route",
};
const kernel = { read: (file) => fs.readFileSync(file, "latin1") };

// The most routes the list of them is read with. The kernel counts from the first route again
// for each page of it, so the time grows with the square of their number: 7 ms for 2,000
// IPv6 routes, 2 s for 20,000. A machine of more, as a router, is read by its interfaces.
const KERNEL_ROUTES = 4_000;

// An IPv6 address as those lists write it, 32 hex digits, in the form a BlockList takes, or "".
function hexIpv6(hex) {
  if (!/^[0-9a-f]{32}$/i.test(hex)) return "";
  return hex.match(/.{4}/g).join(":");
}

// The text each of those files last gave. One that cannot be read, as where this process has
// as many files open as it may, is taken as it was last read; one never read as empty.
let kernelTexts = { read: null, texts: {} };

// The addresses Linux takes a connection to for one to this machine, as [address, prefix].
// In IPv4 the LOCAL entries of the tables local, main and default; in IPv6 every address of
// an interface and every local route of /48 or longer; and in `prefixes` each address of an
// interface with its network's prefix. A transparent proxy routes every address to the
// machine in a table of its own, which only the packets it marks go by, so other tables and
// shorter IPv6 routes are left out. Empty on any other system.
function kernelAddresses() {
  const found = { four: [], six: [], prefixes: [], routes: 0 };
  if (process.platform !== "linux") return found;
  if (kernelTexts.read !== kernel.read) kernelTexts = { read: kernel.read, texts: {} };
  const { texts } = kernelTexts;
  const text = (file) => {
    try {
      texts[file] = String(kernel.read(file));
    } catch {
      // As it was last read, or empty (kernelTexts).
    }
    return texts[file] || "";
  };
  // Each table with its count of prefixes: the routes the list has for it.
  const counts4 = [...text(KERNEL_FILES.trieStats).matchAll(/^\s*Prefixes:\s*(\d+)\s*$/gm)].map((m) => Number(m[1]));
  const routes4 = counts4.reduce((sum, n) => sum + n, 0);
  // Seven counts in hex, the fourth the routes.
  const counts6 = text(KERNEL_FILES.routeStats6).trim().split(/\s+/);
  const routes6 = /^[0-9a-f]+$/i.test(counts6[3] || "") ? parseInt(counts6[3], 16) : Infinity;
  found.routes = routes4 + (Number.isFinite(routes6) ? routes6 : 0);
  let local = false;
  let leaf = "";
  for (const line of counts4.length && routes4 <= KERNEL_ROUTES ? text(KERNEL_FILES.trie).split("\n") : []) {
    if (/^\S/.test(line)) {
      local = /^(?:Local|Main|Id 253):/.test(line);
      leaf = "";
      continue;
    }
    if (!local) continue;
    const key = /^\s*\|-- (\d{1,3}(?:\.\d{1,3}){3})\s*$/.exec(line);
    if (key) {
      leaf = key[1];
      continue;
    }
    if (/^\s*\+--/.test(line)) {
      leaf = "";
      continue;
    }
    const entry = /^\s*\/(\d{1,2}) \S+ (\S+)/.exec(line);
    if (entry && leaf && entry[2] === "LOCAL" && net.isIP(leaf) === 4 && Number(entry[1]) <= 32) found.four.push([leaf, Number(entry[1])]);
  }
  for (const line of text(KERNEL_FILES.inet6).split("\n")) {
    const [hex, , bits] = line.trim().split(/\s+/);
    const at = hexIpv6(hex || "");
    if (!at) continue;
    found.six.push([at, 128]);
    found.prefixes.push([at, parseInt(bits, 16)]);
  }
  for (const line of routes6 <= KERNEL_ROUTES ? text(KERNEL_FILES.route6).split("\n") : []) {
    const fields = line.trim().split(/\s+/);
    const at = hexIpv6(fields[0] || "");
    const prefix = parseInt(fields[1], 16);
    if (!at || !(prefix >= 48 && prefix <= 128) || !/^[0-9a-f]{8}$/i.test(fields[8] || "")) continue;
    if (parseInt(fields[8], 16) & 0x80000000) found.six.push([at, prefix]);
  }
  return found;
}

function machineNow() {
  const now = Date.now();
  const same = machine && machine.read === os.networkInterfaces && machine.kernel === kernel.read;
  if (same && now >= machine.at && now - machine.at < machine.wait) return machine;
  const read = os.networkInterfaces;
  let interfaces = {};
  try {
    interfaces = read.call(os);
  } catch (err) {
    const last = machine && machine.read === read && machine.kernel === kernel.read ? machine : null;
    const none = { mine: new net.BlockList(), networks: new net.BlockList(), unread: unreadWhy(err) };
    machine = last ? { ...last, at: now } : { at: now, read, kernel: kernel.read, wait: INTERFACES_WAIT, ...none };
    return machine;
  }
  const mine = new net.BlockList();
  const networks = new net.BlockList();
  // The network of an address on the public internet; one without a prefix is held alone.
  const network = (at, bits) => {
    if (isPublicAddress(at)) networks.addSubnet(at, Math.min(64, Math.max(48, bits || 128)), "ipv6");
  };
  for (const list of Object.values(interfaces || {})) {
    for (const one of list || []) {
      const at = plainIp(one && one.address);
      const kind = net.isIP(at);
      if (!kind) continue;
      mine.addAddress(at, kind === 4 ? "ipv4" : "ipv6");
      if (kind === 6) network(at, Number(String(one.cidr || "").split("/")[1]));
    }
  }
  const { four, six, prefixes, routes } = kernelAddresses();
  for (const [at, bits] of four) mine.addSubnet(at, bits, "ipv4");
  for (const [at, bits] of six) mine.addSubnet(at, bits, "ipv6");
  for (const [at, bits] of prefixes) network(at, bits);
  // wait: how long this reading is kept.
  machine = { at: now, read, kernel: kernel.read, wait: Math.max(INTERFACES_WAIT, (routes / ROUTES_A_SECOND) * 1_000), mine, networks };
  return machine;
}

// Why the interfaces could not be read, as { code, words }: the system's words for the
// error by its code, or its message cut to 200 characters.
function unreadWhy(err) {
  const number = err && Number.isInteger(err.errno) ? -Math.abs(err.errno) : 0;
  const known = number ? util.getSystemErrorMap().get(number) : null;
  if (known) return { code: known[0], words: `${known[1]} (${known[0]})` };
  return { code: "", words: String((err && err.message) || err).replace(/[\u0000-\u001f\u007f]+/g, " ").slice(0, 200) };
}

// Why this machine's network interfaces cannot be read, as { code, words }, or null.
const interfacesUnread = () => machineNow().unread || null;

// Where an IP address stands away from the address given: "" for one on the public internet
// that is not this machine's, else "not public", "machine" or "network". All three are
// refused there.
function standingOf(raw) {
  if (!isPublicAddress(raw)) return "not public";
  return ownIp(raw);
}

// The names taken for this machine without asking anybody: localhost and any under it.
const localName = (host) => /(^|\.)localhost$/i.test(host);

// The names a system looks up on its own networks, by multicast: one under .local, and one of
// a single label. Neither is on the public internet, so one the user did not give is refused
// by its form, and no question about it goes to the user's network.
const linkName = (host) => !net.isIP(host) && (/(^|\.)local$/i.test(host) || !host.includes("."));

// Whether a host has a label of broken punycode, as xn--a or xn--a-, which decodes to no name
// that is written back as that label. Versions of Node.js read such a host each its own way,
// so the kit reads it as none, whichever it runs on.
const brokenPunycode = (host) =>
  String(host)
    .split(".")
    .some((label) => {
      if (!/^xn--/i.test(label)) return false;
      const name = domainToUnicode(label);
      return !name || /^xn--/i.test(name) || domainToASCII(name) !== label.toLowerCase();
    });

// A web address as the URL parser reads it, or null for one it cannot read, a host of broken
// punycode among them.
function readUrl(raw) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return null;
  }
  return brokenPunycode(url.hostname) ? null : url;
}

// An address's host as it is judged: in small letters, without brackets and without its last
// dots, as 127.0.0.1.. is still 127.0.0.1. What is left is read once more as a host, so
// that 0x7f.1.. is the address it is.
function bare(url) {
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const plain = host.replace(/\.+$/, "");
  if (plain === host || net.isIP(plain)) return plain;
  try {
    const again = new URL(`http://${plain}/`).hostname;
    return net.isIP(again) === 4 ? again : plain;
  } catch {
    return plain;
  }
}

// This machine's loopback addresses in the order a connection to localhost tries them.
const LOOPBACK = ["::1", "127.0.0.1"];

// The addresses of this machine one of its own names stands for: localhost both, 127.0.0.1 and
// ::1 themselves, null for any other host. A name under localhost is none of them, as a
// router on this machine serves each such name as a site of its own.
function machineAddresses(host) {
  if (host === "localhost") return [...LOOPBACK];
  return host === "127.0.0.1" || host === "::1" ? [host] : null;
}

// The addresses of this machine two hosts both stand for, or null: localhost and 127.0.0.1
// share one, 127.0.0.1 and ::1 none, as they can be two programs on one port.
function sharedAddresses(one, two) {
  const mine = machineAddresses(one);
  const theirs = machineAddresses(two);
  const both = mine && theirs ? mine.filter((address) => theirs.includes(address)) : [];
  return both.length ? both : null;
}

// The port a web address is served on.
const portOf = (url) => url.port || (url.protocol === "https:" ? "443" : "80");

// Whether an address is written with http: or https:, read as the URL parser reads a scheme:
// in any case, tabs and line breaks taken out, controls and spaces before it left off.
const webScheme = (raw) => /^https?:/i.test(String(raw).replace(/[\t\n\r]/g, "").replace(/^[\u0000- ]+/, ""));

// The ports an address the user did not give may be on.
const WEB_PORTS = new Set(["80", "443"]);

// Whether two web addresses are on the same host and port: the same host, or two of this
// machine's own names that share an address (sharedAddresses). Any other name is another
// host though it leads to the same address, as many sites are served at one.
function sameHost(a, b) {
  if (portOf(a) !== portOf(b)) return false;
  const [one, two] = [bare(a), bare(b)];
  return one === two || Boolean(sharedAddresses(one, two));
}

const SETTING = "MAKERSMCP_REFUSE_ADDRESSES";

// The addresses the setting refuses: a comma list of IP addresses and ranges, as
// 185.137.215.163,10.0.0.0/8,fd00::/8. Missing or empty it refuses nothing more. One that
// does not parse stops the run, in words that name the setting.
//
// IPv4 and IPv6 entries are kept apart, else ::/0 would refuse every IPv4 address too. An
// IPv4 entry refuses its address in every IPv6 form that holds it, a Teredo address whose
// server or client it is, and all of NAT64's local prefix, which can stand for any address.
// An IPv6 entry written as a form of an IPv4 range refuses that range as well. One that
// holds every IPv4 address stops the run, as it would refuse every site.
//
// A connection to 0.0.0.0 goes to 127.0.0.1 and one to :: to ::1, so each is judged as the
// address it reaches as well.
//
// match(address) gives the address the list refuses for an IP address, or "".
function refusedAddresses(value = process.env[SETTING]) {
  const v4 = new net.BlockList();
  const v6 = new net.BlockList();
  // size: the entries; fours: those that refuse IPv4 addresses.
  let size = 0;
  let fours = 0;
  for (const item of String(value === undefined ? "" : value).split(",")) {
    const text = item.trim();
    if (!text) continue;
    const range = /^([^/\s]+)(?:\/(\d{1,3}))?$/.exec(text);
    const family = range ? net.isIP(range[1]) : 0;
    const prefix = range && range[2] !== undefined ? Number(range[2]) : family === 6 ? 128 : 32;
    const shown = JSON.stringify(text.length > 60 ? `${text.slice(0, 60)}...` : text);
    if (!family || range[1].includes("%") || prefix > (family === 6 ? 128 : 32)) {
      throw new Error(
        `${SETTING} holds ${shown}, which is neither an IP address nor a range such as 10.0.0.0/8, so nothing was read. ` +
          "Give IP addresses and ranges parted by commas, or leave it empty.",
      );
    }
    const held = family === 6 ? heldRange(groupsOf(range[1]) || [], prefix) : null;
    if (held && held[1] === 0) {
      throw new Error(
        `${SETTING} holds ${shown}, a range of every IPv4 address in an IPv6 form, which would refuse every site, so nothing was read. ` +
          "An IPv6 form of an IPv4 address is judged by that address: give the IPv4 addresses and ranges to refuse, or leave it empty.",
      );
    }
    if (family === 4) v4.addSubnet(range[1], prefix, "ipv4");
    else v6.addSubnet(range[1], prefix, "ipv6");
    if (held) v4.addSubnet(held[0], held[1], "ipv4");
    if (family === 4 || held) fours++;
    size++;
  }
  return {
    size,
    match(raw) {
      if (!size) return "";
      const address = plainIp(raw);
      const family = net.isIP(address);
      const four = (one) => (v4.check(one, "ipv4") ? one : one === "0.0.0.0" && v4.check("127.0.0.1", "ipv4") ? "127.0.0.1" : "");
      if (family === 4) return four(address);
      const groups = family === 6 ? groupsOf(address) : null;
      if (!groups) return "";
      for (const held of [heldIpv4(address), ...teredoIpv4(groups)]) if (held && four(held)) return four(held);
      if (v6.check(address, "ipv6") || (fours && localNat64(groups))) return address;
      if (groups.every((group) => group === 0) && v6.check("::1", "ipv6")) return "::1";
      return "";
    },
  };
}

// Why an address is not asked for, as said after "it" or "which".
const NOT_PUBLIC = "is not on the public internet";
const UNRESOLVED = "is on a host whose name could not be looked up";
// An http or https address the URL parser cannot read: where it leads cannot be judged.
const UNREADABLE = "is not an address easypresskit can read";
const onPort = (port) => `is on port ${port}, not 80 or 443`;
const atNotPublic = (address) => `is at ${address}, an address not on the public internet`;
const atRefused = (address) => `is at ${address}, an address ${SETTING} refuses`;
// One on the public internet that is this machine's own, or on its IPv6 network (ownIp).
const atMachine = (address) => `is at ${address}, an address of this machine`;
const atNetwork = (address) => `is at ${address}, on a network of this machine`;

// Why an address is refused away from the one given, by where it stands (standingOf).
const INSIDE = { machine: atMachine, network: atNetwork, "not public": atNotPublic };
const insideWhy = (address, standing) => INSIDE[standing](address);

// Behind a proxy in fake-ip mode, as Clash or sing-box run, every name answers in
// 198.18.0.0/15, which is not on the public internet.
const FAKE_IP = new net.BlockList();
FAKE_IP.addSubnet("198.18.0.0", 15, "ipv4");
function inFakeRange(raw) {
  const address = plainIp(raw);
  const v4 = net.isIP(address) === 6 ? heldIpv4(address) : address;
  return net.isIP(v4) === 4 && FAKE_IP.check(v4, "ipv4");
}

// Why a name whose addresses mix is refused, or "": one that answers with an address on the
// public internet and with one that is not, or is this machine's. It is refused wherever it
// is met, the address given included, as nobody can tell which of them a connection takes.
function mixedWhy(addresses) {
  const standings = addresses.map((address) => [plainIp(address), standingOf(address)]);
  const outside = standings.find(([, standing]) => !standing);
  const inside = standings.find(([, standing]) => standing);
  if (!outside || !inside) return "";
  const [at, standing] = inside;
  const fake = "one in the range a proxy in fake-ip mode gives every name, 198.18.0.0/15";
  const kinds = { network: "one on a network of this machine", machine: "one of this machine's", "not public": "one that is not" };
  const kind = standing === "not public" && inFakeRange(at) ? fake : kinds[standing];
  return `is on a host whose name answers with an address on the public internet, ${outside[0]}, and with ${kind}, ${at}`;
}

// Why a host found at these addresses is refused away from the address given, or "".
function awayWhy(addresses) {
  const mixed = mixedWhy(addresses);
  if (mixed) return mixed;
  for (const address of addresses) {
    const standing = standingOf(address);
    if (standing) return insideWhy(plainIp(address), standing);
  }
  return "";
}

// How long a name is looked up for, counted from when its lookup starts. A lookup runs on
// libuv's threads, on half of them at most, and one that nobody answers holds its thread as
// long as the system waits: so no more names are asked at once than are looked up, each
// waits its turn before its time starts, and easypresskit.js asks for 32 threads. What
// waits longer than its request may is given up there (fetch.js).
const LOOKUP_WAIT = 10_000;
const waiting = [];
let looking = 0;
const atOnce = () => Math.max(1, Math.floor((Math.min(1024, Math.max(1, Number(process.env.UV_THREADPOOL_SIZE) || 4)) + 1) / 2));

function nextLookups() {
  while (waiting.length && looking < atOnce()) {
    const { host, resolve } = waiting.shift();
    looking++;
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      resolve({ list: [] });
    }, LOOKUP_WAIT);
    new Promise((asked) => asked(dns.promises.lookup(host, { all: true, verbatim: true })))
      .then((list) => ({ list: list.map((record) => record.address) }))
      .catch(() => ({ list: [] }))
      .then((answer) => {
        looking--;
        clearTimeout(timer);
        if (!over) resolve(answer);
        nextLookups();
      });
  }
}

// A name's addresses, { list }, by the system's lookup in its turn: [] for one not found.
const lookUp = (host) => new Promise((resolve) => {
  waiting.push({ host, resolve });
  nextLookups();
});

// The rule for the addresses of one run, for the address given (null for none) and with the
// addresses refused (refusedAddresses).
//
// judge(raw) resolves to "" for an address that may be asked for, else to why not, to follow
// "it" or "which". What is no web address is not judged here.
//
// route(raw): { why, addresses }, the addresses a connection to it may go to. For another of
// this machine's names that is the host given they are those the two share.
//
// addressesFor(raw): the same addresses for a request of the kit's (dial.js); it fails for
// an address the rule refuses and for a name not found.
//
// found(host): the addresses a host is at, by the one lookup of the run.
function guardFor(givenRaw, { refused = refusedAddresses("") } = {}) {
  const given = givenRaw ? new URL(givenRaw) : null;
  const answers = new Map();
  const lookup = (host) => {
    if (!answers.has(host)) answers.set(host, lookUp(host));
    return answers.get(host);
  };
  const found = async (host) => {
    if (net.isIP(host)) return [host];
    if (localName(host)) return [...LOOPBACK];
    return (await lookup(host)).list;
  };
  // On the scheme, host and port of the address given; and https on the host and port of an http
  // address given, which is the same program. Not http where https was given.
  const givenHost = given ? bare(given) : "";
  const own = (url) =>
    Boolean(given) && sameHost(url, given) && [given.protocol, given.protocol === "http:" && "https:"].includes(url.protocol);
  // The rule for one address. resolve: whether the addresses are wanted, as for a connection;
  // without it the address given is looked up only to check its answers.
  async function rule(raw, resolve) {
    const url = readUrl(raw);
    if (!url) return { why: webScheme(raw) ? UNREADABLE : "", addresses: [] };
    if (!/^https?:$/.test(url.protocol)) return { why: "", addresses: [] };
    const mine = own(url);
    if (!mine && !WEB_PORTS.has(portOf(url))) return { why: onPort(portOf(url)), addresses: [] };
    const host = bare(url);
    if (!mine && (localName(host) || linkName(host))) return { why: NOT_PUBLIC, addresses: [] };
    // An IP address away from the address given is judged by itself.
    if (!mine && net.isIP(host)) {
      const standing = standingOf(host);
      if (standing) return { why: standing === "not public" ? NOT_PUBLIC : insideWhy(host, standing), addresses: [] };
    }
    // The address given at an IP address or a name of this machine's needs no lookup.
    const name = !net.isIP(host) && !localName(host);
    if (mine && !refused.size && !resolve && !name) return { why: "", addresses: [] };
    // Another of this machine's names that is the host given goes to the addresses the two share:
    // never from 127.0.0.1 to ::1, which can be another program on that port.
    const addresses = (mine && sharedAddresses(host, givenHost)) || (await found(host));
    if (!addresses.length) return { why: mine && !refused.size ? "" : UNRESOLVED, addresses: [] };
    // A name whose answers mix is refused wherever it is (mixedWhy).
    const away = mine ? (name ? mixedWhy(addresses) : "") : awayWhy(addresses);
    if (away) return { why: away, addresses: [] };
    for (const address of addresses) if (refused.match(address)) return { why: atRefused(refused.match(address)), addresses: [] };
    return { why: "", addresses: addresses.map(plainIp) };
  }
  const judge = async (raw) => (await rule(raw, false)).why;
  const route = (raw) => rule(raw, true);
  async function addressesFor(raw) {
    const { why, addresses } = await route(raw);
    if (!why && addresses.length) return addresses;
    throw Object.assign(new Error(`${String(raw).slice(0, 300)} ${why || UNRESOLVED}`), { code: why ? "ENOTPUBLIC" : "ENOTFOUND" });
  }
  return { given: given ? given.href : "", refused, judge, route, found, addressesFor };
}

// For the program, once its last words are written: a name the system still looks up holds
// the process, and process.exit() waits for it too, 10 s and more. So once all is written
// the process gives its place to a shell that ends with its exit code, which waits for no
// thread. That call ends Node.js by a signal where it fails, so the same shell is tried
// once before; where it cannot be started, as on Windows, before Node.js 22.15 or under
// Node.js's permission model, the process waits. No name still looked up, no shell. The
// pipe it wrote to is set back to blocking, as others may go on writing into it. As
// easyscreenshotkit has it (kit lessons 5.32).
const SHELL = "/bin/sh";
function endPastLookups(streams = [process.stdout, process.stderr]) {
  if (!looking || process.platform === "win32" || typeof process.execve !== "function") return;
  process.once("exit", (code) => {
    if (!looking) return;
    try {
      if (spawnSync(SHELL, ["-c", "exit 7"], { env: {}, stdio: "ignore", timeout: 2_000 }).status !== 7) return;
      for (const { _handle: handle } of streams) if (handle && handle.setBlocking) handle.setBlocking(true);
      process.execve(SHELL, ["sh", "-c", `exit ${code}`], {});
    } catch {
      // No program may be started: the process waits for the system.
    }
  });
  const timer = setInterval(() => {
    if (!looking) clearInterval(timer);
    else if (streams.every((stream) => !stream.writableLength)) process.exit();
  }, 50);
  timer.unref();
}

module.exports = {
  isPublicAddress, heldIpv4, ownIp, kernel, interfacesUnread, sameHost, refusedAddresses, guardFor, readUrl, awayWhy,
  endPastLookups, UNRESOLVED,
};
