// Bootstraps the app: loads persisted state from the server, wires
// one-time event listeners on static controls, and owns the top-level
// render() that re-renders every section after any state change.
(function () {
  window.App = window.App || {};

  function renderAll() {
    const hasRankings = !!(App.state.rankings && App.state.rankings.players && App.state.rankings.players.length);
    document.getElementById('empty-state').hidden = hasRankings;
    document.getElementById('app-content').hidden = !hasRankings;

    App.ui.settingsPanel.render(); // sidebar is always visible, rankings loaded or not
    App.ui.draftSetupPanel.render();
    App.ui.keeperPanel.render();

    if (!hasRankings) return;

    App.ui.statsBar.render();
    App.ui.ticker.render();
    App.ui.actionBar.render();
    App.ui.playerTable.render(); // renders the planner panel itself when that tab is active — see playerTable.js
    App.ui.myTeam.render();
    App.ui.myPicks.render();
    App.ui.playerTable.syncViewHeights();
  }

  function wireTeamTabs() {
    document.querySelectorAll('#team-tabs .tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        App.state.ui.activeTeamTab = btn.dataset.teamTab;
        document.querySelectorAll('#team-tabs .tab').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('my-team-panel').hidden = btn.dataset.teamTab !== 'myteam';
        document.getElementById('my-picks-panel').hidden = btn.dataset.teamTab !== 'mypicks';
      });
    });
  }

  function wireActionButtons() {
    document.getElementById('draft-btn').addEventListener('click', () => App.draftActions.draftSelected());
    document.getElementById('undo-btn').addEventListener('click', () => App.draftActions.undoSelected());
  }

  // Enter drafts whichever player is currently highlighted — but only when
  // the user isn't typing somewhere (search box, notes, keeper inputs,
  // strategy textarea, etc.) or a modal is open, so it doesn't hijack Enter
  // from its normal job in those fields. draftSelected() already no-ops
  // safely with nothing selected/already drafted/pending-keeper, so no need
  // to duplicate those checks here.
  function wireDraftShortcut() {
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const active = document.activeElement;
      const typingTags = ['INPUT', 'TEXTAREA', 'SELECT'];
      if (active && (typingTags.includes(active.tagName) || active.isContentEditable)) return;
      if (!document.getElementById('notes-modal').hidden) return;
      if (!document.getElementById('keeper-modal').hidden) return;
      App.draftActions.draftSelected();
    });
  }

  async function boot() {
    await App.stateApi.loadAll();
    App.stateApi.onRender(renderAll);
    App.draftActions.runKeeperAutoFill(); // in case keepers cover pick 1 already

    App.ui.playerTable.wireEvents();
    App.ui.settingsPanel.wireEvents();
    App.ui.draftSetupPanel.wireEvents();
    App.ui.notesModal.wireEvents();
    App.ui.strategyView.wireEvents();
    App.ui.keeperPanel.wireEvents();
    App.ui.notesLegend.render(); // static — no state dependency, so it's not part of renderAll()
    App.ui.sidebarToggle.wireEvents();
    wireTeamTabs();
    wireActionButtons();
    wireDraftShortcut();
    window.addEventListener('resize', () => App.ui.playerTable.syncViewHeights());
    // Last-chance flush of any debounced save still waiting out its pause
    // when the tab closes/refreshes/backgrounds — see flushPendingSaves().
    window.addEventListener('beforeunload', App.stateApi.flushPendingSaves);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') App.stateApi.flushPendingSaves();
    });

    renderAll();
  }

  boot();
})();
