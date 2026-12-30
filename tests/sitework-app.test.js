const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { Script } = require("node:vm");

test("application script parses without declaration conflicts", () => {
  const source = readFileSync(
    path.join(__dirname, "../public/scripts/sitework-app.js"),
    "utf8"
  );
  assert.doesNotThrow(() => new Script(source));
});
