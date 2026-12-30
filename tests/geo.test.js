const test = require("node:test");
const assert = require("node:assert/strict");
const { dms, norm, toUTM, fromUTM } = require("../public/scripts/geo.js");

test("normalizes bearings into [0, 360)", () => {
  assert.equal(norm(370), 10);
  assert.equal(norm(-10), 350);
  assert.equal(norm(720), 0);
});

test("formats degrees, minutes and seconds with carry handling", () => {
  assert.equal(dms(12.5), "12°30′00.00″");
  assert.equal(dms(-0.25), "-0°15′00.00″");
  assert.equal(dms(12 + 59 / 60 + 59.999 / 3600), "13°00′00.00″");
});

test("converts Manila coordinates to UTM zone 51N and back", () => {
  const point = toUTM(14.5995, 120.9842);
  assert.equal(point.z, 51);
  assert.equal(point.h, "N");
  const restored = fromUTM(point.x, point.y, point.z, point.h);
  assert.ok(Math.abs(restored.lat - 14.5995) < 1e-6);
  assert.ok(Math.abs(restored.lon - 120.9842) < 1e-6);
});

test("round-trips southern hemisphere UTM coordinates", () => {
  const point = toUTM(-33.8688, 151.2093);
  assert.equal(point.h, "S");
  const restored = fromUTM(point.x, point.y, point.z, point.h);
  assert.ok(Math.abs(restored.lat + 33.8688) < 1e-6);
  assert.ok(Math.abs(restored.lon - 151.2093) < 1e-6);
});
