// "Draft Setup" — one named, saveable bundle of everything you'd
// configure *before* a draft: league/team/roster settings, the planner,
// the rankings file, and the (optional) projections file.
//
// Load/New/Delete/switching-which-setup-is-active only ever happen on a
// real button click — never implicitly from just browsing the dropdown,
// since Load overwrites your current settings/rankings/projections. But
// once a setup IS active, further edits auto-sync into it (see
// syncActiveSetup(), called from settingsPanel.js and plannerPanel.js after
// every settings/roster/planner/rankings/projections change) — so picking
// up where you left off with a named setup doesn't mean manually
// re-clicking Save after every tweak.
//
// Draft picks, notes, keepers, and strategies are intentionally excluded:
// they already have their own save story, and picks especially shouldn't
// get silently discarded by loading a setup.
(function () {
  window.App = window.App || {};

  function activeItem() {
    const d = App.state.draftSetups;
    if (!d) return null;
    return d.items.find((i) => i.name === d.active) || null;
  }

  function uniqueName(base, excludeItem) {
    const taken = new Set(
      App.state.draftSetups.items.filter((i) => i !== excludeItem).map((i) => i.name)
    );
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base} (${n})`)) n++;
    return `${base} (${n})`;
  }

  function deepClone(v) { return JSON.parse(JSON.stringify(v)); }

  function setStatus(text, cls) {
    const el = document.getElementById('draft-setup-status');
    if (!el) return;
    el.className = `status-msg strategy-save-status ${cls || ''}`.trim();
    el.textContent = text;
  }

  function render() {
    const d = App.state.draftSetups;
    if (!d) return;

    const item = activeItem();
    const select = document.getElementById('draft-setup-select');
    const nameInput = document.getElementById('draft-setup-name-input');
    const emptyEl = document.getElementById('draft-setup-empty');
    const saveBtn = document.getElementById('draft-setup-save-btn');
    const loadBtn = document.getElementById('draft-setup-load-btn');
    const deleteBtn = document.getElementById('draft-setup-delete-btn');

    select.innerHTML = d.items.map((i) => `
      <option value="${App.util.escapeHtml(i.name)}" ${i.name === d.active ? 'selected' : ''}>
        ${App.util.escapeHtml(i.name)}
      </option>`).join('');

    const hasActive = !!item;
    select.hidden = d.items.length === 0;
    nameInput.hidden = !hasActive;
    emptyEl.hidden = hasActive;
    saveBtn.disabled = !hasActive;
    loadBtn.disabled = !hasActive;
    deleteBtn.disabled = !hasActive;

    if (hasActive && document.activeElement !== nameInput) nameInput.value = item.name;
    if (!hasActive) nameInput.value = '';
  }

  function persist() { return App.stateApi.saveDraftSetupsNow(); }

  // Keeps the active setup in sync with live edits — settingsPanel.js and
  // plannerPanel.js call this after every settings/roster/planner/rankings
  // change. A no-op if no setup is active (never auto-creates one), so
  // nothing gets silently saved anywhere until you've explicitly picked a
  // setup to keep in sync with via +New/Load. Debounced the same way
  // strategyView.js debounces typing, with its own visible status and its
  // own beforeunload flush for the same reason: this resource isn't one of
  // the ones state.js's central flushPendingSaves() already tracks.
  let syncTimer = null;

  function syncActiveSetup(delay = 500) {
    const item = activeItem();
    if (!item) return;
    clearTimeout(syncTimer);
    setStatus(`● Unsaved changes to "${item.name}"`, 'status-warn');
    syncTimer = setTimeout(() => {
      syncTimer = null;
      item.settings = deepClone(App.state.settings);
      item.draftPlan = deepClone(App.state.draftPlan);
      item.rankings = deepClone(App.state.rankings);
      item.projections = deepClone(App.state.projections);
      item.updatedAt = new Date().toISOString();
      setStatus('Saving…', 'status-info');
      persist()
        .then(() => setStatus(`✅ Synced to "${item.name}"`, 'status-ok'))
        .catch(() => setStatus('⚠️ Sync failed — check your connection', 'status-warn'));
    }, delay);
  }

  function flushPending() {
    if (!syncTimer) return;
    clearTimeout(syncTimer);
    syncTimer = null;
    const item = activeItem();
    if (!item) return;
    item.settings = deepClone(App.state.settings);
    item.draftPlan = deepClone(App.state.draftPlan);
    item.rankings = deepClone(App.state.rankings);
    item.projections = deepClone(App.state.projections);
    item.updatedAt = new Date().toISOString();
    try {
      navigator.sendBeacon('/api/draftSetups', new Blob([JSON.stringify(App.state.draftSetups)], { type: 'application/json' }));
    } catch (e) { /* best effort — nothing more we can do during unload */ }
  }

  function onSelectChange(e) {
    App.state.draftSetups.active = e.target.value;
    persist();
    setStatus('', '');
    render();
  }

  function onNameChange(e) {
    const item = activeItem();
    if (!item) return;
    const wasActive = App.state.draftSetups.active === item.name;
    const newName = uniqueName(e.target.value.trim() || 'Untitled Setup', item);
    item.name = newName;
    if (wasActive) App.state.draftSetups.active = newName;
    persist();
    render();
  }

  function onNew() {
    // Settings/rankings/projections carry over from whatever's currently
    // active — reasonable to reuse across leagues (same roster format, same
    // uploaded files). Two things don't, though, because they're specific
    // to one particular league rather than a format you'd want to reuse:
    // the round planner (round-by-round targets are draft/strategy-specific)
    // and team names (your actual leaguemates' names from the last league
    // shouldn't silently carry into a brand new one).
    App.state.draftPlan = {};
    App.stateApi.saveDraftPlanNow();

    const n = App.state.settings.num_teams;
    App.state.settings.team_names = Array.from({ length: n }, (_, i) => `Team ${i + 1}`);
    App.stateApi.saveSettings();

    const item = {
      name: uniqueName('Untitled Setup'),
      updatedAt: new Date().toISOString(),
      settings: deepClone(App.state.settings),
      draftPlan: {},
      rankings: deepClone(App.state.rankings),
      projections: deepClone(App.state.projections),
    };
    App.state.draftSetups.items.push(item);
    App.state.draftSetups.active = item.name;
    persist()
      .then(() => setStatus('✅ Saved as new setup', 'status-ok'))
      .catch(() => setStatus('⚠️ Save failed — check your connection', 'status-warn'));
    render();
    App.stateApi.render(); // refresh the Round planner tab and Team Settings' name inputs too, in case either's currently showing
    const nameInput = document.getElementById('draft-setup-name-input');
    nameInput.focus();
    nameInput.select();
  }

  function onSave() {
    const item = activeItem();
    if (!item) return;
    item.settings = deepClone(App.state.settings);
    item.draftPlan = deepClone(App.state.draftPlan);
    item.rankings = deepClone(App.state.rankings);
    item.projections = deepClone(App.state.projections);
    item.updatedAt = new Date().toISOString();
    persist()
      .then(() => setStatus(`✅ Saved to "${item.name}"`, 'status-ok'))
      .catch(() => setStatus('⚠️ Save failed — check your connection', 'status-warn'));
  }

  function onLoad() {
    const item = activeItem();
    if (!item) return;
    if (!confirm(
      `Load "${item.name}"? This replaces your current league/roster settings, planner, and rankings/projections files — ` +
      `and resets the current draft (drafted players are tied to the rankings that were loaded when they were picked).`
    )) return;

    App.state.settings = deepClone(item.settings);
    App.state.draftPlan = deepClone(item.draftPlan);
    App.state.rankings = deepClone(item.rankings);
    // item.projections may not exist on a setup saved before this field
    // existed — fall back to "nothing uploaded" rather than clobbering
    // state.projections with undefined.
    App.state.projections = item.projections
      ? deepClone(item.projections)
      : { uploadedAt: null, sourceFilename: null, rows: [] };
    App.state.draft.picks = [];
    App.state.ui.selectedPlayerId = null;

    // Run before the saves below (not after) so state.draft is already
    // final — including any round-1 keeper picks that now apply under the
    // loaded settings — by the time saveDraft() captures it. Doing this
    // after would risk two draft saves racing, with the empty-picks one
    // possibly landing last and silently dropping the auto-filled keeper.
    App.draftActions.runKeeperAutoFill();

    Promise.all([
      App.stateApi.saveSettings(),
      App.stateApi.saveDraftPlanNow(),
      App.stateApi.saveRankings(),
      App.stateApi.saveProjections(),
      App.stateApi.saveDraft(),
    ])
      .then(() => setStatus(`✅ Loaded "${item.name}"`, 'status-ok'))
      .catch(() => setStatus('⚠️ Load saved locally but failed to sync — check your connection', 'status-warn'));

    App.stateApi.render();
  }

  function onDelete() {
    const item = activeItem();
    if (!item) return;
    if (!confirm(`Delete saved setup "${item.name}"? This can't be undone.`)) return;
    const items = App.state.draftSetups.items;
    const idx = items.findIndex((i) => i.name === item.name);
    items.splice(idx, 1);
    App.state.draftSetups.active = items.length ? items[Math.min(idx, items.length - 1)].name : null;
    persist();
    setStatus('', '');
    render();
  }

  function wireEvents() {
    document.getElementById('draft-setup-select').addEventListener('change', onSelectChange);
    document.getElementById('draft-setup-name-input').addEventListener('change', onNameChange);
    document.getElementById('draft-setup-new-btn').addEventListener('click', onNew);
    document.getElementById('draft-setup-save-btn').addEventListener('click', onSave);
    document.getElementById('draft-setup-load-btn').addEventListener('click', onLoad);
    document.getElementById('draft-setup-delete-btn').addEventListener('click', onDelete);
    window.addEventListener('beforeunload', flushPending);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushPending();
    });
  }

  App.ui = App.ui || {};
  App.ui.draftSetupPanel = { render, wireEvents, syncActiveSetup };
})();
