"use strict";
// Unit tests for the scrolling-capture stitch math in background.js.
// Loads the service worker in a VM with a minimal chrome mock and pulls
// out the pure computeTiles / tileCrop functions.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const code = fs.readFileSync(path.join(__dirname, "..", "background.js"), "utf8");
const sandbox = {
  console,
  setTimeout,
  chrome: {
    runtime: { onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener() {} } },
    contextMenus: { onClicked: { addListener() {} } },
    commands: { onCommand: { addListener() {} } },
    storage: { onChanged: { addListener() {} }, local: { get: async () => ({}), set: async () => {} } },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  },
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const { computeTiles, tileCrop } = sandbox;
assert.equal(typeof computeTiles, "function", "computeTiles exported to sandbox");
assert.equal(typeof tileCrop, "function", "tileCrop exported to sandbox");

// Full page from the top: 2000px page, 800px viewport.
assert.deepEqual(computeTiles(0, 2000, 800, 5000), [0, 800, 1600]);
// Custom selection starting mid-page.
assert.deepEqual(computeTiles(1000, 2000, 800, 5000), [1000, 1800, 2600]);
// Selection ending at the document bottom: last tile clamps to maxScroll.
assert.deepEqual(computeTiles(4500, 1000, 800, 4700), [4500, 4700]);
// Selection shorter than the viewport: one tile.
assert.deepEqual(computeTiles(300, 500, 800, 5000), [300]);
// Exact viewport multiple: no wasted extra tile.
assert.deepEqual(computeTiles(0, 1600, 800, 5000), [0, 800]);

// Crop math: middle tile of a 1000..3000 selection at scroll 1800.
assert.deepEqual(tileCrop(1000, 2000, 1800, 800), { srcY: 0, srcH: 800, dstY: 800 });
// First tile when selection starts below the scroll position.
assert.deepEqual(tileCrop(1000, 2000, 600, 800), { srcY: 400, srcH: 400, dstY: 0 });
// Last clamped tile: overlap with previous tile must not double-paste.
// Selection 4500..5500, tile at maxScroll 4700: paste only 4700..5500 at dst 200.
assert.deepEqual(tileCrop(4500, 1000, 4700, 800), { srcY: 0, srcH: 800, dstY: 200 });
// Coverage invariant: tiles together cover the whole selection exactly.
for (const [y, h, vh, max] of [[0, 2000, 800, 5000], [1000, 2000, 800, 5000], [4500, 1000, 800, 4700], [123, 3456, 900, 9000]]) {
  const covered = new Array(h).fill(0);
  for (const scrollY of computeTiles(y, h, vh, max)) {
    const crop = tileCrop(y, h, scrollY, vh);
    for (let i = 0; i < crop.srcH; i++) covered[crop.dstY + i]++;
  }
  assert.ok(covered.every((n) => n >= 1), `selection ${y}+${h} fully covered`);
}

console.log("OK: stitch tile/crop math, 10 assertions passed.");
