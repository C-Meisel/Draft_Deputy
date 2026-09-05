// Keeper settings: a named, saveable set of {team, player, round}
// assignments — same "one active item out of a saved list" pattern as
// strategyView.js. The sidebar only holds the enable toggle + preset
// picker; the actual grid opens in a wide modal (a 4-column table with a
// searchable player field doesn't fit readably in the 280px sidebar).
// Whichever item is active is what keeperActions.js drafts automatically
// as the draft reaches each team's kept round, and is also what locks a
// keeper's player against being manually drafted early (see
// keeperActions.isPendingKeeper, used by draftActions/actionBar/playerTable).
(function () {
  window.App = window.App || {};

  function activeItem() {
    const k = App.state.keepers;
    if (!k) return null;
    return k.items.find((i) => i.name === k.active) || null;
  }

  // Avoids two saved presets silently colliding into the same name.
  function uniqueName(base, excludeItem) {
    const taken = new Set(
      App.state.keepers.items.filter((i) => i !== excludeItem).map((i) => i.name)
    );
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base} (${n})`)) n++;
    return `${base} (${n})`;
  }

  function playerLabel(p) {
    return `${p.name} (${p.team})`;
  }

  function findPlayerByLabel(label) {
    const q = label.trim().toLowerCase();
    if (!q) return null;
    const players = (App.state.rankings && App.state.rankings.players) || [];
    return players.find((p) => playerLabel(p).toLowerCase() === q) || null;
  }

  function getOrCreateEntry(item, teamIdx) {
    let entry = item.keepers.find((k) => k.teamIdx === teamIdx);
    if (!entry) {
      entry = { teamIdx, playerId: null, playerName: '', team: '', round: null };
      item.keepers.push(entry);
    }
    return entry;
  }

  // Drops an entry that's been cleared back out to empty, so the saved
  // preset doesn't accumulate rows for teams with nothing set.
  function pruneIfEmpty(item, entry) {
    if (!entry.playerId && !entry.round) {
      item.keepers = item.keepers.filter((k) => k !== entry);
    }
  }

  function renderPlayerOptions() {
    const dl = document.getElementById('keeper-player-options');
    const players = (App.state.rankings && App.state.rankings.players) || [];
    dl.innerHTML = players.map((p) => `<option value="${App.util.escapeHtml(playerLabel(p))}"></option>`).join('');
  }

  function renderTableBody(item) {
    const settings = App.state.settings;
    const tbody = document.getElementById('keeper-table-body');
    tbody.innerHTML = settings.team_names.map((teamName, idx) => {
      const entry = item.keepers.find((k) => k.teamIdx === idx);
      const playerVal = entry && entry.playerName
        ? (entry.team ? `${entry.playerName} (${entry.team})` : entry.playerName)
        : '';
      const invalid = !!(entry && entry.playerName && !entry.playerId);
      const roundVal = entry && entry.round ? entry.round : '';
      return `<tr>
        <td class="keeper-team-name" title="${App.util.escapeHtml(teamName)}">${App.util.escapeHtml(teamName)}</td>
        <td><input type="text" list="keeper-player-options" autocomplete="off"
          class="keeper-player-input${invalid ? ' invalid' : ''}" data-team-idx="${idx}"
          value="${App.util.escapeHtml(playerVal)}" placeholder="Search player…" /></td>
        <td><input type="number" class="keeper-round-input" data-team-idx="${idx}"
          min="1" max="${settings.draft_rounds}" value="${roundVal}" /></td>
        <td><button type="button" class="keeper-clear-btn" data-team-idx="${idx}" title="Clear this team's keeper">✕</button></td>
      </tr>`;
    }).join('');
  }

  function renderWarning(item) {
    const el = document.getElementById('keeper-warning');
    const invalidCount = item ? item.keepers.filter((k) => k.playerName && !k.playerId).length : 0;
    el.hidden = invalidCount === 0;
    if (invalidCount > 0) {
      el.textContent = `⚠️ ${invalidCount} keeper${invalidCount > 1 ? 's' : ''} don't match an uploaded player — check spelling, or they'll be skipped at draft time.`;
    }
  }

  // Refreshes the sidebar controls and the modal's table from state.
  function render() {
    const k = App.state.keepers;
    if (!k) return;

    let item = activeItem();
    if (!item && k.items.length) {
      k.active = k.items[0].name;
      item = k.items[0];
    }

    document.getElementById('keepers-enabled-toggle').checked = !!k.enabled;

    const select = document.getElementById('keeper-preset-select');
    const nameInput = document.getElementById('keeper-preset-name-input');
    const emptyEl = document.getElementById('keeper-empty');
    const editBtn = document.getElementById('keeper-edit-btn');
    const deleteBtn = document.getElementById('keeper-preset-delete-btn');

    select.innerHTML = k.items.map((i) => `
      <option value="${App.util.escapeHtml(i.name)}" ${i.name === k.active ? 'selected' : ''}>
        ${App.util.escapeHtml(i.name)}
      </option>`).join('');

    const hasActive = !!item;
    select.hidden = k.items.length === 0;
    nameInput.hidden = !hasActive;
    editBtn.hidden = !hasActive;
    emptyEl.hidden = hasActive;
    deleteBtn.disabled = !hasActive;

    if (hasActive && document.activeElement !== nameInput) nameInput.value = item.name;
    if (!hasActive) nameInput.value = '';

    document.getElementById('keeper-modal-preset-name').textContent = item ? `— ${item.name}` : '';
    renderPlayerOptions();
    if (item) renderTableBody(item);
    renderWarning(item);
  }

  // Every keeper edit — toggling on, switching presets, or changing a
  // single cell — goes through here: save, let a keeper auto-fill if one
  // now applies, then do a normal full app render so the 🔒 badge and the
  // locked-row accent in the main table update immediately. This used to
  // be split into a "full render" path and a "patch the DOM directly"
  // path to dodge a full render's side effects; that's no longer needed
  // now that ticker.js only re-scrolls when the current pick actually
  // changes (see ticker.js) — a full render elsewhere no longer jumps
  // the draft board around.
  function afterEdit() {
    const item = activeItem();
    if (item) item.updatedAt = new Date().toISOString();
    App.stateApi.saveKeepersNow();
    App.draftActions.runKeeperAutoFill();
    App.keeperActions.syncMyKeeperIntoPlanner();
    App.stateApi.saveDraftPlanNow();
    App.ui.draftSetupPanel.syncActiveSetup(); // planner targets may have just changed too — keep the active Draft Setup (if any) in sync
    App.stateApi.render();
  }

  function open() {
    if (!activeItem()) return;
    document.getElementById('keeper-modal').hidden = false;
  }

  function close() {
    document.getElementById('keeper-modal').hidden = true;
  }

  function onEnabledToggle(e) {
    App.state.keepers.enabled = e.target.checked;
    afterEdit();
  }

  function onSelectChange(e) {
    App.state.keepers.active = e.target.value;
    afterEdit();
  }

  function onNameChange(e) {
    const item = activeItem();
    if (!item) return;
    const wasActive = App.state.keepers.active === item.name;
    const newName = uniqueName(e.target.value.trim() || 'Untitled Keepers', item);
    item.name = newName;
    if (wasActive) App.state.keepers.active = newName;
    afterEdit();
  }

  function onNew() {
    const item = { name: uniqueName('Untitled Keepers'), updatedAt: new Date().toISOString(), keepers: [] };
    App.state.keepers.items.push(item);
    App.state.keepers.active = item.name;
    afterEdit();
    const nameInput = document.getElementById('keeper-preset-name-input');
    nameInput.focus();
    nameInput.select();
  }

  function onDelete() {
    const item = activeItem();
    if (!item) return;
    if (!confirm(`Delete keeper preset "${item.name}"? This can't be undone.`)) return;
    const items = App.state.keepers.items;
    const idx = items.findIndex((i) => i.name === item.name);
    items.splice(idx, 1);
    App.state.keepers.active = items.length ? items[Math.min(idx, items.length - 1)].name : null;
    afterEdit();
  }

  // Fires on blur/commit (native <input> change event), and once per click
  // for a number input's spin buttons — never on every keystroke.
  function onTableChange(e) {
    const item = activeItem();
    if (!item) return;
    const teamIdx = parseInt(e.target.dataset.teamIdx, 10);
    if (Number.isNaN(teamIdx)) return;

    if (e.target.classList.contains('keeper-player-input')) {
      const entry = getOrCreateEntry(item, teamIdx);
      const label = e.target.value.trim();
      if (!label) {
        entry.playerId = null; entry.playerName = ''; entry.team = '';
      } else {
        const match = findPlayerByLabel(label);
        if (match) {
          entry.playerId = match.playerId; entry.playerName = match.name; entry.team = match.team;
        } else {
          // Keep the typed text (so it isn't silently lost) but leave
          // playerId unset — the red outline + warning line flag it, and
          // keeperActions.js won't draft an unresolved keeper.
          entry.playerId = null; entry.playerName = label; entry.team = '';
        }
      }
      pruneIfEmpty(item, entry);
      afterEdit();
    } else if (e.target.classList.contains('keeper-round-input')) {
      const entry = getOrCreateEntry(item, teamIdx);
      const draftRounds = App.state.settings.draft_rounds;
      let n = parseInt(e.target.value, 10);
      if (!Number.isFinite(n) || n < 1) n = null;
      else if (n > draftRounds) n = draftRounds;
      entry.round = n;
      pruneIfEmpty(item, entry);
      afterEdit();
    }
  }

  function onTableClick(e) {
    if (!e.target.classList.contains('keeper-clear-btn')) return;
    const item = activeItem();
    if (!item) return;
    const teamIdx = parseInt(e.target.dataset.teamIdx, 10);
    item.keepers = item.keepers.filter((k) => k.teamIdx !== teamIdx);
    afterEdit();
  }

  function wireEvents() {
    document.getElementById('keepers-enabled-toggle').addEventListener('change', onEnabledToggle);
    document.getElementById('keeper-preset-select').addEventListener('change', onSelectChange);
    document.getElementById('keeper-preset-name-input').addEventListener('change', onNameChange);
    document.getElementById('keeper-preset-new-btn').addEventListener('click', onNew);
    document.getElementById('keeper-preset-delete-btn').addEventListener('click', onDelete);
    document.getElementById('keeper-edit-btn').addEventListener('click', open);
    document.getElementById('keeper-table-body').addEventListener('change', onTableChange);
    document.getElementById('keeper-table-body').addEventListener('click', onTableClick);
    document.getElementById('keeper-modal-close-btn').addEventListener('click', close);
    document.getElementById('keeper-modal').addEventListener('click', (e) => {
      if (e.target.id === 'keeper-modal') close(); // click on the overlay backdrop
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !document.getElementById('keeper-modal').hidden) close();
    });
  }

  App.ui = App.ui || {};
  App.ui.keeperPanel = { render, wireEvents };
})();
