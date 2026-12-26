"use strict";

// lib/fetch.js: what the check asks of the net and how much of an answer it takes, against
// a server of the tests' own.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { spawnSync } = require("node:child_process");
const { LIB, dir } = require("./helpers");
const { site, html, PUBLIC } = require("./site");
const { get, unready, NAME } = require(path.join(LIB, "fetch"));
const version = require(path.join(LIB, "version"));
const { guardFor, refusedAddresses } = require(path.join(LIB, "address"));

const PAGE = "http://lanternfish.example/press";
const ask = (url, options = {}) => get(url, { guard: guardFor(url), most: 1000, signal: AbortSignal.timeout(15_000), ...options });
const to = (address) => [302, { location: address }, ""];

test("one GET, by the kit's name, with nothing that says who asks or where from", async (t) => {
  const { asked } = await site(t, { "/press": html("words") });
  const answer = await ask(PAGE);
  assert.deepEqual([answer.status, answer.url, String(answer.body), answer.whole, answer.cut], [200, PAGE, "words", true, ""]);
  const [dialed, request] = asked;
  assert.deepEqual(dialed, { dialed: PUBLIC, port: 80, name: "lanternfish.example" });
  assert.equal(request.method, "GET");
  assert.deepEqual(Object.keys(request.headers).sort(), ["accept", "accept-encoding", "accept-language", "connection", "host",
    "user-agent"]);
  assert.equal(request.headers["user-agent"], NAME);
  assert.equal(NAME, `Mozilla/5.0 (compatible; easypresskit/${version}; +https://github.com/MakersMCP/easypresskit)`);
});

test("five redirects are followed and no sixth, each judged before it is asked for", async (t) => {
  const hop = (n) => (request, response) => response.writeHead(302, { location: n ? `/${n - 1}` : "/press" }).end();
  const { paths } = await site(t, { "/press": html("words"), "/0": hop(0), "/1": hop(1), "/2": hop(2), "/3": hop(3), "/4": hop(4),
    "/5": hop(5) });
  assert.equal((await ask("http://lanternfish.example/4")).url, PAGE);
  assert.equal(paths().length, 6);
  await assert.rejects(ask("http://lanternfish.example/5"), /^Error: more than 5 redirects$/);
});

test("a redirect is followed to no address inside, to no other port, to no other scheme and to none that holds a password",
  async (t) => {
  const routes = {
    "/inside": to("http://127.0.0.1/secret"),
    "/cloud": to("http://169.254.169.254/latest/meta-data/"),
    "/named": to("http://inner.example/secret"),
    "/port": to("http://other.example:8080/"),
    "/file": to("file:///etc/passwd"),
    "/user": to("http://ada:word@other.example/"),
    "/mixed": to("http://mixed.example/"),
    "/none": to("http://"),
  };
  const { asked, paths } = await site(t, routes,
    { names: { "inner.example": ["10.0.0.7"], "mixed.example": [PUBLIC, "192.168.1.1"] } });
  for (const [at, words] of [
    ["inside", /^led to an address that is not on the public internet$/],
    ["cloud", /^led to an address that is not on the public internet$/],
    ["named", /^led to an address that is at 10\.0\.0\.7, an address not on the public internet$/],
    ["port", /^led to an address that is on port 8080, not 80 or 443$/],
    ["file", /^led to an address that is no web address$/],
    ["user", /^led to an address that holds a user name or a password$/],
    ["mixed", /^led to an address that is on a host whose name answers with /],
    ["none", /^led to an address that is no web address$/],
  ]) {
    await assert.rejects(ask(`http://lanternfish.example/${at}`), (err) => err.refused === true && words.test(err.message), at);
  }
  assert.equal(paths().length, 8, "the first address of each was asked for and nothing more");
  assert.ok(asked.filter((one) => one.dialed).every((one) => one.dialed === PUBLIC));
});

test("what MAKERSMCP_REFUSE_ADDRESSES names is refused, the address given included", async (t) => {
  const { paths } = await site(t, { "/press": html("words") });
  const guard = guardFor(PAGE, { refused: refusedAddresses("93.184.216.0/24") });
  await assert.rejects(ask(PAGE, { guard }), (err) => err.refused && /MAKERSMCP_REFUSE_ADDRESSES/.test(err.message));
  assert.deepEqual(paths(), []);
});

test("the first bytes are taken, as many as asked for, and the connection is let go", { timeout: 60_000 }, async (t) => {
  let sent = 0;
  let closed = null;
  const endless = (request, response) => {
    response.writeHead(200, { "content-type": "text/plain" });
    const more = () => {
      while (!response.destroyed && response.write(Buffer.alloc(65_536, "a"))) sent += 65_536;
    };
    response.on("drain", more);
    closed = new Promise((resolve) => response.on("close", resolve));
    more();
  };
  await site(t, { "/endless": endless, "/exact": html("a".repeat(1000)) });
  const answer = await ask("http://lanternfish.example/endless");
  assert.deepEqual([answer.body.length, answer.whole, answer.cut], [1000, false, "size"]);
  await closed;
  assert.ok(sent < 50e6);
  const exact = await ask("http://lanternfish.example/exact");
  assert.deepEqual([exact.body.length, exact.whole, exact.cut], [1000, true, ""]);
});

test("a packed answer is counted as it unpacks, and one that breaks off gives what had come", { timeout: 60_000 }, async (t) => {
  const packed = (name, bytes) => [200, { "content-encoding": name }, bytes];
  const words = "a small light for bicycles ".repeat(30);
  const bomb = zlib.gzipSync(Buffer.alloc(100_000_000));
  await site(t, {
    "/gzip": packed("gzip", zlib.gzipSync(words)),
    "/deflate": packed("deflate", zlib.deflateSync(words)),
    "/br": packed("br", zlib.brotliCompressSync(words)),
    "/other": packed("zstd", "as it came"),
    "/bomb": packed("gzip", bomb),
    "/broken": packed("gzip", "no packed bytes at all"),
    "/short": (request, response) => {
      response.writeHead(200, { "content-length": 500 });
      response.write("the first words");
      setTimeout(() => response.destroy(), 50);
    },
  });
  const read = (name) => ask(`http://lanternfish.example/${name}`);
  for (const name of ["gzip", "deflate", "br"]) assert.equal(String((await read(name)).body), words, name);
  assert.equal(String((await read("other")).body), "as it came");
  const answer = await read("bomb");
  assert.deepEqual([answer.body.length, answer.cut], [1000, "size"]);
  assert.deepEqual([(await read("broken")).cut, (await read("broken")).body.length], ["host", 0]);
  const short = await read("short");
  assert.deepEqual([String(short.body), short.whole, short.cut], ["the first words", false, "host"]);
});

test("the time holds for a slow body, for a server that says nothing and for a name nobody answers for", { timeout: 60_000 },
  async (t) => {
  const slowly = (request, response) => {
    response.writeHead(200, { "content-type": "text/plain" });
    const timer = setInterval(() => response.write("a"), 20);
    response.on("close", () => clearInterval(timer));
  };
  await site(t, { "/slow": slowly, "/silent": () => {} }, { names: { "dead.example": "never", "gone.example": [] } });
  const within = async (url) => {
    const began = performance.now();
    const answer = await ask(url, { signal: AbortSignal.timeout(900) }).catch((err) => err);
    assert.ok(performance.now() - began < 9000, url);
    return answer;
  };
  const slow = await within("http://lanternfish.example/slow");
  assert.equal(slow.cut, "time");
  assert.ok(slow.body.length > 0);
  assert.match((await within("http://lanternfish.example/silent")).name, /^(?:Timeout|Abort)Error$/);
  assert.equal((await within("http://dead.example/")).name, "TimeoutError");
  const gone = await within("http://gone.example/");
  assert.deepEqual([gone.refused, gone.unfound], [true, true]);
});

test("a setting that does not parse, or interfaces that cannot be read, say so before anything is asked for", () => {
  assert.equal(unready(), "");
  const script = path.join(dir, "unready.js");
  const lib = JSON.stringify(path.join(LIB, "fetch"));
  fs.writeFileSync(script,
    `if (process.argv[2]) require("os").networkInterfaces = () => { throw Object.assign(new Error("no"), { code: "EACCES" }); };
console.log(require(${lib}).unready());`);
  const said = (setting, broken) =>
    spawnSync(process.execPath, [script, ...broken],
      { encoding: "utf8", env: { ...process.env, MAKERSMCP_REFUSE_ADDRESSES: setting } }).stdout;
  assert.match(said("lanternfish", []), /^MAKERSMCP_REFUSE_ADDRESSES holds "lanternfish", which is neither an IP address nor a range/);
  assert.match(said("", ["x"]), /^this machine's network interfaces could not be read: .*so it asks for none/);
});

// The system holds the process for a name it still looks up: a thread of the same pool that
// waits for a writer of a pipe stands in for it, as only such a thread holds process.exit().
test("a run ends with its own code though the system still looks up a name", { skip: process.platform === "win32", timeout: 60_000 },
  () => {
  const script = path.join(dir, "hangs.js");
  const pipe = path.join(dir, "pipe");
  assert.equal(spawnSync("mkfifo", [pipe]).status, 0);
  const lib = JSON.stringify(path.join(LIB, "address"));
  fs.writeFileSync(script, `const fs = require("node:fs");
require("node:dns").promises.lookup = () => fs.promises.open(${JSON.stringify(pipe)}, "r");
const { guardFor, endPastLookups } = require(${lib});
guardFor("http://lanternfish.example/").judge("http://other.example/a.zip");
setTimeout(() => { console.log("done"); process.exitCode = 3; if (process.argv[2]) endPastLookups(); }, 100);`);
  const run = (argv) => spawnSync(process.execPath, [script, ...argv], { encoding: "utf8", timeout: 12_000, killSignal: "SIGKILL" });
  const ended = run(["ends"]);
  assert.deepEqual([ended.status, ended.signal, ended.stdout], [3, null, "done\n"]);
  assert.equal(run([]).signal, "SIGKILL", "without it the process waits, so the test holds what it says");
});
