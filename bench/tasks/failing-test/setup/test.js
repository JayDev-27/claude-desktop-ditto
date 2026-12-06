const assert = require("assert");
const slugify = require("./slugify");
assert.strictEqual(slugify("Hello World"), "hello-world");
assert.strictEqual(slugify("  Many   spaces here "), "many-spaces-here");
assert.strictEqual(slugify("Crème Brûlée!"), "creme-brulee");
assert.strictEqual(slugify("C++ & Rust: 2026 edition"), "c-rust-2026-edition");
assert.strictEqual(slugify("---already--slugged---"), "already-slugged");
console.log("all tests passed");
