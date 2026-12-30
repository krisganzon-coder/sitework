(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SiteworkGeo = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), EP = E2 / (1 - E2), K0 = 0.9996, R = Math.PI / 180;
  function norm(angle) { return ((angle % 360) + 360) % 360; }
  function dms(value) {
    const sign = value < 0 ? "-" : "";
    const absolute = Math.abs(value);
    let degrees = Math.floor(absolute), minutes = Math.floor((absolute - degrees) * 60);
    let seconds = ((absolute - degrees) * 60 - minutes) * 60;
    if (seconds >= 59.995) { seconds = 0; minutes++; }
    if (minutes >= 60) { minutes = 0; degrees++; }
    return sign + degrees + "°" + String(minutes).padStart(2, "0") + "′" + seconds.toFixed(2).padStart(5, "0") + "″";
  }
  function meridionalArc(phi) {
    return A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * phi
      - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * phi)
      + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * phi)
      - (35 * E2 ** 3 / 3072) * Math.sin(6 * phi));
  }
  function toUTM(latitude, longitude) {
    const zone = Math.floor((longitude + 180) / 6) + 1, central = ((zone - 1) * 6 - 180 + 3) * R;
    const phi = latitude * R, sin = Math.sin(phi), cos = Math.cos(phi), t = Math.tan(phi) ** 2;
    const c = EP * cos ** 2, a = (longitude * R - central) * cos, n = A / Math.sqrt(1 - E2 * sin ** 2);
    const x = K0 * n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t ** 2 + 72 * c - 58 * EP) * a ** 5 / 120) + 500000;
    let y = K0 * (meridionalArc(phi) + n * Math.tan(phi) * (a ** 2 / 2
      + (5 - t + 9 * c + 4 * c ** 2) * a ** 4 / 24
      + (61 - 58 * t + t ** 2 + 600 * c - 330 * EP) * a ** 6 / 720));
    if (latitude < 0) y += 10000000;
    return { z: zone, x, y, h: latitude < 0 ? "S" : "N" };
  }
  function fromUTM(easting, northing, zone, hemisphere) {
    const x = easting - 500000, y = northing - (hemisphere === "S" ? 10000000 : 0);
    const m = y / K0, mu = m / (A * (1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256));
    const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
    const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
      + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
      + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const sin = Math.sin(p1), cos = Math.cos(p1), c = EP * cos ** 2, t = Math.tan(p1) ** 2;
    const n = A / Math.sqrt(1 - E2 * sin ** 2), radius = A * (1 - E2) / Math.pow(1 - E2 * sin ** 2, 1.5), d = x / (n * K0);
    const lat = p1 - (n * Math.tan(p1) / radius) * (d ** 2 / 2
      - (5 + 3 * t + 10 * c - 4 * c ** 2 - 9 * EP) * d ** 4 / 24
      + (61 + 90 * t + 298 * c + 45 * t ** 2 - 252 * EP - 3 * c ** 2) * d ** 6 / 720);
    const lon = ((zone - 1) * 6 - 180 + 3) * R + (d - (1 + 2 * t + c) * d ** 3 / 6
      + (5 - 2 * c + 28 * t - 3 * c ** 2 + 8 * EP + 24 * t ** 2) * d ** 5 / 120) / cos;
    return { lat: lat / R, lon: lon / R };
  }
  return { dms, norm, toUTM, fromUTM };
});
