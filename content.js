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
      * { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }

      /* Floating selection toolbar */
      .toolbar {
        position: fixed; display: none; gap: 2px; padding: 5px;
        background: rgba(24, 18, 40, .92);
        -webkit-backdrop-filter: blur(14px) saturate(1.4);
        backdrop-filter: blur(14px) saturate(1.4);
        color: #fff; border: 1px solid rgba(255,255,255,.14);
        border-radius: 14px;
        box-shadow: 0 16px 40px rgba(15, 8, 35, .42), 0 2px 8px rgba(15, 8, 35, .3);
        pointer-events: auto; user-select: none;
        opacity: 0; transform: translateY(6px) scale(.96);
        transition: opacity .18s cubic-bezier(.22,1,.36,1), transform .22s cubic-bezier(.21,1.02,.73,1);
      }
      .toolbar.show { opacity: 1; transform: translateY(0) scale(1); }
      .toolbar button {
        display: inline-flex; align-items: center; gap: 6px;
        border: 0; background: transparent; color: #fff; cursor: pointer;
        padding: 7px 12px; border-radius: 10px;
        font-size: 13px; font-weight: 650; line-height: 1;
        transition: background .15s ease, transform .1s ease;
      }
      .toolbar button svg { width: 15px; height: 15px; flex: none; opacity: .9; }
      .toolbar button:hover { background: #6d28d9; }
      .toolbar button:active { transform: scale(.95); }
      .toolbar button:focus-visible { outline: 2px solid #a78bfa; outline-offset: 1px; }

      /* Screenshot-area overlay */
      .overlay {
        position: fixed; inset: 0; display: none; cursor: crosshair;
        background: rgba(12, 7, 28, .42);
        pointer-events: auto; user-select: none;
        opacity: 0; transition: opacity .2s ease;
      }
      .overlay.show { opacity: 1; }
      .hint {
        position: fixed; top: 18px; left: 50%;
        transform: translate(-50%, -8px);
        display: flex; align-items: center; gap: 8px;
        background: rgba(24, 18, 40, .92);
        -webkit-backdrop-filter: blur(14px);
        backdrop-filter: blur(14px);
        color: #fff; padding: 9px 16px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,.14);
        font-size: 13px; font-weight: 600;
        box-shadow: 0 12px 32px rgba(15, 8, 35, .4);
        white-space: nowrap; max-width: 92vw;
        overflow: hidden; text-overflow: ellipsis;
        transition: transform .3s cubic-bezier(.21,1.02,.73,1);
      }
      .overlay.show .hint { transform: translate(-50%, 0); }
      .hint kbd {
        font: 10.5px/1 ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700;
        background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.22);
        padding: 3px 7px; border-radius: 6px;
      }
      .box {
        position: fixed; display: none;
        border: 2px solid #a78bfa; border-radius: 4px;
        background: rgba(167,139,250,.14);
        box-shadow: 0 0 0 9999px rgba(12,7,28,.32);
      }
      .size {
        position: absolute; right: -2px; bottom: -30px;
        background: #6d28d9; color: #fff;
        font-size: 11px; font-weight: 700; letter-spacing: .02em;
        padding: 4px 9px; border-radius: 7px; white-space: nowrap;
        box-shadow: 0 6px 18px rgba(76,29,149,.45);
      }

      /* Toast */
      .toast {
        position: fixed; left: 50%; bottom: 26px;
        transform: translate(-50%, 16px) scale(.96);
        display: flex; align-items: center; gap: 8px;
        background: rgba(24, 18, 40, .94);
        -webkit-backdrop-filter: blur(14px);
        backdrop-filter: blur(14px);
        color: #fff; padding: 11px 18px; border-radius: 13px;
        border: 1px solid rgba(255,255,255,.14);
        font-size: 13px; font-weight: 650;
        opacity: 0; pointer-events: none;
        transition: opacity .25s ease, transform .35s cubic-bezier(.21,1.02,.73,1);
        box-shadow: 0 16px 40px rgba(15, 8, 35, .42);
        max-width: 90vw; text-align: center;
      }
      .toast::before {
        content: ""; width: 7px; height: 7px; border-radius: 50%;
        background: #a78bfa; flex: none;
      }
      .toast.show { opacity: 1; transform: translate(-50%, 0) scale(1); }

      @media (prefers-reduced-motion: reduce) {
        .toolbar, .overlay, .hint, .toast, .toolbar button { transition: none; }
      }
    </style>
    <div class="toolbar" role="toolbar" aria-label="Capture selection">
      <button data-action="save">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>
        Save
      </button>
      <button data-action="copy">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        Copy
      </button>
      <button data-action="search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
        Search
      </button>
    </div>
    <div class="overlay">
      <div class="hint">Drag to select an area <kbd>Esc</kbd> to cancel</div>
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

  let hideTimer;
  function hideToolbar() {
    toolbar.classList.remove("show");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { toolbar.style.display = "none"; }, 160);
  }

  function showToolbar(left, top) {
    clearTimeout(hideTimer);
    toolbar.style.display = "flex";
    toolbar.style.left = `${left}px`;
    toolbar.style.top = `${top}px`;
    requestAnimationFrame(() => toolbar.classList.add("show"));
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
      if (!text || !selection.rangeCount || overlay.classList.contains("show")) {
        hideToolbar();
        return;
      }
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      toolbar.style.display = "flex";
      const width = toolbar.offsetWidth || 240;
      const height = toolbar.offsetHeight || 44;
      const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), innerWidth - width - 8);
      const top = rect.top - height - 10 >= 8 ? rect.top - height - 10 : rect.bottom + 10;
      showToolbar(left, Math.min(top, innerHeight - height - 8));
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
    overlay.classList.remove("show");
    overlay.style.display = "none";
    box.style.display = "none";
    dragStart = null;
  }

  function startOverlay() {
    hideToolbar();
    overlay.style.display = "block";
    box.style.display = "none";
    requestAnimationFrame(() => overlay.classList.add("show"));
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
