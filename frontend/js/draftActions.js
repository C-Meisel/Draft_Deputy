// Draft/undo mutations against in-memory state, plus persistence + re-render.
(function () {
  window.App = window.App || {};

  function mySlot() {
    return App.state.settings.my_team_idx + 1;
  }

  function pickState() {
    return App.snakeDraft.currentPickState({
      draftedTotal: App.state.draft.picks.length,
      numTeams: App.state.settings.num_teams,
      mySlot: mySlot(),
      draftRounds: App.state.settings.draft_rounds,
    });
  }

  function selectPlayer(playerId) {
    App.state.ui.selectedPlayerId = playerId;
    App.stateApi.render();
  }

  // Runs the keeper auto-fill loop and persists the draft if it changed
  // anything. Called after every mutation to draft.picks so a keeper pick
  // lands the instant it becomes that team's turn. Returns whether it
  // changed anything, in case a caller wants to skip a redundant save.
  function runKeeperAutoFill() {
    const changed = App.keeperActions.autoFillKeeperPicks();
    if (changed) App.stateApi.saveDraft();
    return changed;
  }

  function draftSelected() {
    const playerId = App.state.ui.selectedPlayerId;
    if (!playerId) return;
    const already = App.state.draft.picks.some((p) => p.playerId === playerId);
    if (already) return;
    // Reserved for a future keeper round — locked until keeperActions.js
    // drafts it automatically at that round, so nobody can snipe it early.
    if (App.keeperActions.isPendingKeeper(playerId)) return;
    const status = pickState().isMyPick ? 'mine' : 'other';
    App.state.draft.picks.push({ playerId, status });
    runKeeperAutoFill();
    App.stateApi.saveDraft();
    App.stateApi.render();
  }

  function undoPlayerId(playerId) {
    App.state.draft.picks = App.state.draft.picks.filter((p) => p.playerId !== playerId);
    runKeeperAutoFill();
    App.stateApi.saveDraft();
    App.stateApi.render();
  }

  function undoSelected() {
    if (!App.state.ui.selectedPlayerId) return;
    undoPlayerId(App.state.ui.selectedPlayerId);
  }

  function resetDraft() {
    App.state.draft.picks = [];
    App.state.ui.selectedPlayerId = null;
    runKeeperAutoFill();
    App.stateApi.saveDraft();
    App.stateApi.render();
  }

  App.draftActions = {
    mySlot, pickState, selectPlayer, draftSelected, undoPlayerId, undoSelected, resetDraft,
    runKeeperAutoFill,
  };
})();
