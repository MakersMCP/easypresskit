"use strict";

// A site of the tests' own on 127.0.0.1, and the way to it by made-up names: the DNS and
// the one place that connects (lib/dial.js, wire) are put in place of the real ones, so
// that no test asks anything of the net and each name is judged as a public one is.

const dns = require("node:dns");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { LIB } = require("./helpers");
const { wire } = require(path.join(LIB, "dial"));

// An address on the public internet, where every made-up name is found unless a test says
// another one. Nothing is ever sent to it.
const PUBLIC = "93.184.216.34";
const LOOPBACK = { lo: [{ address: "127.0.0.1", family: "IPv4", internal: true, cidr: "127.0.0.1/8" }] };

// `routes` is a Map or an object from "host/path" or "/path" to what answers: a function of
// (request, response), or [status, headers, body]. Each request is kept in `asked` as
// "host/path". `names` is where a name is found, as { "inner.example": ["10.0.0.1"] };
// "never" for one that gives no answer.
async function site(t, routes, { names = {}, parts = true } = {}) {
  const asked = [];
  const server = http.createServer((request, response) => {
    const at = request.url.split("?")[0];
    asked.push({ at: `${request.headers.host}${request.url}`, method: request.method, headers: request.headers });
    const answer = routes[`${request.headers.host}${at}`] || routes[at];
    if (!answer) return response.writeHead(404, { "content-type": "text/html" }).end("<!doctype html><p>gone");
    if (typeof answer === "function") return answer(request, response);
    send(request, response, answer, parts);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  // The names that never answer: ended with the test, as the lookups under way are counted
  // for the whole process.
  const never = new Set();
  let over = false;
  const notFound = () => Object.assign(new Error("not found"), { code: "ENOTFOUND" });
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    over = true;
    for (const end of never) end(notFound());
    await new Promise(setImmediate);
  });
  const { port } = server.address();
  t.mock.method(os, "networkInterfaces", () => LOOPBACK);
  t.mock.method(dns.promises, "lookup", async (host) => {
    const found = names[host] || [PUBLIC];
    if (found === "never" && !over) return new Promise((resolve, reject) => never.add(reject));
    if (over || !found.length) throw notFound();
    return found.map((address) => ({ address, family: net.isIP(address) }));
  });
  t.mock.method(wire, "dial", (address, at, name) => {
    asked.push({ dialed: address, port: at, name });
    return net.connect({ host: "127.0.0.1", port });
  });
  return { asked, port, paths: () => asked.filter((one) => one.at).map((one) => one.at) };
}

// An answer as a server gives it that gives parts of a file where they are asked for.
function send(request, response, [status, headers, body], parts) {
  const bytes = Buffer.from(body);
  const range = parts && status === 200 && /^bytes=(\d+)-(\d+)$/.exec(request.headers.range || "");
  if (!range) return response.writeHead(status, { "content-length": bytes.length, ...headers }).end(bytes);
  const from = Number(range[1]);
  const part = bytes.subarray(from, Number(range[2]) + 1);
  response.writeHead(206, { ...headers, "content-length": part.length,
    "content-range": `bytes ${from}-${from + part.length - 1}/${bytes.length}` });
  response.end(part);
}

const HTML = { "content-type": "text/html; charset=utf-8" };
const html = (body) => [200, HTML, body];
const file = (body, type = "application/octet-stream") => [200, { "content-type": type }, body];

module.exports = { site, html, file, HTML, PUBLIC };
