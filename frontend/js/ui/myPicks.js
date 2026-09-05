(function () {
  window.App = window.App || {};

  function render() {
    const el = document.getElementById('my-picks-panel');
    const { settings, draft } = App.state;
    const byId = App.stateApi.playersById();
    const numTeams = settings.num_teams;
    const mySlot = settings.my_team_idx + 1;

    // overall pick number (= 1-based position in draft.picks) -> playerId, mine only
    const myPicksByOverall = {};
    draft.picks.forEach((pick, idx) => {
      if (pick.status === 'mine') myPicksByOverall[idx + 1] = pick.playerId;
    });

    let rows = '';
    for (let round = 1; round <= settings.draft_rounds; round++) {
      const overall = App.snakeDraft.overallForSlot(round, mySlot, numTeams);
      const playerId = myPicksByOverall[overall];
      const player = playerId ? byId.get(playerId) : null;
      rows += `<tr>
        <td>${round}</td>
        <td>${overall}</td>
        <td>${player ? App.util.escapeHtml(player.name) : ''}</td>
        <td>${player ? App.util.escapeHtml(player.pos) : ''}</td>
      </tr>`;
    }

    el.innerHTML = `<table class="mypicks-table">
      <thead><tr><th>Rd</th><th>Pick</th><th>Player</th><th>Pos</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  App.ui = App.ui || {};
  App.ui.myPicks = { render };
})();
