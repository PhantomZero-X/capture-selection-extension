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
        background: rgba(24, 18, 40, .66);
        -webkit-backdrop-filter: blur(22px) saturate(1.8);
        backdrop-filter: blur(22px) saturate(1.8);
        color: #fff; border: 1px solid rgba(255,255,255,.24);
        border-radius: 16px;
        box-shadow: inset 0 1px 0 rgba(255,255,255,.2), 0 18px 44px rgba(15, 8, 35, .4), 0 2px 8px rgba(15, 8, 35, .28);
        text-shadow: 0 1px 10px rgba(0,0,0,.35);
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
      .toolbar button:hover { background: rgba(139, 92, 246, .55); box-shadow: inset 0 1px 0 rgba(255,255,255,.25); }
      .toolbar button:active { transform: scale(.95); }
      .toolbar button:focus-visible { outline: 2px solid #a78bfa; outline-offset: 1px; }

      /* Screenshot-area overlay */
      .overlay {
        position: fixed; inset: 0; display: none; cursor: crosshair;
        background: rgba(12, 7, 28, .3);
        pointer-events: auto; user-select: none;
        opacity: 0; transition: opacity .2s ease;
      }
      .overlay.show { opacity: 1; }
      .hint {
        position: fixed; top: 18px; left: 50%;
        transform: translate(-50%, -8px);
        display: flex; align-items: center; gap: 8px;
        background: rgba(24, 18, 40, .66);
        -webkit-backdrop-filter: blur(22px) saturate(1.8);
        backdrop-filter: blur(22px) saturate(1.8);
        color: #fff; padding: 9px 16px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,.24);
        text-shadow: 0 1px 10px rgba(0,0,0,.35);
        font-size: 13px; font-weight: 600;
        box-shadow: inset 0 1px 0 rgba(255,255,255,.2), 0 12px 32px rgba(15, 8, 35, .38);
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
        border: 2px solid rgba(196,181,253,.95); border-radius: 6px;
        background: rgba(167,139,250,.1);
        box-shadow: 0 0 0 9999px rgba(12,7,28,.26), 0 0 24px rgba(139,92,246,.35);
      }
      .size {
        position: absolute; right: -2px; bottom: -30px;
        background: rgba(109, 40, 217, .78);
        -webkit-backdrop-filter: blur(14px) saturate(1.6);
        backdrop-filter: blur(14px) saturate(1.6);
        border: 1px solid rgba(255,255,255,.3);
        color: #fff;
        font-size: 11px; font-weight: 700; letter-spacing: .02em;
        padding: 4px 9px; border-radius: 7px; white-space: nowrap;
        box-shadow: 0 6px 18px rgba(76,29,149,.45);
      }

      /* Toast */
      .toast {
        position: fixed; left: 50%; bottom: 26px;
        transform: translate(-50%, 16px) scale(.96);
        display: flex; align-items: center; gap: 8px;
        background: rgba(24, 18, 40, .7);
        -webkit-backdrop-filter: blur(22px) saturate(1.8);
        backdrop-filter: blur(22px) saturate(1.8);
        color: #fff; padding: 11px 18px; border-radius: 15px;
        border: 1px solid rgba(255,255,255,.24);
        text-shadow: 0 1px 10px rgba(0,0,0,.35);
        font-size: 13px; font-weight: 650;
        opacity: 0; pointer-events: none;
        transition: opacity .25s ease, transform .35s cubic-bezier(.21,1.02,.73,1);
        box-shadow: inset 0 1px 0 rgba(255,255,255,.2), 0 18px 44px rgba(15, 8, 35, .4);
        max-width: 90vw; text-align: center;
      }
      .toast::before {
        content: ""; width: 7px; height: 7px; border-radius: 50%;
        background: #a78bfa; flex: none;
      }
      .toast.show { opacity: 1; transform: translate(-50%, 0) scale(1); }


      /* In-extension search popup — simple Google-style results, glass shell */
      .panel {
        position: fixed; left: 50%; top: 9vh;
        transform: translate(-50%, -10px) scale(.98);
        width: min(560px, 94vw); max-height: 80vh;
        display: none; flex-direction: column;
        background: rgba(255, 255, 255, .9);
        -webkit-backdrop-filter: blur(26px) saturate(1.6);
        backdrop-filter: blur(26px) saturate(1.6);
        color: #202124;
        border: 1px solid rgba(255,255,255,.75);
        border-radius: 24px;
        box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 24px 64px rgba(32, 33, 36, .32);
        pointer-events: auto;
        opacity: 0;
        transition: opacity .2s ease, transform .3s cubic-bezier(.21,1.02,.73,1);
        overflow: hidden;
        text-align: left;
        font-family: Arial, Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      }
      .panel.show { opacity: 1; transform: translate(-50%, 0) scale(1); }
      .panel-head {
        display: flex; align-items: center; gap: 10px;
        margin: 14px 14px 6px; padding: 11px 16px;
        background: rgba(255,255,255,.75);
        border: 1px solid rgba(223,225,229,.9);
        border-radius: 999px;
        box-shadow: 0 1px 6px rgba(32,33,36,.14);
        transition: box-shadow .18s ease;
      }
      .panel-head:focus-within { box-shadow: 0 2px 10px rgba(32,33,36,.22); }
      .panel-head svg { width: 18px; height: 18px; flex: none; color: #9aa0a6; }
      .panel input {
        flex: 1; min-width: 0; border: 0; outline: none;
        background: transparent; color: #202124;
        font-size: 16px; font-weight: 400;
      }
      .panel input::placeholder { color: #80868b; }
      .panel .provider {
        flex: none; font-size: 10px; font-weight: 700;
        text-transform: uppercase; letter-spacing: .05em;
        color: #5f6368; background: rgba(241,243,244,.9);
        border: 1px solid rgba(223,225,229,.9);
        padding: 3px 8px; border-radius: 999px; white-space: nowrap;
      }
      .panel .close {
        flex: none; border: 0; cursor: pointer;
        background: transparent; color: #5f6368;
        width: 30px; height: 30px; border-radius: 50%;
        font-size: 18px; line-height: 1;
        transition: background .15s ease;
      }
      .panel .close:hover { background: rgba(60,64,67,.1); }
      .panel-body {
        overflow-y: auto; padding: 6px 22px 14px;
        scrollbar-width: thin; scrollbar-color: rgba(60,64,67,.35) transparent;
        overscroll-behavior: contain;
      }
      .panel .state {
        padding: 30px 16px; text-align: center;
        color: #5f6368; font-size: 14px;
      }
      .spinner {
        width: 26px; height: 26px; margin: 0 auto 12px;
        border-radius: 50%;
        border: 3px solid rgba(60,64,67,.15);
        border-top-color: #4285f4;
        animation: spin .7s linear infinite;
      }
      @keyframes spin { to { transform: rotate(360deg); } }
      .result { display: block; padding: 13px 2px 11px; }
      .result + .result { border-top: 1px solid rgba(218,220,224,.65); }
      .result .r-top { display: flex; align-items: flex-start; gap: 10px; }
      .result a {
        flex: 1; min-width: 0; color: #1a0dab; text-decoration: none;
        font-size: 18px; font-weight: 400; line-height: 1.35;
      }
      .result a:hover { text-decoration: underline; }
      .result .save {
        flex: none; border: 1px solid rgba(218,220,224,.95); cursor: pointer;
        background: rgba(255,255,255,.7); color: #1a73e8;
        font-size: 11.5px; font-weight: 700;
        padding: 5px 11px; border-radius: 999px;
        transition: background .15s ease;
      }
      .result .save:hover { background: rgba(232,240,254,.95); }
      .result .save:disabled { color: #5f6368; cursor: default; }
      .result .r-source {
        margin-top: 2px; font-size: 12.5px; color: #006621;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .result p {
        margin: 3px 0 0; font-size: 14px; line-height: 1.55;
        color: #4d5156;
        display: -webkit-box; -webkit-line-clamp: 3;
        -webkit-box-orient: vertical; overflow: hidden;
      }
      .panel-foot {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 11px 22px 14px;
        border-top: 1px solid rgba(218,220,224,.8);
        font-size: 12px; color: #70757a;
      }
      .panel-foot a { color: #1a73e8; text-decoration: none; font-weight: 600; white-space: nowrap; }
      .panel-foot a:hover { text-decoration: underline; }

      @media (prefers-color-scheme: dark) {
        .panel {
          background: rgba(32, 33, 36, .9);
          color: #e8eaed;
          border-color: rgba(255,255,255,.16);
          box-shadow: inset 0 1px 0 rgba(255,255,255,.12), 0 24px 64px rgba(0,0,0,.6);
        }
        .panel-head {
          background: rgba(48,49,52,.85);
          border-color: rgba(95,99,104,.6);
          box-shadow: 0 1px 6px rgba(0,0,0,.4);
        }
        .panel input { color: #e8eaed; }
        .panel input::placeholder { color: #9aa0a6; }
        .panel .provider { color: #bdc1c6; background: rgba(60,64,67,.7); border-color: rgba(95,99,104,.6); }
        .panel .close { color: #bdc1c6; }
        .panel .close:hover { background: rgba(232,234,237,.12); }
        .panel .state { color: #bdc1c6; }
        .spinner { border-color: rgba(232,234,237,.18); border-top-color: #8ab4f8; }
        .result + .result { border-top-color: rgba(95,99,104,.45); }
        .result a { color: #8ab4f8; }
        .result .save { background: rgba(48,49,52,.8); border-color: rgba(95,99,104,.7); color: #8ab4f8; }
        .result .save:hover { background: rgba(138,180,248,.18); }
        .result .r-source { color: #81c995; }
        .result p { color: #bdc1c6; }
        .panel-foot { border-top-color: rgba(95,99,104,.5); color: #9aa0a6; }
        .panel-foot a { color: #8ab4f8; }
      }

      @media (prefers-reduced-motion: reduce) {
        .toolbar, .overlay, .hint, .toast, .toolbar button, .panel { transition: none; } .spinner { animation: none; }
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
      <div class="hint">Drag to select &middot; push to the edge to auto-scroll <kbd>Esc</kbd> cancel</div>
      <div class="box"><span class="size"></span></div>
    </div>
    <div class="toast" role="status"></div>
    <div class="panel" role="dialog" aria-label="Search results">
      <div class="panel-head">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
        <input class="panel-query" type="search" placeholder="Search the web..." autocomplete="off" aria-label="Search query">
        <span class="provider" hidden></span>
        <button class="close" aria-label="Close search">&times;</button>
      </div>
      <div class="panel-body"></div>
      <div class="panel-foot">
        <span class="panel-note">Results inside the extension. No google.com trip.</span>
        <a class="panel-google" href="#" target="_blank" rel="noopener">Open in Google</a>
      </div>
    </div>

  `;

  const toolbar = root.querySelector(".toolbar");
  const overlay = root.querySelector(".overlay");
  const box = root.querySelector(".box");
  const sizeLabel = root.querySelector(".size");
  const toastEl = root.querySelector(".toast");
  let toastTimer;

  function toast(message, sticky = false) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    if (!sticky) {
      toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
    }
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


  // ---- In-extension search panel ---------------------------------------
  const panel = root.querySelector(".panel");
  const panelQuery = root.querySelector(".panel-query");
  const panelBody = root.querySelector(".panel-body");
  const panelProvider = root.querySelector(".panel-provider, .provider");
  const panelGoogle = root.querySelector(".panel-google");
  let panelOpen = false;
  let searchSeq = 0;

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;").replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  }

  function closeSearchPanel() {
    panelOpen = false;
    searchSeq++; // invalidate any in-flight search
    panel.classList.remove("show");
    setTimeout(() => { if (!panelOpen) panel.style.display = "none"; }, 180);
  }

  function panelState(html) {
    panelBody.innerHTML = `<div class="state">${html}</div>`;
  }

  async function runSearch(query) {
    const seq = ++searchSeq;
    panelGoogle.href = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    panelState('<div class="spinner"></div>Searching...');
    try {
      const res = await chrome.runtime.sendMessage({ type: "SEARCH_WEB", query });
      if (seq !== searchSeq || !panelOpen) return;
      if (!res?.ok) throw new Error(res?.error || "Search failed.");
      panelProvider.textContent = res.provider;
      panelProvider.hidden = false;
      if (!res.results.length) {
        panelState("No results. Try different words, genius — or use Open in Google below.");
        return;
      }
      panelBody.innerHTML = res.results.map((r, i) => `
        <div class="result">
          <div class="r-top">
            <a href="${escapeHtml(r.url)}" target="_blank" rel="noopener">${escapeHtml(r.title)}</a>
            <button class="save" data-save="${i}">Save</button>
          </div>
          <div class="r-source">${escapeHtml(r.source)} &middot; ${escapeHtml(r.url)}</div>
          ${r.snippet ? `<p>${escapeHtml(r.snippet)}</p>` : ""}
        </div>`).join("");
      panelBody.querySelectorAll("[data-save]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const r = res.results[Number(btn.dataset.save)];
          try {
            const saved = await chrome.runtime.sendMessage({
              type: "SAVE_TEXT",
              text: r.snippet ? `${r.title}\n${r.snippet}` : r.title,
              tab: { url: r.url, title: r.title },
            });
            if (!saved?.ok) throw new Error(saved?.error || "Save failed.");
            btn.textContent = "Saved";
            btn.disabled = true;
            toast("Result saved to your library.");
          } catch (err) {
            toast(err.message || "Save failed.");
          }
        });
      });
    } catch (err) {
      if (seq !== searchSeq || !panelOpen) return;
      panelState(escapeHtml(err.message || "Search failed."));
    }
  }

  function openSearchPanel(query) {
    panelOpen = true;
    panel.style.display = "flex";
    panelQuery.value = query;
    panelProvider.hidden = true;
    requestAnimationFrame(() => panel.classList.add("show"));
    runSearch(query);
  }

  root.querySelector(".panel .close").addEventListener("click", closeSearchPanel);
  panelQuery.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      const q = panelQuery.value.trim();
      if (q) runSearch(q);
    } else if (event.key === "Escape") {
      closeSearchPanel();
    }
    event.stopPropagation();
  });
  document.addEventListener("keydown", (event) => {
    if (panelOpen && event.key === "Escape") closeSearchPanel();
  });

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
    if (event.target !== host) {
      hideToolbar();
      if (panelOpen) closeSearchPanel();
    }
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
        openSearchPanel(text);
      }
    } catch (err) {
      toast(err.message || "Something broke.");
    }
  });

  // Selection is tracked in PAGE coordinates vertically, so dragging past
  // the viewport edge auto-scrolls the page and the selection keeps growing
  // downward (or upward) beyond one screen. Horizontally it stays in
  // viewport coordinates: width must fit the screen.
  let drag = null; // { startClientX, startPageY, clientX, clientY }
  let autoScrollFrame = null;

  function stopOverlay() {
    overlay.classList.remove("show");
    overlay.style.display = "none";
    box.style.display = "none";
    drag = null;
    if (autoScrollFrame) cancelAnimationFrame(autoScrollFrame);
    autoScrollFrame = null;
  }

  function startOverlay() {
    hideToolbar();
    overlay.style.display = "block";
    box.style.display = "none";
    requestAnimationFrame(() => overlay.classList.add("show"));
  }

  function pageRect() {
    const currentPageY = drag.clientY + window.scrollY;
    return {
      x: Math.min(drag.startClientX, drag.clientX),
      width: Math.abs(drag.clientX - drag.startClientX),
      y: Math.min(drag.startPageY, currentPageY),
      height: Math.abs(currentPageY - drag.startPageY),
    };
  }

  function renderBox() {
    if (!drag) return;
    const rect = pageRect();
    const viewTop = rect.y - window.scrollY;
    const top = Math.max(0, viewTop);
    const bottom = Math.min(innerHeight, viewTop + rect.height);
    Object.assign(box.style, {
      display: "block",
      left: `${rect.x}px`,
      top: `${top}px`,
      width: `${rect.width}px`,
      height: `${Math.max(0, bottom - top)}px`,
    });
    sizeLabel.textContent = `${Math.round(rect.width)} \u00d7 ${Math.round(rect.height)}`;
    // Keep the size label on screen when the box runs off the bottom edge.
    sizeLabel.style.bottom = viewTop + rect.height > innerHeight ? "6px" : "-30px";
  }

  function autoScrollStep() {
    if (!drag) return;
    const edge = 64;
    let speed = 0;
    if (drag.clientY > innerHeight - edge) {
      speed = Math.min(28, 4 + (drag.clientY - (innerHeight - edge)) / 2);
    } else if (drag.clientY < edge) {
      speed = -Math.min(28, 4 + (edge - drag.clientY) / 2);
    }
    if (speed !== 0) {
      window.scrollBy(0, speed);
      renderBox(); // mouse is still, but the page moved: selection grows
    }
    autoScrollFrame = requestAnimationFrame(autoScrollStep);
  }

  overlay.addEventListener("mousedown", (event) => {
    drag = {
      startClientX: event.clientX,
      startPageY: event.clientY + window.scrollY,
      clientX: event.clientX,
      clientY: event.clientY,
    };
    renderBox();
    if (autoScrollFrame) cancelAnimationFrame(autoScrollFrame);
    autoScrollFrame = requestAnimationFrame(autoScrollStep);
  });

  overlay.addEventListener("mousemove", (event) => {
    if (!drag) return;
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    renderBox();
  });

  // Mouse wheel while selecting: scroll the page, selection follows.
  overlay.addEventListener("wheel", (event) => {
    event.preventDefault();
    window.scrollBy(0, event.deltaY);
    if (drag) renderBox();
  }, { passive: false });

  overlay.addEventListener("mouseup", async (event) => {
    if (!drag) return;
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    const rect = pageRect();
    const restoreScrollY = window.scrollY;
    const viewport = { width: innerWidth, height: innerHeight };
    stopOverlay();
    if (rect.width < 8 || rect.height < 8) {
      toast("Area too small. Drag a real rectangle, genius.");
      return;
    }
    // Let the overlay actually disappear before the screenshot is taken.
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 60)));
    const fitsViewport =
      rect.height <= viewport.height &&
      rect.y >= restoreScrollY &&
      rect.y + rect.height <= restoreScrollY + viewport.height;
    try {
      let res;
      if (fitsViewport) {
        res = await chrome.runtime.sendMessage({
          type: "AREA_SELECTED",
          rect: { x: rect.x, y: rect.y - restoreScrollY, width: rect.width, height: rect.height },
          devicePixelRatio: window.devicePixelRatio || 1,
        });
      } else {
        toast("Capturing scrolling screenshot...", true);
        res = await chrome.runtime.sendMessage({
          type: "AREA_SELECTED_STITCHED",
          rect,
          devicePixelRatio: window.devicePixelRatio || 1,
          viewport,
          restoreScrollY,
        });
      }
      if (!res?.ok) throw new Error(res?.error || "Capture failed.");
      let copied = false;
      try {
        const blob = await (await fetch(res.dataUrl)).blob();
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        copied = true;
      } catch (_) { /* clipboard can refuse huge images; capture is still saved */ }
      toast(copied
        ? `Screenshot saved and copied (${res.width} \u00d7 ${res.height}).`
        : `Screenshot saved (${res.width} \u00d7 ${res.height}).`);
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

  // Fixed/sticky bars would repeat in every stitched tile, so hide them
  // during a scrolling capture and put them back afterwards.
  let hiddenFixed = [];
  function pageInfo() {
    return {
      ok: true,
      docHeight: Math.max(
        document.documentElement.scrollHeight,
        document.body?.scrollHeight || 0,
      ),
      viewport: { width: innerWidth, height: innerHeight },
      scrollY: window.scrollY,
      devicePixelRatio: window.devicePixelRatio || 1,
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "GET_PAGE_INFO") {
      sendResponse(pageInfo());
    } else if (message?.type === "PREPARE_STITCH") {
      hiddenFixed = [];
      const elements = document.body ? document.body.querySelectorAll("*") : [];
      for (const el of elements) {
        if (hiddenFixed.length >= 200) break;
        const position = getComputedStyle(el).position;
        if (position === "fixed" || position === "sticky") {
          hiddenFixed.push([el, el.style.visibility]);
          el.style.visibility = "hidden";
        }
      }
      sendResponse(pageInfo());
    } else if (message?.type === "SCROLL_TO") {
      window.scrollTo({ top: message.y, left: window.scrollX, behavior: "instant" });
      requestAnimationFrame(() => requestAnimationFrame(() => {
        setTimeout(() => sendResponse({ ok: true, scrollY: window.scrollY }), 90);
      }));
      return true; // async response
    } else if (message?.type === "FINISH_STITCH") {
      for (const [el, visibility] of hiddenFixed) el.style.visibility = visibility;
      hiddenFixed = [];
      if (typeof message.scrollY === "number") {
        window.scrollTo({ top: message.scrollY, left: window.scrollX, behavior: "instant" });
      }
      sendResponse({ ok: true });
    } else if (message?.type === "START_AREA_CAPTURE") {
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
