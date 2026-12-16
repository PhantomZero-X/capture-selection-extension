"use strict";
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

const required = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...manifest.content_scripts.flatMap((entry) => entry.js),
  ...Object.values(manifest.icons),
  "popup.css",
  "popup.js",
  "README.md",
];

let failed = false;
if (manifest.manifest_version !== 3) {
  console.error("manifest_version must be 3");
  failed = true;
}
for (const file of required) {
  if (!fs.existsSync(path.join(root, file))) {
    console.error(`Missing file referenced by manifest/project: ${file}`);
    failed = true;
  }
}
for (const [size, file] of Object.entries(manifest.icons)) {
  const buf = fs.readFileSync(path.join(root, file));
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width !== Number(size) || height !== Number(size)) {
    console.error(`Icon ${file} is ${width}x${height}, expected ${size}x${size}`);
    failed = true;
  }
}
if (failed) process.exit(1);
console.log(`OK: manifest v${manifest.version}, ${required.length} required files present, icons sized correctly.`);
