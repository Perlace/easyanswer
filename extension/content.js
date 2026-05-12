(() => {
  const API      = 'http://localhost:5588/api/search';
  const SETTINGS = 'http://localhost:5588/api/settings';
  const DEBOUNCE = 220;

  let triggerStr = '//';

  let shadowHost = null;
  let shadowRoot = null;
  let popupEl = null;
  let listEl = null;

  let currentInput = null;
  let currentTrigger = null;
  let results = [];
  let selectedIdx = -1;
  let debounceTimer = null;

  function escRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  async function loadSettings() {
    try {
      const resp = await fetch(SETTINGS, { signal: AbortSignal.timeout(2000) });
      if (resp.ok) {
        const data = await resp.json();
        if (data.trigger) triggerStr = data.trigger;
      }
    } catch { /* API not running */ }
  }

  loadSettings();

  // ── Shadow DOM popup ─────────────────────────────────────────────────────────
  function initPopup() {
    if (shadowHost) return;

    shadowHost = document.createElement('div');
    shadowHost.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;';
    document.documentElement.appendChild(shadowHost);
    shadowRoot = shadowHost.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      .popup {
        display: none;
        position: fixed;
        background: #0a2540;
        border: 1px solid #1e3a50;
        border-radius: 14px;
        box-shadow: 0 16px 48px rgba(0,0,0,.7);
        min-width: 420px;
        max-width: 600px;
        max-height: 420px;
        overflow-y: auto;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        font-size: 15px;
        pointer-events: all;
        scrollbar-width: thin;
        scrollbar-color: #1e3a50 transparent;
      }
      .popup::-webkit-scrollbar { width: 4px; }
      .popup::-webkit-scrollbar-thumb { background: #1e3a50; border-radius: 99px; }

      .ea-item {
        display: flex;
        align-items: flex-start;
        gap: 14px;
        padding: 15px 18px;
        cursor: pointer;
        border-bottom: 1px solid #0f2035;
        transition: background .1s;
      }
      .ea-item:last-child { border-bottom: none; }
      .ea-item.active, .ea-item:hover { background: #152638; }

      .ea-icon { font-size: 21px; line-height: 1; padding-top: 2px; flex-shrink: 0; }

      .ea-body { flex: 1; min-width: 0; }
      .ea-title {
        color: #e2e8f0;
        font-weight: 600;
        font-size: 15px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .ea-trigger {
        font-size: 12px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 4px;
        font-family: monospace;
        flex-shrink: 0;
      }
      .ea-preview {
        color: #64748b;
        font-size: 13px;
        margin-top: 4px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ea-cat {
        color: #475569;
        font-size: 12px;
        white-space: nowrap;
        flex-shrink: 0;
        padding-top: 3px;
      }
      .ea-footer {
        padding: 8px 18px;
        color: #334155;
        font-size: 12px;
        text-align: center;
        border-top: 1px solid #0f2035;
      }
    `;

    popupEl = document.createElement('div');
    popupEl.className = 'popup';

    shadowRoot.appendChild(style);
    shadowRoot.appendChild(popupEl);
  }

  // ── Caret pixel position ─────────────────────────────────────────────────────
  function getCaretCoords(el) {
    // contenteditable: use Range.getBoundingClientRect on collapsed range at cursor
    if (el.isContentEditable || el.getAttribute?.('contenteditable') === 'true') {
      const sel = window.getSelection();
      if (!sel?.rangeCount) return null;
      const range = sel.getRangeAt(0).cloneRange();
      range.collapse(true);
      const rect = range.getBoundingClientRect();
      if (rect.height > 0) return { top: rect.bottom + 6, left: rect.left, lineH: rect.height };
      const pr = range.startContainer.parentElement?.getBoundingClientRect();
      return pr ? { top: pr.bottom + 6, left: pr.left, lineH: pr.height } : null;
    }

    // textarea / input: mirror div technique
    const position = el.selectionStart || 0;
    const computed = getComputedStyle(el);
    const lineH = parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) || 18;

    const mirror = document.createElement('div');
    const mirrorStyle = [
      'position:absolute', 'top:0', 'left:-99999px',
      'visibility:hidden', 'overflow:hidden',
      'white-space:pre-wrap', 'word-wrap:break-word', 'box-sizing:border-box',
      `width:${el.offsetWidth}px`,
      `font-style:${computed.fontStyle}`,
      `font-variant:${computed.fontVariant}`,
      `font-weight:${computed.fontWeight}`,
      `font-size:${computed.fontSize}`,
      `line-height:${computed.lineHeight}`,
      `font-family:${computed.fontFamily}`,
      `letter-spacing:${computed.letterSpacing}`,
      `padding-top:${computed.paddingTop}`,
      `padding-right:${computed.paddingRight}`,
      `padding-bottom:${computed.paddingBottom}`,
      `padding-left:${computed.paddingLeft}`,
      `border-top:${computed.borderTopWidth} solid transparent`,
      `border-right:${computed.borderRightWidth} solid transparent`,
      `border-bottom:${computed.borderBottomWidth} solid transparent`,
      `border-left:${computed.borderLeftWidth} solid transparent`,
    ].join(';');
    mirror.style.cssText = mirrorStyle;
    if (el.nodeName === 'INPUT') mirror.style.whiteSpace = 'nowrap';

    mirror.textContent = el.value.substring(0, position);
    const span = document.createElement('span');
    span.textContent = '​';
    mirror.appendChild(span);
    document.body.appendChild(mirror);

    const elRect = el.getBoundingClientRect();
    const caretTop  = elRect.top  + span.offsetTop  - el.scrollTop;
    const caretLeft = elRect.left + span.offsetLeft - el.scrollLeft;

    document.body.removeChild(mirror);

    return { top: caretTop + lineH + 4, left: caretLeft, lineH };
  }

  function showPopup(entries, inputEl, triggerInfo) {
    initPopup();
    results = entries;
    currentInput = inputEl;
    currentTrigger = triggerInfo;

    if (!entries.length) { hidePopup(); return; }

    listEl = document.createDocumentFragment();
    const items = entries.map((e, i) => {
      const item = document.createElement('div');
      item.className = 'ea-item' + (i === 0 ? ' active' : '');
      item.dataset.index = i;

      const color = e.cat_color || '#4dd0e1';
      item.innerHTML = `
        <div class="ea-icon">${e.cat_icon || '📋'}</div>
        <div class="ea-body">
          <div class="ea-title">
            ${escHtml(e.title)}
            ${e.trigger_key ? `<span class="ea-trigger" style="background:${color}22;color:${color};border:1px solid ${color}44">${escHtml(triggerStr)}${escHtml(e.trigger_key)}</span>` : ''}
          </div>
          <div class="ea-preview">${escHtml((e.content || '').substring(0, 80))}${(e.content || '').length > 80 ? '…' : ''}</div>
        </div>
        <div class="ea-cat">${escHtml(e.cat_name || '')}</div>
      `;

      item.addEventListener('mousedown', ev => {
        ev.preventDefault();
        selectResult(i);
      });
      item.addEventListener('mouseenter', () => {
        selectedIdx = i;
        updateHighlight();
      });

      return item;
    });

    const footer = document.createElement('div');
    footer.className = 'ea-footer';
    footer.textContent = '⚡ ↑↓ naviguer · Entrée insérer · Échap fermer';

    popupEl.innerHTML = '';
    items.forEach(i => popupEl.appendChild(i));
    popupEl.appendChild(footer);

    // Position near the caret, not the element bounding box
    const coords = getCaretCoords(inputEl);
    const fallbackRect = inputEl.getBoundingClientRect?.() || { bottom: 100, left: 100, top: 100 };

    const caretTop  = coords?.top  ?? fallbackRect.bottom + 6;
    const caretLeft = coords?.left ?? fallbackRect.left;
    const popupW = 430;
    const popupH = Math.min(entries.length * 70 + 36, 420);

    const spaceBelow = window.innerHeight - caretTop - 8;
    const spaceAbove = caretTop - (coords?.lineH ?? 18) - 14;

    const top  = spaceBelow >= popupH || spaceBelow >= spaceAbove
      ? caretTop
      : caretTop - (coords?.lineH ?? 18) - popupH - 8;

    const left = Math.min(caretLeft, window.innerWidth - popupW - 8);

    popupEl.style.top  = `${Math.max(4, top)}px`;
    popupEl.style.left = `${Math.max(4, left)}px`;
    popupEl.style.display = 'block';

    selectedIdx = 0;
    updateHighlight();
  }

  function hidePopup() {
    if (popupEl) popupEl.style.display = 'none';
    results = [];
    selectedIdx = -1;
    currentTrigger = null;
  }

  function updateHighlight() {
    if (!popupEl) return;
    popupEl.querySelectorAll('.ea-item').forEach((el, i) => {
      el.classList.toggle('active', i === selectedIdx);
    });
  }

  function selectResult(idx) {
    if (idx < 0 || idx >= results.length) return;
    const entry = results[idx];
    if (currentInput && currentTrigger) {
      replaceText(currentInput, currentTrigger, entry.content);
    }
    hidePopup();
  }

  // ── Text replacement ──────────────────────────────────────────────────────────
  function replaceText(el, info, content) {
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      const val = el.value;
      const newVal = val.substring(0, info.start) + content + val.substring(info.end);
      el.value = newVal;
      const pos = info.start + content.length;
      el.setSelectionRange(pos, pos);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      // contenteditable
      const node = info.node;
      const triggerStart = info.nodeOffset - info.queryLength - triggerStr.length;
      const range = document.createRange();
      range.setStart(node, Math.max(0, triggerStart));
      range.setEnd(node, info.nodeOffset);
      range.deleteContents();
      const textNode = document.createTextNode(content);
      range.insertNode(textNode);
      const newRange = document.createRange();
      newRange.setStartAfter(textNode);
      newRange.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(newRange);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // ── Trigger detection ─────────────────────────────────────────────────────────
  function extractTrigger(el) {
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      const val = el.value;
      const cursor = el.selectionStart;
      const before = val.substring(0, cursor);
      const match = before.match(new RegExp(escRegex(triggerStr) + '([^\\n]*)$'));
      if (!match || match[1].length === 0) return null;
      return { query: match[1], start: cursor - match[0].length, end: cursor };
    }

    if (el.isContentEditable || el.getAttribute?.('contenteditable') === 'true') {
      const sel = window.getSelection();
      if (!sel?.rangeCount) return null;
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType !== Node.TEXT_NODE) return null;
      const before = node.textContent.substring(0, range.startOffset);
      const match = before.match(new RegExp(escRegex(triggerStr) + '([^\\n]*)$'));
      if (!match || match[1].length === 0) return null;
      return { query: match[1], node, nodeOffset: range.startOffset, queryLength: match[1].length };
    }

    return null;
  }

  // ── Event handlers ────────────────────────────────────────────────────────────
  function onInput(e) {
    const el = e.target;
    const info = extractTrigger(el);
    if (!info) { hidePopup(); return; }

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => doSearch(info, el), DEBOUNCE);
  }

  function onKeydown(e) {
    if (!popupEl || popupEl.style.display === 'none') return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        selectedIdx = Math.min(selectedIdx + 1, results.length - 1);
        updateHighlight();
        break;
      case 'ArrowUp':
        e.preventDefault();
        selectedIdx = Math.max(selectedIdx - 1, 0);
        updateHighlight();
        break;
      case 'Enter':
        if (selectedIdx >= 0 && results.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          selectResult(selectedIdx);
        }
        break;
      case 'Tab':
        if (results.length > 0) {
          e.preventDefault();
          selectResult(selectedIdx >= 0 ? selectedIdx : 0);
        }
        break;
      case 'Escape':
        e.preventDefault();
        hidePopup();
        break;
    }
  }

  function onBlur() {
    // Delay to allow mousedown on popup items to fire first
    setTimeout(() => {
      if (popupEl && popupEl.style.display !== 'none') {
        hidePopup();
      }
    }, 180);
  }

  async function doSearch(info, el) {
    try {
      const resp = await fetch(`${API}?q=${encodeURIComponent(info.query)}`, {
        signal: AbortSignal.timeout(2000)
      });
      if (!resp.ok) return;
      const data = await resp.json();
      // Only show if the same element is still active
      if (document.activeElement === el || el.contains?.(document.activeElement)) {
        showPopup(data, el, info);
      }
    } catch {
      // API not running — fail silently
    }
  }

  // ── Attach listeners ──────────────────────────────────────────────────────────
  const SELECTOR = 'input:not([type]), input[type="text"], input[type="search"], textarea, [contenteditable="true"]';

  function attach(el) {
    if (el.__eaAttached) return;
    el.__eaAttached = true;
    el.addEventListener('input', onInput);
    el.addEventListener('keydown', onKeydown, true);
    el.addEventListener('blur', onBlur);
  }

  function attachAll(root) {
    root.querySelectorAll(SELECTOR).forEach(attach);
  }

  attachAll(document);

  new MutationObserver(mutations => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches?.(SELECTOR)) attach(node);
        attachAll(node);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  function escHtml(s) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
})();
