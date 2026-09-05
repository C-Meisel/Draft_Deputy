(function () {
  window.App = window.App || {};

  function render() {
    const draftBtn = document.getElementById('draft-btn');
    const undoBtn = document.getElementById('undo-btn');
    const infoEl = document.getElementById('action-info');

    const selectedId = App.state.ui.selectedPlayerId;
    const byId = App.stateApi.playersById();
    const statusMap = App.stateApi.draftedStatusMap();
    const selectedStatus = selectedId ? statusMap.get(selectedId) : undefined;
    const pendingKeeper = selectedId && App.keeperActions.isPendingKeeper(selectedId);

    draftBtn.disabled = !selectedId || selectedStatus !== undefined || pendingKeeper;
    undoBtn.disabled = !selectedId || selectedStatus === undefined;

    if (selectedId) {
      const player = byId.get(selectedId);
      infoEl.innerHTML = `<strong>${App.util.escapeHtml(player ? player.name : selectedId)}</strong>`;
    } else {
      infoEl.innerHTML = `<span class="muted">☝️ Click a player in the table below, then press Draft.</span>`;
    }
  }

  App.ui = App.ui || {};
  App.ui.actionBar = { render };
})();
