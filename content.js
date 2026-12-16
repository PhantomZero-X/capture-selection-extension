"use strict";

(() => {
  if (window.__captureSelectionLoaded) return;
  window.__captureSelectionLoaded = true;

  const host = document.createElement("div");
  host.id = "capture-selection-root";
  host.style.cssText = "all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "closed" });

  root.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, "Segoe UI", sans-serif; }
      .toolbar {
        position: fixed; display: none; gap: 2px; padding: 4px;
        background: #171321; color: #fff; border: 1px solid rgba(255,255,255,.14);
        border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,.35);
        pointer-events: auto; user-select: none;
      }
      .toolbar button {
        border: 0; background: transparent; color: #fff; cursor: pointer;
        padding: 7px 11px; border-radius: 8px; font-size: 13px; font-weight: 600;
      }
      .toolbar button:hover { background: #6d28d9; }
      .overlay {
        position: fixed; inset: 0; display: none; cursor: crosshair;
        background: rgba(10, 6, 24, .45); pointer-events: auto; user-select: none;
      }
      .hint {
        position: fixed; top: 18px; left: 50%; transform: translateX(-50%);
        background: #171321; color: #fff; padding: 9px 16px; border-radius: 999px;
        font-size: 13px; font-weight: 600; box-shadow: 0 10px 28px rgba(0,0,0,.35);
        white-space: nowrap;
      }
      .box {
        position: fixed; display: none; border: 2px solid #a78bfa;
        background: rgba(167,139,250,.16); box-shadow: 0 0 0 9999px rgba(10,6,24,.35);
      }
      .size {
        position: absolute; right: -2px; bottom: -28px; background: #6d28d9; color: #fff;
        font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; white-space: nowrap;
      }
      .toast {
        position: fixed; left: 50%; bottom: 26px; transform: translate(-50%, 16px);
        background: #171321; color: #fff; padding: 11px 18px; border-radius: 12px;
        font-size: 13px; font-weight: 600; opacity: 0; transition: .22s ease;
        box-shadow: 0 12px 32px rgba(0,0,0,.35); pointer-events: none; max-width: 90vw;
      }
      .toast.show { opacity: 1; transform: translate(-50%, 0); }
    </style>
    <div class="toolbar" role="toolbar" aria-label="Capture selection">
      <button data-action="save">Save</button>
      <button data-action="copy">Copy</button>
      <button data-action="search">Search</button>
    </div>
    <div class="overlay">
      <div class="hint">Drag to select an area &nbsp;·&nbsp; Esc to cancel</div>
      <div class="box"><span class="size"></span></div>
    </div>
    <div class="toast" role="status"></div>
  `;

  const toolbar = root.querySelector(".toolbar");
  const overlay = root.querySelector(".overlay");
  const box = root.querySelector(".box");
  const sizeLabel = root.querySelector(".size");
  const toastEl = root.querySelector(".toast");
  let toastTimer;
  let dragStart = null;

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  function hideToolbar() {
    toolbar.style.display = "none";
  }

  function selectedText() {
    return window.getSelection()?.toString().trim() || "";
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;opacity:0;";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
  }

  document.addEventListener("mouseup", (event) => {
    if (event.target === host) return;
    setTimeout(() => {
      const text = selectedText();
      const selection = window.getSelection();
      if (!text || !selection.rangeCount || overlay.style.display === "block") {
        hideToolbar();
        return;
      }
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      toolbar.style.display = "flex";
      const width = toolbar.offsetWidth || 210;
      toolbar.style.left = `${Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), innerWidth - width - 8)}px`;
      toolbar.style.top = `${Math.max(8, rect.top - 52)}px`;
    }, 0);
  });

  document.addEventListener("mousedown", (event) => {
    if (event.target !== host) hideToolbar();
  });

  toolbar.addEventListener("mousedown", (event) => event.preventDefault());
  toolbar.addEventListener("click", async (event) => {
    const action = event.target.closest("button")?.dataset.action;
    const text = selectedText();
    if (!action || !text) return;
    hideToolbar();
    try {
      if (action === "save") {
        const res = await chrome.runtime.sendMessage({ type: "SAVE_TEXT", text });
        if (!res?.ok) throw new Error(res?.error || "Save failed.");
        toast("Selection saved.");
      } else if (action === "copy") {
        await copyText(text);
        toast("Copied to clipboard.");
      } else if (action === "search") {
        window.open(`https://www.google.com/search?q=${encodeURIComponent(text)}`, "_blank", "noopener");
      }
    } catch (err) {
      toast(err.message || "Something broke.");
    }
  });

  function stopOverlay() {
    overlay.style.display = "none";
    box.style.display = "none";
    dragStart = null;
  }

  function startOverlay() {
    hideToolbar();
    overlay.style.display = "block";
    box.style.display = "none";
  }

  overlay.addEventListener("mousedown", (event) => {
    dragStart = { x: event.clientX, y: event.clientY };
    box.style.display = "block";
    box.style.left = `${dragStart.x}px`;
    box.style.top = `${dragStart.y}px`;
    box.style.width = "0px";
    box.style.height = "0px";
  });

  overlay.addEventListener("mousemove", (event) => {
    if (!dragStart) return;
    const x = Math.min(dragStart.x, event.clientX);
    const y = Math.min(dragStart.y, event.clientY);
    const width = Math.abs(event.clientX - dragStart.x);
    const height = Math.abs(event.clientY - dragStart.y);
    Object.assign(box.style, {
      left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`,
    });
    sizeLabel.textContent = `${Math.round(width)} × ${Math.round(height)}`;
  });

  overlay.addEventListener("mouseup", async (event) => {
    if (!dragStart) return;
    const rect = {
      x: Math.min(dragStart.x, event.clientX),
      y: Math.min(dragStart.y, event.clientY),
      width: Math.abs(event.clientX - dragStart.x),
      height: Math.abs(event.clientY - dragStart.y),
    };
    stopOverlay();
    if (rect.width < 8 || rect.height < 8) {
      toast("Area too small. Drag a real rectangle, genius.");
      return;
    }
    // Let the overlay actually disappear before the screenshot is taken.
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 60)));
    try {
      const res = await chrome.runtime.sendMessage({
        type: "AREA_SELECTED",
        rect,
        devicePixelRatio: window.devicePixelRatio || 1,
      });
      if (!res?.ok) throw new Error(res?.error || "Capture failed.");
      let copied = false;
      try {
        const blob = await (await fetch(res.dataUrl)).blob();
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        copied = true;
      } catch (_) { /* clipboard can refuse; the capture is still saved */ }
      toast(copied ? "Screenshot saved and copied." : "Screenshot saved.");
    } catch (err) {
      toast(err.message || "Capture failed.");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hideToolbar();
      stopOverlay();
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "START_AREA_CAPTURE") {
      startOverlay();
      sendResponse({ ok: true });
    } else if (message?.type === "TOAST") {
      toast(message.message);
      sendResponse({ ok: true });
    } else if (message?.type === "PING") {
      sendResponse({ ok: true });
    }
    return false;
  });
})();
