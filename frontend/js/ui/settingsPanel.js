(function () {
  window.App = window.App || {};

  const ROSTER_FIELDS = [
    ['QB', 0, 5], ['RB', 0, 8], ['WR', 0, 8], ['TE', 0, 4],
    ['FLEX', 0, 4], ['DST', 0, 2], ['K', 0, 2], ['BE', 0, 12],
  ];

  function render() {
    renderFileStatus();
    renderProjectionsStatus();

    const settings = App.state.settings;
    const hasPicks = App.state.draft.picks.length > 0;

    document.getElementById('num-teams-input').value = settings.num_teams;
    document.getElementById('draft-rounds-input').value = settings.draft_rounds;
    document.getElementById('num-teams-input').disabled = hasPicks;
    document.getElementById('draft-rounds-input').disabled = hasPicks;
    document.getElementById('settings-lock-note').hidden = !hasPicks;

    renderTeamSettings(hasPicks);
    renderRosterSettings();
  }

  function renderFileStatus() {
    const r = App.state.rankings;
    const el = document.getElementById('rankings-status');
    el.innerHTML = (r && r.players && r.players.length)
      ? `<div class="status-msg status-ok">✅ Rankings loaded (${r.players.length} players)</div>`
      : `<div class="status-msg status-info">⬆️ Upload your FantasyPros rankings CSV to begin.</div>`;
  }

  function renderProjectionsStatus() {
    const p = App.state.projections;
    const el = document.getElementById('projections-status');
    if (!el) return;
    el.innerHTML = (p && p.rows && p.rows.length)
      ? `<div class="status-msg status-ok">✅ Projections loaded (${p.rows.length} players) — fills the list view's Proj Pts column</div>`
      : `<div class="status-msg status-info">Optional — adds a Proj Pts column to the list view.</div>`;
  }

  function renderTeamSettings(hasPicks) {
    const settings = App.state.settings;
    const n = settings.num_teams;
    if (settings.team_names.length !== n) {
      const names = settings.team_names.slice(0, n);
      while (names.length < n) names.push(`Team ${names.length + 1}`);
      settings.team_names = names;
    }

    const selectEl = document.getElementById('my-slot-select');
    selectEl.innerHTML = settings.team_names.map((name, i) => `
      <option value="${i}" ${i === settings.my_team_idx ? 'selected' : ''}>
        Pick ${i + 1} — ${App.util.escapeHtml(name)}
      </option>`).join('');
    selectEl.disabled = hasPicks;

    const namesEl = document.getElementById('team-name-inputs');
    namesEl.innerHTML = settings.team_names.map((name, i) => `
      <label class="team-name-label">Pick ${i + 1}
        <input type="text" class="team-name-input" data-idx="${i}" value="${App.util.escapeHtml(name)}" />
      </label>`).join('');
  }

  function renderRosterSettings() {
    const rc = App.state.settings.roster_config;
    const el = document.getElementById('roster-config-inputs');
    el.innerHTML = ROSTER_FIELDS.map(([key, min, max]) => `
      <label class="roster-field">${key}
        <input type="number" class="roster-input" data-key="${key}" min="${min}" max="${max}" value="${rc[key] || 0}" />
      </label>`).join('');
    const total = Object.values(rc).reduce((a, b) => a + b, 0);
    document.getElementById('roster-total').textContent = `Total roster spots: ${total}`;
  }

  function commitSettings() {
    App.stateApi.saveSettings();
    App.draftActions.runKeeperAutoFill(); // e.g. a slot/round change can newly line up with a keeper
    App.ui.draftSetupPanel.syncActiveSetup(); // keeps the active Draft Setup (if any) in sync — no-op otherwise
    App.stateApi.render();
  }

  function onCsvUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = App.csv.parseCSV(reader.result);
      const players = App.players.normalizeRankings(rows);
      App.state.rankings = { uploadedAt: new Date().toISOString(), sourceFilename: file.name, players };
      App.state.draft.picks = [];
      App.state.ui.selectedPlayerId = null;
      App.stateApi.saveRankings();
      App.draftActions.runKeeperAutoFill();
      App.ui.draftSetupPanel.syncActiveSetup(); // new rankings file — keep the active Draft Setup in sync too
      App.stateApi.saveDraft();
      App.stateApi.render();
    };
    reader.readAsText(file);
  }

  function onProjectionsUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = App.csv.parseCSV(reader.result);
      const projRows = App.projections.normalizeProjections(rows);
      App.state.projections = { uploadedAt: new Date().toISOString(), sourceFilename: file.name, rows: projRows };
      App.stateApi.saveProjections();
      App.ui.draftSetupPanel.syncActiveSetup(); // new projections file — keep the active Draft Setup in sync too
      App.stateApi.render();
    };
    reader.readAsText(file);
  }

  function wireEvents() {
    document.getElementById('csv-upload').addEventListener('change', onCsvUpload);
    document.getElementById('projections-upload').addEventListener('change', onProjectionsUpload);

    const numTeamsInput = document.getElementById('num-teams-input');
    numTeamsInput.addEventListener('change', () => {
      const settings = App.state.settings;
      let n = parseInt(numTeamsInput.value, 10);
      if (!Number.isFinite(n)) n = settings.num_teams; // invalid/blank — leave unchanged
      n = Math.min(16, Math.max(8, n));
      settings.num_teams = n;
      if (settings.team_names.length < n) {
        for (let i = settings.team_names.length; i < n; i++) settings.team_names.push(`Team ${i + 1}`);
      } else {
        settings.team_names = settings.team_names.slice(0, n);
      }
      if (settings.my_team_idx >= n) settings.my_team_idx = n - 1;
      commitSettings();
    });

    const draftRoundsInput = document.getElementById('draft-rounds-input');
    draftRoundsInput.addEventListener('change', () => {
      const settings = App.state.settings;
      let n = parseInt(draftRoundsInput.value, 10);
      if (!Number.isFinite(n)) n = settings.draft_rounds; // invalid/blank — leave unchanged
      settings.draft_rounds = Math.min(20, Math.max(10, n));
      commitSettings();
    });

    document.getElementById('my-slot-select').addEventListener('change', (e) => {
      App.state.settings.my_team_idx = parseInt(e.target.value, 10);
      commitSettings();
    });

    document.getElementById('team-name-inputs').addEventListener('change', (e) => {
      if (!e.target.classList.contains('team-name-input')) return;
      const idx = parseInt(e.target.dataset.idx, 10);
      App.state.settings.team_names[idx] = e.target.value.trim() || `Team ${idx + 1}`;
      commitSettings();
    });

    document.getElementById('roster-config-inputs').addEventListener('change', (e) => {
      if (!e.target.classList.contains('roster-input')) return;
      App.state.settings.roster_config[e.target.dataset.key] = parseInt(e.target.value, 10) || 0;
      commitSettings();
    });

    document.getElementById('reset-draft-btn').addEventListener('click', () => {
      if (confirm('Reset the draft? This clears all picks and your roster.')) {
        App.draftActions.resetDraft();
      }
    });
  }

  App.ui = App.ui || {};
  App.ui.settingsPanel = { render, wireEvents };
})();
