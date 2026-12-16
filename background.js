"use strict";

const STORAGE_KEY = "captures";
const MAX_CAPTURES = 200;
const RESTRICTED = /^(chrome|chrome-extension|edge|about|devtools|view-source):/i;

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
        const tab = sender.tab || message.tab || (await activeTab());
        return saveTextSelection(tab, message.text);
      }
      case "START_AREA_CAPTURE":
        return startAreaCapture(sender.tab && message.fromContent ? sender.tab : undefined);
      case "AREA_SELECTED":
        return captureArea(sender.tab, message.rect, message.devicePixelRatio);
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
