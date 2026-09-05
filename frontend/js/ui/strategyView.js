// Draft strategy notepad. Each strategy is a real .md file on disk
// (server-side, in data/strategies/ — see lib/storage.py) — the item's name
// IS its filename, so renaming/creating/deleting here just means sending
// the server the full desired list and letting it reconcile the directory
// to match. .txt/.rtf can still be uploaded (converted to plain text on the
// way in) but everything is saved back out as .md.
// Whichever strategy was active last time is what reopens by default
// (active is just part of the saved resource, same as everything else).
// A Write/Preview toggle (App.state.ui.strategyMode) swaps the raw
// textarea for a read-only rendered view via markdown.js, the same
// Write-vs-Preview split GitHub's editor uses rather than a live inline
// preview — simpler, and doesn't fight the textarea for focus.
(function () {
  window.App = window.App || {};

  function activeItem() {
    const { items, active } = App.state.strategies;
    return items.find((s) => s.name === active) || null;
  }

  // Avoids two strategies silently colliding into the same .txt file.
  function uniqueName(base, excludeItem) {
    const taken = new Set(
      App.state.strategies.items.filter((s) => s !== excludeItem).map((s) => s.name)
    );
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base} (${n})`)) n++;
    return `${base} (${n})`;
  }

  function render() {
    const { items } = App.state.strategies;
    let active = activeItem();
    if (!active && items.length) {
      App.state.strategies.active = items[0].name;
      active = items[0];
    }

    const select = document.getElementById('strategy-select');
    const nameInput = document.getElementById('strategy-name-input');
    const textarea = document.getElementById('strategy-textarea');
    const preview = document.getElementById('strategy-preview');
    const emptyEl = document.getElementById('strategy-empty');
    const deleteBtn = document.getElementById('strategy-delete-btn');
    const downloadBtn = document.getElementById('strategy-download-btn');
    const modeTabs = document.querySelectorAll('.strategy-mode-tab');

    select.innerHTML = items.map((s) => `
      <option value="${App.util.escapeHtml(s.name)}" ${s.name === App.state.strategies.active ? 'selected' : ''}>
        ${App.util.escapeHtml(s.name)}
      </option>`).join('');

    const hasActive = !!active;
    const mode = App.state.ui.strategyMode || 'write';
    const isPreview = hasActive && mode === 'preview';

    select.hidden = items.length === 0;
    nameInput.hidden = !hasActive;
    emptyEl.hidden = hasActive;
    deleteBtn.disabled = !hasActive;
    downloadBtn.disabled = !hasActive;
    modeTabs.forEach((btn) => {
      btn.disabled = !hasActive;
      btn.classList.toggle('active', btn.dataset.strategyMode === mode);
    });
    textarea.hidden = !hasActive || isPreview;
    preview.hidden = !isPreview;

    if (hasActive) {
      if (document.activeElement !== nameInput) nameInput.value = active.name;
      if (document.activeElement !== textarea) textarea.value = active.text || '';
      if (isPreview) preview.innerHTML = App.markdown.render(active.text);
    } else {
      nameInput.value = '';
      textarea.value = '';
    }
  }

  // Edits already autosave — this just makes that visible (see below) and
  // adds a manual Save button as a belt-and-suspenders option.
  let saveTimer = null;

  function setSaveStatus(text, cls) {
    const el = document.getElementById('strategy-save-status');
    if (!el) return;
    el.className = `status-msg strategy-save-status ${cls || ''}`.trim();
    el.textContent = text;
  }

  // Immediate save — also what the debounce below eventually calls.
  function save() {
    clearTimeout(saveTimer);
    saveTimer = null;
    setSaveStatus('Saving…', 'status-info');
    return App.stateApi.saveStrategiesNow()
      .then(() => setSaveStatus('✅ Saved', 'status-ok'))
      .catch(() => setSaveStatus('⚠️ Save failed — check your connection', 'status-warn'));
  }

  // Typing waits out a short pause before actually saving (so it's not
  // firing a request per keystroke), but the status label flips to
  // "Unsaved" immediately — never ambiguous whether the last edit made it
  // to disk. flushPending() below covers the tab closing mid-pause.
  function scheduleSave(delay = 500) {
    clearTimeout(saveTimer);
    setSaveStatus('● Unsaved changes', 'status-warn');
    saveTimer = setTimeout(save, delay);
  }

  // Last-chance flush if the tab closes/backgrounds mid-debounce.
  // sendBeacon (unlike fetch) is built to reliably complete during
  // unload; the server doesn't care about Content-Type, just the body
  // (see the matching flushPendingSaves() in state.js for notes/etc.).
  function flushPending() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    try {
      navigator.sendBeacon('/api/strategies', new Blob([JSON.stringify(App.state.strategies)], { type: 'application/json' }));
    } catch (e) { /* best effort — nothing more we can do during unload */ }
  }

  function onSelectChange(e) {
    App.state.strategies.active = e.target.value;
    save();
    render();
  }

  function onNameChange(e) {
    const active = activeItem();
    if (!active) return;
    const wasActive = App.state.strategies.active === active.name;
    const newName = uniqueName(e.target.value.trim() || 'Untitled', active);
    active.name = newName;
    if (wasActive) App.state.strategies.active = newName;
    save();
    render();
  }

  function onTextareaInput(e) {
    const active = activeItem();
    if (!active) return;
    active.text = e.target.value;
    scheduleSave();
  }

  function onNew() {
    const item = { name: uniqueName('Untitled Strategy'), text: '' };
    App.state.strategies.items.push(item);
    App.state.strategies.active = item.name;
    save();
    render();
    const nameInput = document.getElementById('strategy-name-input');
    nameInput.focus();
    nameInput.select();
  }

  function onDelete() {
    const active = activeItem();
    if (!active) return;
    if (!confirm(`Delete strategy "${active.name}"? This can't be undone.`)) return;
    const items = App.state.strategies.items;
    const idx = items.findIndex((s) => s.name === active.name);
    items.splice(idx, 1);
    App.state.strategies.active = items.length ? items[Math.min(idx, items.length - 1)].name : null;
    save();
    render();
  }

  function onUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = reader.result;
      // .rtf is a markup format (fonts/colors/control words), not plain
      // text — strip it down to the readable text rather than dumping the
      // raw markup into the notepad.
      const text = /\.rtf$/i.test(file.name) || App.util.looksLikeRtf(raw)
        ? App.util.rtfToText(raw)
        : raw;
      const baseName = file.name.replace(/\.[^./]+$/, '') || 'Uploaded Strategy';
      const item = { name: uniqueName(baseName), text };
      App.state.strategies.items.push(item);
      App.state.strategies.active = item.name;
      save();
      render();
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  function onModeTabClick(e) {
    const mode = e.target.dataset.strategyMode;
    if (!mode || App.state.ui.strategyMode === mode) return;
    App.state.ui.strategyMode = mode;
    render();
  }

  function onDownload() {
    const active = activeItem();
    if (!active) return;
    const blob = new Blob([active.text || ''], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.name}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function wireEvents() {
    document.getElementById('strategy-select').addEventListener('change', onSelectChange);
    document.getElementById('strategy-name-input').addEventListener('change', onNameChange);
    document.getElementById('strategy-textarea').addEventListener('input', onTextareaInput);
    document.getElementById('strategy-new-btn').addEventListener('click', onNew);
    document.getElementById('strategy-delete-btn').addEventListener('click', onDelete);
    document.getElementById('strategy-upload').addEventListener('change', onUpload);
    document.getElementById('strategy-download-btn').addEventListener('click', onDownload);
    document.getElementById('strategy-save-btn').addEventListener('click', save);
    document.querySelectorAll('.strategy-mode-tab').forEach((btn) => {
      btn.addEventListener('click', onModeTabClick);
    });
    window.addEventListener('beforeunload', flushPending);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushPending();
    });
  }

  App.ui = App.ui || {};
  App.ui.strategyView = { render, wireEvents };
})();
