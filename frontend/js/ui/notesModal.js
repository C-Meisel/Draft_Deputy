// Note editor panel, opened by clicking a player's name in the table.
// Typing never triggers a full app re-render (that would fight the
// textarea's focus/cursor) — it updates in-memory state, the one visible
// quick-glance icon cell directly, and a debounced save, independently.
(function () {
  window.App = window.App || {};

  let openPlayerId = null;

  function open(playerId) {
    openPlayerId = playerId;
    const player = App.stateApi.playersById().get(playerId);
    document.getElementById('notes-modal-title').textContent = player ? player.name : playerId;
    document.getElementById('notes-textarea').value = App.notes.getNote(playerId);
    document.getElementById('notes-modal').hidden = false;
    document.getElementById('notes-textarea').focus();
  }

  function close() {
    if (openPlayerId) {
      App.stateApi.saveNotesNow();
      App.ui.playerTable.updateRowIcon(openPlayerId, App.notes.getNote(openPlayerId));
    }
    openPlayerId = null;
    document.getElementById('notes-modal').hidden = true;
  }

  function onInput(e) {
    if (!openPlayerId) return;
    const text = e.target.value;
    App.notes.setNote(openPlayerId, text);
    App.ui.playerTable.updateRowIcon(openPlayerId, text);
    App.stateApi.saveNotesDebounced();
  }

  function wireEvents() {
    document.getElementById('notes-textarea').addEventListener('input', onInput);
    document.getElementById('notes-close-btn').addEventListener('click', close);
    document.getElementById('notes-modal').addEventListener('click', (e) => {
      if (e.target.id === 'notes-modal') close(); // click on the overlay backdrop
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !document.getElementById('notes-modal').hidden) close();
    });
  }

  App.ui = App.ui || {};
  App.ui.notesModal = { open, close, wireEvents };
})();
