"use strict";

// The careful fetch of the check: a GET and nothing else, to the public internet alone but for
// the address given, whose name may lead into the user's own network (address.js). It connects
// only to an address that rule took (dial.js), and each hop of a redirect is judged before it
// is asked for. It sends no cookie, no user name and no word of where it comes from, and says
// by its name what it is and where to read of it.
//
// It takes the first bytes of an answer, as many as it was told, and lets the connection
// go: of a file the check looks at the head alone. What a host sends packed is counted as
// it unpacks, so a small answer that unpacks to gigabytes is let go of there too.
//
// After launch-film's web.js. Other than there the caller's time counts while a name is
// looked up as well: twenty dead names on a page held a check for 131 s.

const http = require("node:http");
const https = require("node:https");
const zlib = require("node:zlib");
const { refusedAddresses, interfacesUnread, readUrl, UNRESOLVED } = require("./address");
const { judgedRequest } = require("./dial");
const version = require("./version");

const NAME = `Mozilla/5.0 (compatible; easypresskit/${version}; +https://github.com/MakersMCP/easypresskit)`;
const ASKED = { "user-agent": NAME, accept: "*/*", "accept-language": "en;q=0.8,*;q=0.5", "accept-encoding": "gzip, deflate, br" };

const FOLLOWED = 5;
const MOVES = new Set([301, 302, 303, 307, 308]);

// Why nothing can be fetched here, or "": a MAKERSMCP_REFUSE_ADDRESSES that does not parse,
// or a system that does not let a program read this machine's network interfaces, without
// which its own addresses cannot be told from those on the public internet.
function unready() {
  try {
    refusedAddresses();
  } catch (err) {
    return err.message;
  }
  const unread = interfacesUnread();
  if (!unread) return "";
  return (
    `this machine's network interfaces could not be read: ${unread.words}. Without them easypresskit cannot tell this ` +
    "machine's own addresses from those on the public internet, so it asks for none: run it where the system lets a program " +
    "read them; on Linux, a service needs AF_NETLINK among its RestrictAddressFamilies"
  );
}

// A request the rule did not let go. `why` follows "it": "is not on the public internet",
// with "led to an address that" before it where a redirect led there. `asked` where its host
// was asked and answered with that redirect.
const refused = (why, hop) =>
  Object.assign(new Error(hop ? `led to an address that ${why}` : why), { refused: true, unfound: why === UNRESOLVED, asked: hop > 0 });

const givenUp = (signal) => signal.reason || Object.assign(new Error("given up"), { name: "AbortError" });

// What `promise` gives, or the signal's reason as soon as it is aborted.
function inTime(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const end = () => reject(givenUp(signal));
    if (signal.aborted) return end();
    signal.addEventListener("abort", end, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", end));
  });
}

function answerOf(url, { headers, signal, addressesOf }) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const options = { method: "GET", headers, signal, ...judgedRequest(url, addressesOf, { signal }) };
    const request = client.request(url, options, resolve);
    request.on("error", reject);
    request.end();
  });
}

// Part of a packed answer unpacks as far as it goes.
const PART = { flush: zlib.constants.Z_SYNC_FLUSH, finishFlush: zlib.constants.Z_SYNC_FLUSH };
const PART_BR = { flush: zlib.constants.BROTLI_OPERATION_FLUSH, finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH };
const UNPACK = new Map([
  ["gzip", () => zlib.createGunzip(PART)], ["x-gzip", () => zlib.createGunzip(PART)], ["deflate", () => zlib.createInflate(PART)],
  ["br", () => zlib.createBrotliDecompress(PART_BR)],
]);

// The answer's bytes as they are read, unpacked where one of the three packings above was
// used and as they came where it was another.
function unpacked(answer) {
  const packings = String(answer.headers["content-encoding"] || "").toLowerCase().split(",").map((one) => one.trim());
  const used = packings.filter((one) => one && one !== "identity");
  if (used.length > 3 || !used.every((one) => UNPACK.has(one))) return answer;
  return used.reverse().reduce((from, one) => {
    const to = UNPACK.get(one)();
    from.on("error", (err) => to.destroy(err));
    return from.pipe(to);
  }, answer);
}

// { body, whole, cut }: the first `most` bytes; `cut` says why it is not the whole answer:
// "size", "time" for the caller's signal, "host" where the connection broke or what came
// did not unpack. What had come until then is given all the same.
async function bodyOf(answer, { most, signal }) {
  const chunks = [];
  let size = 0;
  let cut = "";
  const stream = unpacked(answer);
  try {
    for await (const chunk of stream) {
      chunks.push(chunk);
      size += chunk.length;
      if (size > most) {
        cut = "size";
        break;
      }
    }
  } catch {
    cut = signal && signal.aborted ? "time" : "host";
  } finally {
    answer.destroy();
    stream.destroy();
  }
  return { body: Buffer.concat(chunks).subarray(0, most), whole: !cut, cut };
}

// A GET of `raw`: { status, url, headers, body, whole, cut }, `url` being where its
// redirects led. `guard` is the run's rule (address.js guardFor), `most` the bytes that
// are taken, and `signal` gives up all of it, the look for a name, the redirects and the
// body. An address the rule refuses fails it with refused: true, with unfound: true where its
// name was not found and with asked: true where a redirect led to it; one that does not answer with the system's error, or the
// signal's.
async function get(raw, { guard, signal = null, most, headers = {} }) {
  let url = readUrl(raw);
  for (let hop = 0; ; hop++) {
    if (!url || !/^https?:$/.test(url.protocol)) throw refused("is no web address", hop);
    // Node would send them as the answer to a question for a password nobody asked.
    if (url.username || url.password) throw refused("holds a user name or a password", hop);
    const at = url.href;
    const why = await inTime(guard.judge(at), signal);
    if (why) throw refused(why, hop);
    const answer = await answerOf(url, {
      headers: { ...ASKED, ...headers },
      signal,
      addressesOf: () => guard.addressesFor(at),
    }).catch((err) => {
      // The address given at a name nobody knows, which the rule lets go.
      throw err.code === "ENOTFOUND" ? refused(UNRESOLVED, hop) : err;
    });
    const to = MOVES.has(answer.statusCode) ? answer.headers.location : undefined;
    if (to === undefined) {
      const { statusCode: status, headers: said } = answer;
      return { status, url: at, headers: said, ...(await bodyOf(answer, { most, signal })) };
    }
    answer.destroy();
    if (hop >= FOLLOWED) throw new Error(`more than ${FOLLOWED} redirects`);
    url = URL.canParse(to, url) ? readUrl(new URL(to, url).href) : null;
  }
}

module.exports = { get, unready, NAME, FOLLOWED };
