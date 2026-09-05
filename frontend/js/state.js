// Central in-memory app state + persistence + render triggering.
(function () {
  window.App = window.App || {};

  const state = {
    settings: null,  // {team_names, my_team_idx, num_teams, draft_rounds, roster_config}
    draft: null,     // {picks: [{playerId, status}]}
    notes: null,     // {playerId: {text, updatedAt}}
    rankings: null,  // {uploadedAt, sourceFilename, players: [...]}
    projections: null, // {uploadedAt, sourceFilename, rows: [{name, team, points}]} — optional, see projections.js
    strategies: null, // {active, items: [{name, text, updatedAt}]} — one real .md file per item
    draftPlan: null, // {"<round>": {posTarget, targets}}
    keepers: null, // {enabled, active, items: [{name, updatedAt, keepers: [{teamIdx, playerId, playerName, team, round}]}]}
    draftSetups: null, // {active, items: [{name, updatedAt, settings, draftPlan, rankings}]} — a saved snapshot of everything pre-draft
    ui: {
      selectedPlayerId: null,
      search: '',
      showGone: false,
      showMine: false,
      activePos: 'All',
      activeTeamTab: 'myteam',
      tableMode: 'list',
      strategyMode: 'write', // 'write' | 'preview' — rendered Markdown view of the active strategy
      sortColumn: 'rk', // 'rk' | 'ecrVsAdp' | 'projPts' — list view's Excel-style column sort
      sortDir: 'asc', // 'asc' | 'desc'
      posSortColumn: 'posRank', // 'posRank' | 'projPts' — position view's own column sort (independent of the above)
      posSortDir: 'asc', // 'asc' | 'desc' — default is rank-1-at-top; see playerTable.js's POS_SORT_DEFAULT_DIR
    },
  };

  let renderFn = () => {};
  function onRender(fn) { renderFn = fn; }
  function render() { renderFn(); }

  async function loadAll() {
    const [settings, draft, notes, rankings, projections, strategies, draftPlan, keepers, draftSetups] = await Promise.all([
      App.api.getResource('settings'),
      App.api.getResource('draft'),
      App.api.getResource('notes'),
      App.api.getResource('rankings'),
      App.api.getResource('projections'),
      App.api.getResource('strategies'),
      App.api.getResource('draftPlan'),
      App.api.getResource('keepers'),
      App.api.getResource('draftSetups'),
    ]);
    state.settings = settings;
    state.draft = draft;
    state.notes = notes;
    state.rankings = rankings;
    state.projections = projections;
    state.strategies = strategies;
    state.draftPlan = draftPlan;
    state.keepers = keepers;
    state.draftSetups = draftSetups;
  }

  function saveSettings() { return App.api.postResource('settings', state.settings); }
  function saveDraft() { return App.api.postResource('draft', state.draft); }
  function saveRankings() { return App.api.postResource('rankings', state.rankings); }
  function saveProjections() { return App.api.postResource('projections', state.projections); }

  let notesSaveTimer = null;
  function saveNotesDebounced(delay = 500) {
    clearTimeout(notesSaveTimer);
    notesSaveTimer = setTimeout(() => {
      App.api.postResource('notes', state.notes);
    }, delay);
  }
  function saveNotesNow() {
    clearTimeout(notesSaveTimer);
    return App.api.postResource('notes', state.notes);
  }

  // No debounced variant here — strategyView.js owns its own debounce
  // (plus a visible save-status indicator and its own beforeunload flush)
  // since it's the one resource with save UI to keep in sync.
  function saveStrategiesNow() {
    return App.api.postResource('strategies', state.strategies);
  }

  let draftPlanSaveTimer = null;
  function saveDraftPlanDebounced(delay = 500) {
    clearTimeout(draftPlanSaveTimer);
    draftPlanSaveTimer = setTimeout(() => {
      App.api.postResource('draftPlan', state.draftPlan);
    }, delay);
  }
  function saveDraftPlanNow() {
    clearTimeout(draftPlanSaveTimer);
    return App.api.postResource('draftPlan', state.draftPlan);
  }

  let keepersSaveTimer = null;
  function saveKeepersDebounced(delay = 500) {
    clearTimeout(keepersSaveTimer);
    keepersSaveTimer = setTimeout(() => {
      App.api.postResource('keepers', state.keepers);
    }, delay);
  }
  function saveKeepersNow() {
    clearTimeout(keepersSaveTimer);
    return App.api.postResource('keepers', state.keepers);
  }

  // No debounce — draftSetups only ever changes on an explicit button
  // click (Save/Load/New/Delete/rename), never from continuous typing.
  function saveDraftSetupsNow() {
    return App.api.postResource('draftSetups', state.draftSetups);
  }

  // Debounced saves wait out a pause in typing before actually POSTing —
  // if the tab closes/refreshes/backgrounds mid-pause, that last save
  // would never fire. sendBeacon (unlike fetch) is specifically designed
  // to reliably complete a request during unload, so this is called from
  // main.js on 'beforeunload'/'visibilitychange' as a last-chance flush
  // of whatever's still pending. A plain JSON POST works here because the
  // server (lib/http_handler.py) never looks at Content-Type — it just
  // reads the body — so sendBeacon's own default type is fine.
  // (Strategies has its own matching flushPending() in strategyView.js —
  // see the comment on saveStrategiesNow above.)
  function flushPendingSaves() {
    const beacon = (name, data) => {
      try {
        navigator.sendBeacon(`/api/${name}`, new Blob([JSON.stringify(data)], { type: 'application/json' }));
      } catch (e) { /* best effort — nothing more we can do during unload */ }
    };
    if (notesSaveTimer) { clearTimeout(notesSaveTimer); notesSaveTimer = null; beacon('notes', state.notes); }
    if (draftPlanSaveTimer) { clearTimeout(draftPlanSaveTimer); draftPlanSaveTimer = null; beacon('draftPlan', state.draftPlan); }
    if (keepersSaveTimer) { clearTimeout(keepersSaveTimer); keepersSaveTimer = null; beacon('keepers', state.keepers); }
  }

  // ── Derived lookups (small dataset — recomputing on demand is cheap) ────
  function playersById() {
    const map = new Map();
    for (const p of state.rankings.players) map.set(p.playerId, p);
    return map;
  }

  function draftedStatusMap() {
    const map = new Map();
    for (const pick of state.draft.picks) map.set(pick.playerId, pick.status);
    return map;
  }

  function myTeamPlayers() {
    const byId = playersById();
    const team = [];
    for (const pick of state.draft.picks) {
      if (pick.status === 'mine') {
        const p = byId.get(pick.playerId);
        if (p) team.push(p);
      }
    }
    return team;
  }

  App.state = state;
  App.stateApi = {
    onRender, render, loadAll,
    saveSettings, saveDraft, saveRankings, saveProjections, saveNotesDebounced, saveNotesNow,
    saveStrategiesNow,
    saveDraftPlanDebounced, saveDraftPlanNow,
    saveKeepersDebounced, saveKeepersNow,
    saveDraftSetupsNow,
    flushPendingSaves,
    playersById, draftedStatusMap, myTeamPlayers,
  };
})();
