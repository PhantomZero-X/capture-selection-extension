"use strict";
// Unit-tests the search-result normalizers in background.js by loading it
// in a VM with a stubbed chrome API, then calling the pure functions.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert");

const code = fs.readFileSync(path.join(__dirname, "..", "background.js"), "utf8");
const noop = () => {};
const chrome = {
  storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener: noop } },
  action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  contextMenus: { removeAll: async () => {}, create: noop, onClicked: { addListener: noop } },
  commands: { onCommand: { addListener: noop } },
  runtime: { onInstalled: { addListener: noop }, onStartup: { addListener: noop }, onMessage: { addListener: noop } },
  tabs: { query: async () => [], sendMessage: async () => {}, captureVisibleTab: async () => "" },
  scripting: { executeScript: async () => [{}] },
};
const context = vm.createContext({ chrome, console, fetch, setTimeout, clearTimeout, btoa, OffscreenCanvas: class {}, createImageBitmap: async () => ({}) });
vm.runInContext(`${code}\n;globalThis.__t = { normalizeGoogle, normalizeDdg, normalizeWiki };`, context);
const { normalizeGoogle, normalizeDdg, normalizeWiki } = context.__t;

let n = 0;
// JSON round-trip: VM-realm objects fail deepStrictEqual on prototypes.
const eq = (actual, expected, label) => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, label);
  n++;
};

// Google Custom Search shape
eq(normalizeGoogle({ items: [
  { title: "Example", link: "https://example.com", snippet: "Hi", displayLink: "example.com" },
  { title: "No link" },
] }), [{ title: "Example", snippet: "Hi", url: "https://example.com", source: "example.com" }], "google");
eq(normalizeGoogle({}), [], "google empty");

// DuckDuckGo instant answers: abstract + flat and nested related topics
const ddg = normalizeDdg({
  Heading: "Photosynthesis",
  AbstractText: "Plants convert light.",
  AbstractURL: "https://en.wikipedia.org/wiki/Photosynthesis",
  AbstractSource: "Wikipedia",
  RelatedTopics: [
    { FirstURL: "https://duckduckgo.com/Chlorophyll", Text: "Chlorophyll - The green pigment" },
    { Topics: [{ FirstURL: "https://duckduckgo.com/Calvin_cycle", Text: "Calvin cycle - Carbon fixation" }] },
    { Text: "no url, dropped" },
  ],
}, "photosynthesis");
eq(ddg.length, 3, "ddg count");
eq(ddg[0].source, "Wikipedia", "ddg abstract source");
eq(ddg[1], { title: "Chlorophyll", snippet: "The green pigment", url: "https://duckduckgo.com/Chlorophyll", source: "DuckDuckGo" }, "ddg topic split");
eq(ddg[2].title, "Calvin cycle", "ddg nested topic");
eq(normalizeDdg({}, "x"), [], "ddg empty");

// Wikipedia opensearch tuple shape
eq(normalizeWiki(["q", ["A", "B"], ["desc a", ""], ["https://en.wikipedia.org/wiki/A", "https://en.wikipedia.org/wiki/B"]]),
  [
    { title: "A", snippet: "desc a", url: "https://en.wikipedia.org/wiki/A", source: "Wikipedia" },
    { title: "B", snippet: "", url: "https://en.wikipedia.org/wiki/B", source: "Wikipedia" },
  ], "wiki");
eq(normalizeWiki(null), [], "wiki null");

console.log(`OK: search normalizers, ${n} assertions passed.`);
