(function () {
  window.App = window.App || {};

  function render() {
    const el = document.getElementById('stats-bar');
    const { draft, settings } = App.state;
    const draftedTotal = draft.picks.length;
    const round = Math.floor(draftedTotal / settings.num_teams) + 1;

    const byId = App.stateApi.playersById();
    let wr = 0;
    let rb = 0;
    for (const pick of draft.picks) {
      const p = byId.get(pick.playerId);
      if (!p) continue;
      if (p.posGroup === 'WR') wr++;
      if (p.posGroup === 'RB') rb++;
    }

    el.innerHTML = `
      <div class="stat"><div class="stat-label">Round</div><div class="stat-value">${round}</div></div>
      <div class="stat"><div class="stat-label">Pick #</div><div class="stat-value">${draftedTotal + 1}</div></div>
      <div class="stat"><div class="stat-label">WRs Taken</div><div class="stat-value">${wr}</div></div>
      <div class="stat"><div class="stat-label">RBs Taken</div><div class="stat-value">${rb}</div></div>
    `;
  }

  App.ui = App.ui || {};
  App.ui.statsBar = { render };
})();
