const assert = require("assert");
const { parseDuration: p } = require(process.cwd() + "/duration.js");
assert.strictEqual(p("1h30m"), 5400);
assert.strictEqual(p("45s"), 45);
assert.strictEqual(p("2h"), 7200);
assert.strictEqual(p("1h2m3s"), 3723);
assert.strictEqual(p("90m"), 5400);
assert.strictEqual(p("0s"), 0);
for (const bad of ["", "1x", "1m1h", "1h 2m", "h", "1h1h", "-1h", "1.5h", "abc"])
  assert.throws(() => p(bad), Error, bad);
console.log("ok");
