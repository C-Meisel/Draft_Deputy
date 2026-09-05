// Round-by-round strategy planner: Round/Pick are derived from league
// settings (same snake-draft math as My Picks), Positional Target and
// Player Targets are free text the user fills in ahead of the draft.
(function () {
  window.App = window.App || {};

  function entryForRound(round) {
    const plan = App.state.draftPlan;
    if (!plan[round]) plan[round] = { posTarget: '', targets: '' };
    return plan[round];
  }

  // Full re-render on every app state change would blow away focus/cursor
  // position while the user is mid-edit in one of these fields (renderAll()
  // fires on unrelated actions too, like drafting a player elsewhere). The
  // table only actually needs rebuilding when the round/pick math changes,
  // so skip it otherwise — typed values are already in state + on their way
  // to disk via the debounced save, no re-sync needed.
  function render() {
    const el = document.getElementById('planner-panel');
    const { settings } = App.state;
    const numTeams = settings.num_teams;
    const mySlot = App.draftActions.mySlot();
    const draftRounds = settings.draft_rounds;

    const sig = `${draftRounds}:${numTeams}:${mySlot}`;
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;

      let rows = '';
      for (let round = 1; round <= draftRounds; round++) {
        const overall = App.snakeDraft.overallForSlot(round, mySlot, numTeams);
        const entry = entryForRound(round);
        rows += `<tr>
          <td class="planner-round">${round}</td>
          <td class="planner-pick">${overall}</td>
          <td class="planner-postarget">
            <input type="text" class="planner-postarget-input" data-round="${round}" value="${App.util.escapeHtml(entry.posTarget)}" placeholder="e.g. RB/WR" />
          </td>
          <td class="planner-targets">
            <textarea class="planner-targets-input" data-round="${round}" placeholder="Player targets…">${App.util.escapeHtml(entry.targets)}</textarea>
          </td>
        </tr>`;
      }

      el.innerHTML = `<table class="planner-table">
        <thead><tr>
          <th class="planner-round">Rd</th>
          <th class="planner-pick">Pick</th>
          <th class="planner-postarget">Pos Target</th>
          <th class="planner-targets">Player Targets</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>`;

      el.querySelectorAll('.planner-postarget-input').forEach((input) => {
        input.addEventListener('input', onPosTargetInput);
      });
      el.querySelectorAll('.planner-targets-input').forEach((textarea) => {
        textarea.addEventListener('input', onTargetsInput);
      });
    }

    updateRoundHighlights(el);
    syncTargetsFromState(el);
  }

  // Keeps each round's Player Targets textarea in sync with state even when
  // the sig-skip above left the DOM untouched — needed because something
  // outside this panel (keeperPanel's auto-fill-into-planner, see
  // keeperActions.js) can mutate draftPlan[round].targets directly. Skips
  // whichever textarea the user is actively typing in so it never clobbers
  // their cursor/in-progress edit.
  function syncTargetsFromState(el) {
    el.querySelectorAll('.planner-targets-input').forEach((ta) => {
      if (ta === document.activeElement) return;
      const val = entryForRound(ta.dataset.round).targets;
      if (ta.value !== val) ta.value = val;
    });
  }

  // Runs on every render regardless of the sig-skip above — draftedTotal
  // changes far more often than the round/pick math does (every pick), and
  // toggling classes on existing rows never touches the inputs, so it's
  // safe to do unconditionally without risking focus/typed values.
  function updateRoundHighlights(el) {
    const pickState = App.draftActions.pickState();
    const currentRound = pickState.draftComplete ? null : pickState.round;
    el.querySelectorAll('tbody tr').forEach((tr, idx) => {
      const round = idx + 1;
      tr.classList.toggle('planner-row-current', round === currentRound);
      tr.classList.toggle('planner-row-past', currentRound === null ? true : round < currentRound);
    });
  }

  function onPosTargetInput(e) {
    entryForRound(e.target.dataset.round).posTarget = e.target.value;
    App.stateApi.saveDraftPlanDebounced();
    App.ui.draftSetupPanel.syncActiveSetup(); // keeps the active Draft Setup (if any) in sync — no-op otherwise
  }

  function onTargetsInput(e) {
    entryForRound(e.target.dataset.round).targets = e.target.value;
    App.stateApi.saveDraftPlanDebounced();
    App.ui.draftSetupPanel.syncActiveSetup();
  }

  App.ui = App.ui || {};
  App.ui.plannerPanel = { render, entryForRound };
})();
