"use strict";

const STORAGE_KEY = "captures";
const listEl = document.getElementById("list");
const searchEl = document.getElementById("search");
const subtitleEl = document.getElementById("subtitle");
const toastEl = document.getElementById("toast");
let captures = [];
let filter = "all";
let toastTimer;

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString([], {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

async function load() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  captures = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  render();
}

async function persist() {
  await chrome.storage.local.set({ [STORAGE_KEY]: captures });
  render();
}

function visibleCaptures() {
  const query = searchEl.value.trim().toLowerCase();
  return captures.filter((capture) => {
    if (filter !== "all" && capture.type !== filter) return false;
    if (!query) return true;
    return [capture.text, capture.title, capture.url, capture.source]
      .filter(Boolean)
      .some((value) => value.toLowerCase().includes(query));
  });
}

function render() {
  subtitleEl.textContent = captures.length
    ? `${captures.length} capture${captures.length === 1 ? "" : "s"} saved locally.`
    : "Text + screenshot areas, saved locally.";

  const items = visibleCaptures();
  if (!items.length) {
    listEl.innerHTML = `
      <div class="empty">
        <span class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>
            <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/>
          </svg>
        </span>
        <strong>Nothing here yet.</strong>
        <p>Highlight text and hit Save, press <kbd>Alt+Shift+S</kbd> and drag a screenshot area, or hit <strong>Clipboard text</strong> / paste with <kbd>Ctrl+V</kbd>.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = items.map((capture, index) => `
    <article class="card" style="--i:${Math.min(index, 8)}" data-id="${escapeHtml(capture.id)}">
      <div class="meta">
        <span class="kind">${capture.type === "image" ? "Screenshot" : capture.source === "clipboard" ? "Clipboard" : "Text"}</span>
        <time>${escapeHtml(formatDate(capture.createdAt))}</time>
      </div>
      ${capture.type === "image"
        ? `<img src="${capture.dataUrl}" alt="Captured screenshot">`
        : `<p>${escapeHtml(capture.text)}</p>`}
      ${capture.url
        ? `<a class="source" href="${escapeHtml(capture.url)}" target="_blank" rel="noreferrer">${escapeHtml(capture.title || capture.url)}</a>`
        : ""}
      <div class="row">
        <button data-action="copy">Copy</button>
        <button data-action="download">Download</button>
        <button data-action="delete" class="danger">Delete</button>
      </div>
    </article>
  `).join("");
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
}

async function copyCapture(capture) {
  if (capture.type === "image") {
    const blob = await (await fetch(capture.dataUrl)).blob();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  } else {
    await navigator.clipboard.writeText(capture.text);
  }
  toast("Copied to clipboard.");
}

async function downloadCapture(capture) {
  if (capture.type === "image") {
    await chrome.downloads.download({
      url: capture.dataUrl,
      filename: `capture-selection-${stamp()}.png`,
      saveAs: false,
    });
  } else {
    const body = `${capture.text}\n\nSource: ${capture.title || ""}\n${capture.url || ""}\nCaptured: ${capture.createdAt}\n`;
    downloadBlob(new Blob([body], { type: "text/plain" }), `capture-selection-${stamp()}.txt`);
  }
  toast("Download started.");
}

listEl.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const id = button.closest(".card")?.dataset.id;
  const capture = captures.find((item) => item.id === id);
  if (!capture) return;
  try {
    if (button.dataset.action === "copy") await copyCapture(capture);
    else if (button.dataset.action === "download") await downloadCapture(capture);
    else if (button.dataset.action === "delete") {
      captures = captures.filter((item) => item.id !== id);
      await persist();
      toast("Deleted.");
    }
  } catch (err) {
    toast(err.message || "That failed. Try again.");
  }
});

searchEl.addEventListener("input", render);
document.querySelectorAll(".filters button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filters button").forEach((b) => {
      b.classList.remove("active");
      b.setAttribute("aria-selected", "false");
    });
    button.classList.add("active");
    button.setAttribute("aria-selected", "true");
    filter = button.dataset.filter;
    render();
  });
});

async function withBusy(button, work) {
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  try {
    return await work();
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
  }
}

async function send(message) {
  const res = await chrome.runtime.sendMessage(message);
  if (!res?.ok) throw new Error(res?.error || "Request failed.");
  return res;
}

document.getElementById("capture-area").addEventListener("click", async () => {
  try {
    await send({ type: "START_AREA_CAPTURE" });
    window.close(); // get out of the way so the user can drag
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("capture-visible").addEventListener("click", async (event) => {
  try {
    await withBusy(event.currentTarget, async () => {
      await send({ type: "CAPTURE_VISIBLE" });
      await load();
    });
    toast("Visible tab captured.");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("capture-full-page").addEventListener("click", async () => {
  try {
    // Background acks instantly, then scrolls + stitches and toasts on the page.
    await send({ type: "CAPTURE_FULL_PAGE" });
    window.close();
  } catch (err) {
    toast(err.message || "Full-page capture failed.");
  }
});

document.getElementById("save-selection").addEventListener("click", async (event) => {
  try {
    await withBusy(event.currentTarget, async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No active tab found.");
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.getSelection()?.toString() || "",
      });
      await send({
        type: "SAVE_TEXT",
        text: result,
        tab: { url: tab.url || "", title: tab.title || "" },
      });
      await load();
    });
    toast("Selection saved.");
  } catch (err) {
    toast(err.message || "Highlight some text first.");
  }
});

// Clipboard text: explicit only. The clipboard is read when the user clicks
// the button or pastes into the popup — never automatically, no history spy.
async function saveClipboardText(raw) {
  const text = String(raw || "").trim();
  if (!text) throw new Error("Clipboard has no text. Copy some text first, genius.");
  const latestText = captures.find((capture) => capture.type === "text");
  if (latestText?.text === text) {
    toast("That clipboard text is already your latest capture.");
    return;
  }
  await send({ type: "SAVE_TEXT", text, source: "clipboard" });
  await load();
  toast("Clipboard text saved.");
}

document.getElementById("save-clipboard").addEventListener("click", async (event) => {
  try {
    await withBusy(event.currentTarget, async () => {
      let text;
      try {
        text = await navigator.clipboard.readText();
      } catch (_) {
        throw new Error("Chrome blocked clipboard reading. Just press Ctrl+V in this popup instead.");
      }
      await saveClipboardText(text);
    });
  } catch (err) {
    toast(err.message || "Could not read the clipboard.");
  }
});

// Ctrl+V anywhere in the popup (except the search box) saves pasted text.
document.addEventListener("paste", async (event) => {
  if (event.target === searchEl) return; // pasting into search stays search
  const text = event.clipboardData?.getData("text/plain") || "";
  if (!text.trim()) return;
  event.preventDefault();
  try {
    await saveClipboardText(text);
  } catch (err) {
    toast(err.message || "Paste failed.");
  }
});

document.getElementById("export-json").addEventListener("click", () => {
  if (!captures.length) return toast("Nothing to export, genius.");
  downloadBlob(
    new Blob([JSON.stringify(captures, null, 2)], { type: "application/json" }),
    `capture-selection-${stamp()}.json`,
  );
});

document.getElementById("export-md").addEventListener("click", () => {
  if (!captures.length) return toast("Nothing to export, genius.");
  const md = captures.map((capture) => {
    const head = `## ${capture.type === "image" ? "Screenshot" : capture.source === "clipboard" ? "Clipboard text" : "Text"} — ${capture.createdAt}`;
    const body = capture.type === "image"
      ? `![Screenshot](${capture.dataUrl})`
      : capture.text.split("\n").map((line) => `> ${line}`).join("\n");
    const source = capture.url ? `\n\nSource: [${capture.title || capture.url}](${capture.url})` : "";
    return `${head}\n\n${body}${source}`;
  }).join("\n\n---\n\n");
  downloadBlob(new Blob([`# Capture Selection\n\n${md}\n`], { type: "text/markdown" }),
    `capture-selection-${stamp()}.md`);
});

document.getElementById("clear").addEventListener("click", async () => {
  if (!captures.length) return toast("Already empty.");
  if (!confirm(`Delete all ${captures.length} captures? This cannot be undone.`)) return;
  captures = [];
  await persist();
  toast("All captures deleted.");
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[STORAGE_KEY]) load();
});

load();
