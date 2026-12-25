"use strict";

// How the kit connects to a host: to the addresses the rule took for it (address.js) and to
// no other. A host with more than one address is connected to with each attempt left to go
// on until it connects or fails: one attempt an address, the two families taking turns, the
// next started 250 ms after the one before, or at once where every one before it has
// failed. The first to connect is taken and the others are ended. Node's own connection to
// several addresses ends every attempt but the last after 250 ms, so a site far away whose
// name has an IPv6 address this machine has no route to could not be reached.
//
// As easybrandkit and launch-film have it.

const net = require("node:net");
const tls = require("node:tls");

// Where each connection to one address is made, the one place that makes one. `name` is the
// host it is for. Tests put their own servers in place of the addresses here.
const wire = { dial: (address, port) => net.connect({ host: address, port, autoSelectFamily: false, noDelay: true }) };

// How long an attempt is waited for before the next one starts, as RFC 8305 has it.
const ATTEMPT_DELAY = 250;

// The addresses in the order they are tried: the first one's family first, then the two in
// turn, each in the order it was found in.
function inTurns(addresses) {
  const list = addresses.map((address) => String(address).replace(/^\[|\]$/g, "")).filter((address) => net.isIP(address));
  if (!list.length) return [];
  const first = list.filter((address) => net.isIP(address) === net.isIP(list[0]));
  const other = list.filter((address) => net.isIP(address) !== net.isIP(list[0]));
  const order = [];
  for (let i = 0; i < Math.max(first.length, other.length); i++) {
    if (i < first.length) order.push(first[i]);
    if (i < other.length) order.push(other[i]);
  }
  return order;
}

// A connection to `port` at one of `addresses`, those the rule took for `name`: resolves to
// the socket that connected first. An aborted signal ends the attempts under way and fails
// with its reason. Fails once every attempt has, with the error of the first address tried,
// or with ENOTFOUND for no address at all. hold(socket) is given each socket as it is made.
function dialFirst(addresses, port, { name = "", hold = (socket) => socket, signal = null } = {}) {
  return new Promise((resolve, reject) => {
    const order = inTurns(addresses);
    if (!order.length) {
      return reject(Object.assign(new Error(`${name || "the host"} was not found`), { code: "ENOTFOUND", hostname: name }));
    }
    const sockets = [];
    const errors = [];
    let started = 0;
    let failed = 0;
    let done = false;
    let timer = null;
    const finish = (err, socket) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", aborted);
      for (const one of sockets) if (one !== socket) one.destroy();
      if (err) reject(err);
      else resolve(socket);
    };
    function aborted() {
      finish(signal.reason || Object.assign(new Error("The connection was given up"), { name: "AbortError", code: "ABORT_ERR" }));
    }
    const start = () => {
      clearTimeout(timer);
      if (done || started >= order.length) return;
      const at = started++;
      let socket;
      try {
        socket = hold(wire.dial(order[at], port, name || order[at]));
      } catch (err) {
        return lost(at, err);
      }
      sockets.push(socket);
      // Each attempt ends once: it connects, fails, or is closed.
      let over = false;
      const end = (err) => {
        if (over) return;
        over = true;
        socket.removeListener("close", closed);
        lost(at, err);
      };
      const early = `The connection to ${order[at]} was closed before it was made`;
      const closed = () => end(Object.assign(new Error(early), { code: "ECONNABORTED" }));
      socket.on("error", () => {});
      socket.once("error", end);
      socket.once("close", closed);
      socket.once("connect", () => {
        if (over) return;
        over = true;
        socket.removeListener("error", end);
        socket.removeListener("close", closed);
        finish(null, socket);
      });
      if (started < order.length) timer = setTimeout(start, ATTEMPT_DELAY);
    };
    // An attempt that failed: the next one starts at once where no other is under way.
    function lost(at, err) {
      if (done) return;
      errors[at] = err;
      failed++;
      if (failed === order.length) return finish(errors[0] || err);
      if (failed === started) start();
    }
    if (signal) {
      if (signal.aborted) return aborted();
      signal.addEventListener("abort", aborted);
    }
    start();
  });
}

// The options of a request to `url` that connect it to one of the addresses addressesOf()
// resolves to. It is given no agent: Node's global one sends a request through the proxy
// HTTP_PROXY or HTTPS_PROXY names once NODE_USE_ENV_PROXY is set, and that proxy looks the
// name up again for itself. Over https, TLS starts on the connection for the url's host.
function judgedRequest(url, addressesOf, { signal = null } = {}) {
  const secure = url.protocol === "https:";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const port = Number(url.port || (secure ? 443 : 80));
  return {
    port,
    defaultPort: secure ? 443 : 80,
    createConnection: (options, made) => {
      Promise.resolve()
        .then(addressesOf)
        .then((addresses) => dialFirst(addresses, port, { name: host, signal }))
        .then(
          (socket) => made(null, secure ? tls.connect({ socket, host, ...(net.isIP(host) ? {} : { servername: host }) }) : socket),
          (err) => made(err),
        );
    },
  };
}

module.exports = { wire, dialFirst, judgedRequest, ATTEMPT_DELAY };
