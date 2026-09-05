(function () {
  window.App = window.App || {};

  function render() {
    const el = document.getElementById('my-team-panel');
    const cfg = App.state.settings.roster_config;
    const myTeam = App.stateApi.myTeamPlayers();
    const slots = App.rosterFill.fillRosterSlots(myTeam, cfg);
    const filled = slots.filter(([, p]) => p).length;

    const rowsHtml = slots.map(([label, p]) => {
      if (!p) {
        return `<div class="roster-row">
          <div class="roster-pos">${label}</div>
          <div class="roster-player empty">Empty</div>
          <div class="roster-bye">-</div>
          <div class="roster-remove-spacer"></div>
        </div>`;
      }
      return `<div class="roster-row">
        <div class="roster-pos">${label}</div>
        <div class="roster-player">
          <div class="roster-player-name">${App.util.escapeHtml(p.name)}</div>
          <div class="roster-player-sub">${App.util.escapeHtml(p.team)} · ${App.util.escapeHtml(p.pos)}</div>
        </div>
        <div class="roster-bye">${App.util.escapeHtml(String(p.bye))}</div>
        <button class="roster-remove" data-player-id="${p.playerId}" title="Remove">✕</button>
      </div>`;
    }).join('');

    const exportBtn = myTeam.length
      ? `<button id="export-team-btn" class="btn btn-secondary full-width">⬇ Export My Team (.xlsx)</button>`
      : '';

    el.innerHTML = `
      <div class="roster-list">${rowsHtml}</div>
      <hr />
      <div class="status-msg">Roster: <strong>${filled} / ${slots.length}</strong> players</div>
      ${exportBtn}
    `;

    el.querySelectorAll('.roster-remove').forEach((btn) => {
      btn.addEventListener('click', () => App.draftActions.undoPlayerId(btn.dataset.playerId));
    });
    const exportEl = document.getElementById('export-team-btn');
    if (exportEl) exportEl.addEventListener('click', () => exportTeamWorkbook(myTeam));
  }

  function myTeamRows(myTeam) {
    const rows = [['Player', 'Team', 'Pos', 'Pos Group', 'Rank', 'Tier', 'Bye']];
    for (const p of myTeam) rows.push([p.name, p.team, p.pos, p.posGroup, p.rk, p.tier, p.bye]);
    return rows;
  }

  // One row per pick of mine, with a running count of how many RBs/WRs the
  // whole league had already taken *before* that pick landed — the same
  // number the live "RBs Taken"/"WRs Taken" stat bar would've shown you at
  // the moment you were on the clock for it. Mirrors what the user said
  // they'd been tracking by hand.
  function rbWrTrackerRows() {
    const { draft, settings } = App.state;
    const byId = App.stateApi.playersById();
    const numTeams = settings.num_teams;
    let rbTaken = 0;
    let wrTaken = 0;
    const rows = [['Round', 'Pick #', 'Player', 'Pos', 'RBs Taken', 'WRs Taken']];

    draft.picks.forEach((pick, idx) => {
      const player = byId.get(pick.playerId);
      if (pick.status === 'mine') {
        const round = Math.floor(idx / numTeams) + 1;
        rows.push([round, idx + 1, player ? player.name : pick.playerId, player ? player.pos : '', rbTaken, wrTaken]);
      }
      if (player) {
        if (player.posGroup === 'RB') rbTaken++;
        if (player.posGroup === 'WR') wrTaken++;
      }
    });

    return rows;
  }

  function exportTeamWorkbook(myTeam) {
    const blob = App.xlsx.build([
      { name: 'My Team', rows: myTeamRows(myTeam) },
      { name: 'RB WR Tracker', rows: rbWrTrackerRows() },
    ]);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my_ff_team.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  }

  App.ui = App.ui || {};
  App.ui.myTeam = { render };
})();
