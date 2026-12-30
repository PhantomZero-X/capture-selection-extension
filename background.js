"use strict";

const STORAGE_KEY = "captures";
const MAX_CAPTURES = 200;
const RESTRICTED = /^(chrome|chrome-extension|edge|about|devtools|view-source):/i;
const MAX_OUTPUT_PX = 16000; // canvas safety cap, device pixels per side
const CAPTURE_INTERVAL_MS = 600; // captureVisibleTab quota is 2 calls/second

// Scroll positions (CSS px) needed to cover a page-space selection of
// height selH starting at selY, one viewport (vh) at a time.
function computeTiles(selY, selH, vh, maxScroll) {
  const tiles = [];
  let y = Math.min(selY, maxScroll);
  for (;;) {
    tiles.push(y);
    if (y + vh >= selY + selH) break;
    const next = Math.min(y + vh, maxScroll);
    if (next <= y) break;
    y = next;
  }
  return tiles;
}

// Intersection of one tile (scrolled to scrollY) with the selection,
// in CSS px: crop srcY/srcH from the screenshot, paste at dstY.
function tileCrop(selY, selH, scrollY, vh) {
  const top = Math.max(selY, scrollY);
  const bottom = Math.min(selY + selH, scrollY + vh);
  return { srcY: top - scrollY, srcH: bottom - top, dstY: top - selY };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getCaptures() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
}

async function saveCapture(capture) {
  const captures = await getCaptures();
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    createdAt: new Date().toISOString(),
    ...capture,
  };
  captures.unshift(entry);
  await chrome.storage.local.set({ [STORAGE_KEY]: captures.slice(0, MAX_CAPTURES) });
  await updateBadge();
  return entry;
}

async function updateBadge() {
  const captures = await getCaptures();
  await chrome.action.setBadgeText({ text: captures.length ? String(Math.min(captures.length, 999)) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#6d28d9" });
}

function assertCapturable(tab) {
  if (!tab || !tab.id) throw new Error("No active tab found.");
  if (tab.url && RESTRICTED.test(tab.url)) {
    throw new Error("Chrome blocks extensions on this page. Open a normal website and try again.");
  }
}

async function sendToTab(tab, message) {
  assertCapturable(tab);
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch (_) {
    // Tab was open before install, or the content script is missing. Inject and retry once.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    return chrome.tabs.sendMessage(tab.id, message);
  }
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  assertCapturable(tab);
  return tab;
}

async function startAreaCapture(tab) {
  const target = tab || (await activeTab());
  await sendToTab(target, { type: "START_AREA_CAPTURE" });
  return { ok: true };
}

async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${blob.type || "image/png"};base64,${btoa(binary)}`;
}

async function cropImage(dataUrl, rect, dpr) {
  const blob = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(blob);
  const scale = dpr || 1;
  const sx = Math.max(0, Math.round(rect.x * scale));
  const sy = Math.max(0, Math.round(rect.y * scale));
  const sw = Math.min(bitmap.width - sx, Math.round(rect.width * scale));
  const sh = Math.min(bitmap.height - sy, Math.round(rect.height * scale));
  if (sw < 1 || sh < 1) throw new Error("Selected area is too small.");

  const canvas = new OffscreenCanvas(sw, sh);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  bitmap.close();
  const cropped = await canvas.convertToBlob({ type: "image/png" });
  return { dataUrl: await blobToDataUrl(cropped), width: sw, height: sh };
}

async function captureArea(tab, rect, dpr) {
  assertCapturable(tab);
  const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  const image = await cropImage(shot, rect, dpr);
  const entry = await saveCapture({
    type: "image",
    dataUrl: image.dataUrl,
    width: image.width,
    height: image.height,
    url: tab.url || "",
    title: tab.title || "",
  });
  return { ok: true, id: entry.id, dataUrl: image.dataUrl, width: image.width, height: image.height };
}

// Scrolling capture: the selection is taller than the viewport, so scroll
// through it tile by tile and stitch the screenshots into one tall PNG.
// rect is { x, width } in viewport CSS px and { y, height } in page CSS px.
async function captureStitched(tab, rect, dpr, viewport, restoreScrollY) {
  assertCapturable(tab);
  const scale = dpr || 1;
  const outW = Math.round(rect.width * scale);
  const outH = Math.round(rect.height * scale);
  if (outW < 1 || outH < 1) throw new Error("Selected area is too small.");
  if (outW > MAX_OUTPUT_PX || outH > MAX_OUTPUT_PX) {
    throw new Error(
      `Selection too big: max about ${Math.floor(MAX_OUTPUT_PX / scale)}px per side on this display. Capture it in chunks, genius.`,
    );
  }

  const info = await sendToTab(tab, { type: "PREPARE_STITCH" });
  const maxScroll = Math.max(0, (info?.docHeight || rect.y + rect.height) - viewport.height);
  const tiles = computeTiles(rect.y, rect.height, viewport.height, maxScroll);

  const canvas = new OffscreenCanvas(outW, outH);
  const ctx = canvas.getContext("2d");
  try {
    for (let i = 0; i < tiles.length; i++) {
      const scrollY = tiles[i];
      const scrolled = await sendToTab(tab, { type: "SCROLL_TO", y: scrollY });
      const actualY = typeof scrolled?.scrollY === "number" ? scrolled.scrollY : scrollY;
      const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      const bitmap = await createImageBitmap(await (await fetch(shot)).blob());
      const crop = tileCrop(rect.y, rect.height, actualY, viewport.height);
      if (crop.srcH > 0) {
        ctx.drawImage(
          bitmap,
          Math.round(rect.x * scale), Math.round(crop.srcY * scale),
          outW, Math.round(crop.srcH * scale),
          0, Math.round(crop.dstY * scale),
          outW, Math.round(crop.srcH * scale),
        );
      }
      bitmap.close();
      if (i < tiles.length - 1) await delay(CAPTURE_INTERVAL_MS);
    }
  } finally {
    await sendToTab(tab, { type: "FINISH_STITCH", scrollY: restoreScrollY }).catch(() => {});
  }

  const blob = await canvas.convertToBlob({ type: "image/png" });
  const dataUrl = await blobToDataUrl(blob);
  const entry = await saveCapture({
    type: "image",
    dataUrl,
    width: outW,
    height: outH,
    url: tab.url || "",
    title: tab.title || "",
  });
  return { ok: true, id: entry.id, dataUrl, width: outW, height: outH, tiles: tiles.length };
}

async function captureFullPage() {
  const tab = await activeTab();
  const info = await sendToTab(tab, { type: "GET_PAGE_INFO" });
  if (!info?.ok) throw new Error("Could not read this page. Reload it and try again.");
  const rect = { x: 0, width: info.viewport.width, y: 0, height: info.docHeight };
  try {
    const result = await captureStitched(tab, rect, info.devicePixelRatio, info.viewport, info.scrollY);
    await sendToTab(tab, {
      type: "TOAST",
      message: `Full page captured (${result.width} x ${result.height}).`,
    }).catch(() => {});
    return result;
  } catch (err) {
    await sendToTab(tab, { type: "TOAST", message: err.message || "Full-page capture failed." }).catch(() => {});
    throw err;
  }
}

async function captureVisible(tab) {
  const target = tab || (await activeTab());
  const dataUrl = await chrome.tabs.captureVisibleTab(target.windowId, { format: "png" });
  const entry = await saveCapture({
    type: "image",
    dataUrl,
    url: target.url || "",
    title: target.title || "",
  });
  return { ok: true, id: entry.id, dataUrl };
}

async function saveTextSelection(tab, text) {
  const clean = String(text || "").trim();
  if (!clean) throw new Error("Nothing is selected. Highlight some text first, genius.");
  const entry = await saveCapture({
    type: "text",
    text: clean,
    url: tab?.url || "",
    title: tab?.title || "",
  });
  return { ok: true, id: entry.id };
}


// ---- In-extension web search -------------------------------------------
// Results render inside the extension; the user never lands on google.com.
// Google itself cannot be embedded (X-Frame-Options: SAMEORIGIN) and
// scraping its HTML violates its terms and gets bot-blocked, so real
// Google results come from the official Custom Search JSON API using the
// user's OWN key + engine ID, stored only in chrome.storage.local.
// Without a key, free no-key sources answer instead: DuckDuckGo Instant
// Answers + Wikipedia. The selected text is sent to the provider only
// when the user clicks Search.
const SEARCH_SETTINGS_KEY = "searchSettings";

function normalizeGoogle(data) {
  return (data?.items || []).map((item) => ({
    title: item.title || item.link || "",
    snippet: item.snippet || "",
    url: item.link || "",
    source: item.displayLink || "Google",
  })).filter((r) => r.url);
}

function normalizeDdg(data, query) {
  const results = [];
  if (data?.AbstractText && data?.AbstractURL) {
    results.push({
      title: data.Heading || query,
      snippet: data.AbstractText,
      url: data.AbstractURL,
      source: data.AbstractSource || "DuckDuckGo",
    });
  }
  const topics = [];
  for (const topic of data?.RelatedTopics || []) {
    if (Array.isArray(topic.Topics)) topics.push(...topic.Topics);
    else topics.push(topic);
  }
  for (const topic of topics) {
    if (!topic.FirstURL || !topic.Text) continue;
    const [title, ...rest] = topic.Text.split(" - ");
    results.push({
      title: title || topic.Text,
      snippet: rest.join(" - ") || topic.Text,
      url: topic.FirstURL,
      source: "DuckDuckGo",
    });
    if (results.length >= 6) break;
  }
  return results;
}

function normalizeWiki(data) {
  const [, titles = [], descriptions = [], urls = []] = Array.isArray(data) ? data : [];
  return titles.map((title, i) => ({
    title,
    snippet: descriptions[i] || "",
    url: urls[i] || "",
    source: "Wikipedia",
  })).filter((r) => r.url);
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const detail = data?.error?.message || `HTTP ${res.status}`;
      throw new Error(detail);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function searchWeb(rawQuery) {
  const query = String(rawQuery || "").trim().slice(0, 300);
  if (!query) throw new Error("Nothing to search. Highlight some text first, genius.");
  const stored = await chrome.storage.local.get(SEARCH_SETTINGS_KEY);
  const settings = stored[SEARCH_SETTINGS_KEY] || {};
  const apiKey = String(settings.googleApiKey || "").trim();
  const cx = String(settings.googleCx || "").trim();

  if (apiKey && cx) {
    const url = "https://www.googleapis.com/customsearch/v1"
      + `?key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}`
      + `&q=${encodeURIComponent(query)}&num=8`;
    try {
      const data = await fetchJson(url);
      return { ok: true, provider: "Google", query, results: normalizeGoogle(data) };
    } catch (err) {
      throw new Error(`Google API refused: ${err.message}. Check your key/engine ID and daily quota in the popup settings.`);
    }
  }

  const [ddg, wiki] = await Promise.allSettled([
    fetchJson(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`),
    fetchJson(`https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=6&namespace=0&format=json`),
  ]);
  const results = [];
  const seen = new Set();
  const push = (list) => {
    for (const r of list) {
      if (seen.has(r.url)) continue;
      seen.add(r.url);
      results.push(r);
    }
  };
  if (ddg.status === "fulfilled") push(normalizeDdg(ddg.value, query));
  if (wiki.status === "fulfilled") push(normalizeWiki(wiki.value));
  if (!results.length && ddg.status === "rejected" && wiki.status === "rejected") {
    throw new Error("Search providers unreachable. Check your connection and try again.");
  }
  return { ok: true, provider: "DuckDuckGo + Wikipedia", query, results: results.slice(0, 10) };
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: "save-selection",
    title: "Save selection to Capture Selection",
    contexts: ["selection"],
  });
  chrome.contextMenus.create({
    id: "capture-area",
    title: "Capture screenshot area",
    contexts: ["page", "image", "link"],
  });
  await updateBadge();
});

chrome.runtime.onStartup.addListener(updateBadge);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[STORAGE_KEY]) updateBadge();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === "save-selection") {
      await saveTextSelection(tab, info.selectionText);
      await sendToTab(tab, { type: "TOAST", message: "Selection saved." }).catch(() => {});
    } else if (info.menuItemId === "capture-area") {
      await startAreaCapture(tab);
    }
  } catch (err) {
    console.error("[Capture Selection]", err);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  try {
    const tab = await activeTab();
    if (command === "capture-area") {
      await startAreaCapture(tab);
    } else if (command === "save-selection") {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.getSelection()?.toString() || "",
      });
      await saveTextSelection(tab, result);
      await sendToTab(tab, { type: "TOAST", message: "Selection saved." }).catch(() => {});
    }
  } catch (err) {
    console.error("[Capture Selection]", err);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "SAVE_TEXT": {
        const tab = message.tab || sender.tab || (await activeTab());
        return saveTextSelection(tab, message.text);
      }
      case "START_AREA_CAPTURE":
        return startAreaCapture(sender.tab && message.fromContent ? sender.tab : undefined);
      case "AREA_SELECTED":
        return captureArea(sender.tab, message.rect, message.devicePixelRatio);
      case "AREA_SELECTED_STITCHED":
        return captureStitched(
          sender.tab, message.rect, message.devicePixelRatio,
          message.viewport, message.restoreScrollY,
        );
      case "CAPTURE_FULL_PAGE":
        // Ack immediately so the popup can close; stitching continues here
        // and the result is toasted on the page by captureFullPage().
        captureFullPage().catch((err) => console.error("[Capture Selection]", err));
        return { ok: true, started: true };
      case "SEARCH_WEB":
        return searchWeb(message.query);
      case "CAPTURE_VISIBLE":
        return captureVisible();
      default:
        return { ok: false, error: "Unknown message." };
    }
  })()
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
  return true; // async response
});
