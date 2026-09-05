// A real <table>, so column alignment and full-row click are just native
// browser behavior — no monospace-alignment tricks or overlay-button hacks
// needed (see docs/REWRITE_PLAN.md for why the old Streamlit version needed those).
(function () {
  window.App = window.App || {};

  const ALL_POS_GROUPS = ['QB', 'RB', 'WR', 'TE', 'K', 'DST'];

  function computePositions() {
    const players = App.state.rankings.players;
    const found = Array.from(new Set(players.map((p) => p.posGroup))).sort();
    const extra = found.filter((p) => p && !ALL_POS_GROUPS.includes(p));
    return ['All', ...ALL_POS_GROUPS, ...extra];
  }

  function ecrCell(ecrVsAdp) {
    const text = App.util.escapeHtml(String(ecrVsAdp));
    const grad = App.util.ecrGradientVars(ecrVsAdp);
    if (!grad) return text;
    return `<span class="ecr-badge" style="--ecr-color:${grad.hue}; --ecr-pct:${grad.pct}%">${text}</span>`;
  }

  // Blank until a projections file's been uploaded (see projections.js) —
  // matches how ECR-ADP already just shows blank for players with no data.
  function projPtsCell(p) {
    const pts = App.projections.pointsFor(p);
    return pts === null ? '' : pts.toFixed(1);
  }

  // Blank below the top 300, for K/DST (VOR isn't meaningful there — see
  // vor.js), or before a projections file's been uploaded.
  function vorCell(p) {
    const v = App.vor.valueFor(p);
    return v === null ? '' : v.toFixed(1);
  }

  // 🔒 for any player assigned as a keeper in the active preset — shown
  // the moment they're assigned, not just once their round actually
  // drafts them — plus whatever tags are in the player's notes, plus a
  // "#<number>" note tag rendered as a position-rank label (e.g. "#39" on
  // a WR shows "WR39" — see notes.js's rankLabel). Shared by the initial
  // row render and the single-cell notes update.
  function cellIcon(playerId, notesText, posGroup) {
    const lock = App.keeperActions.keeperEntryForPlayer(playerId) ? '🔒' : '';
    const icons = App.notes.tagIcon(notesText);
    const rank = App.notes.rankLabel(notesText, posGroup);
    return [lock + icons, rank].filter(Boolean).join(' ');
  }

  function posCount(pos) {
    const players = App.state.rankings.players;
    return pos === 'All' ? players.length : players.filter((p) => p.posGroup === pos).length;
  }

  function renderTabs() {
    const el = document.getElementById('pos-tabs');
    const positions = computePositions();
    if (!positions.includes(App.state.ui.activePos)) App.state.ui.activePos = 'All';

    el.innerHTML = positions.map((pos) => {
      const active = pos === App.state.ui.activePos ? 'active' : '';
      return `<button class="tab ${active}" data-pos="${pos}">${pos} (${posCount(pos)})</button>`;
    }).join('');

    el.querySelectorAll('button[data-pos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        App.state.ui.activePos = btn.dataset.pos;
        // The pos-tabs row is visible from Position/Strategy/Round planner
        // too (see render() below) so a click can jump straight there —
        // List view is the only mode that actually applies the position
        // filter, so send the user there.
        App.state.ui.tableMode = 'list';
        App.stateApi.render();
      });
    });
  }

  function filteredPlayers() {
    const { search, showGone, showMine, activePos } = App.state.ui;
    const statusMap = App.stateApi.draftedStatusMap();
    let players = App.state.rankings.players;
    if (activePos !== 'All') players = players.filter((p) => p.posGroup === activePos);
    if (search) {
      const q = search.toLowerCase();
      players = players.filter((p) => p.name.toLowerCase().includes(q));
    }
    if (!showGone) players = players.filter((p) => statusMap.get(p.playerId) !== 'other');
    if (!showMine) players = players.filter((p) => statusMap.get(p.playerId) !== 'mine');
    return players;
  }

  // Excel-style column sort — shared by list view (RK/ECR-ADP/Proj Pts) and
  // position view (Pos Rank/Proj Pts). Missing data (no ADP, or no
  // projections file uploaded) always sorts to the bottom regardless of
  // direction, same as Excel treats blanks.
  function sortValue(p, col) {
    if (col === 'rk') return Number.isFinite(p.rk) ? p.rk : null;
    if (col === 'posRank') return Number.isFinite(p.posRank) ? p.posRank : null;
    if (col === 'ecrVsAdp') {
      const n = parseInt(p.ecrVsAdp, 10);
      return Number.isFinite(n) ? n : null;
    }
    if (col === 'projPts') return App.projections.pointsFor(p);
    if (col === 'vor') return App.vor.valueFor(p);
    return null;
  }

  function sortByColumn(players, col, dir) {
    if (!col) return players;
    const mult = dir === 'desc' ? -1 : 1;
    return [...players].sort((a, b) => {
      const va = sortValue(a, col);
      const vb = sortValue(b, col);
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      return (va - vb) * mult;
    });
  }

  function sortPlayers(players) {
    const { sortColumn, sortDir } = App.state.ui;
    return sortByColumn(players, sortColumn, sortDir);
  }

  function renderSortHeaders() {
    const { sortColumn, sortDir } = App.state.ui;
    document.querySelectorAll('.sort-toggle').forEach((btn) => {
      const isActive = btn.dataset.sortCol === sortColumn;
      btn.classList.toggle('active', isActive);
      const arrow = btn.querySelector('.sort-arrow');
      // A neutral ↕ marks every sortable column as clickable even when
      // it's not the active one — otherwise only the active column ever
      // showed an arrow, and the other one just looked like plain text.
      if (arrow) arrow.textContent = isActive ? (sortDir === 'desc' ? ' ▼' : ' ▲') : ' ↕';
    });
  }

  function draftedPlayers() {
    const byId = App.stateApi.playersById();
    const picks = App.state.draft.picks;
    const players = [];
    // Most-recently-drafted first — picks are stored in draft order, so
    // walk them back to front rather than sorting.
    for (let i = picks.length - 1; i >= 0; i--) {
      const p = byId.get(picks[i].playerId);
      if (!p) continue;
      players.push(p);
    }
    const { search } = App.state.ui;
    if (search) {
      const q = search.toLowerCase();
      return players.filter((p) => p.name.toLowerCase().includes(q));
    }
    return players;
  }

  function renderRows() {
    const tbody = document.getElementById('player-table-body');
    // Drafted history stays in pick order — the sort toggle only applies
    // to the normal available-players list.
    const isDrafted = App.state.ui.tableMode === 'drafted';
    const players = isDrafted ? draftedPlayers() : sortPlayers(filteredPlayers());

    if (players.length === 0) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="9">No players match the current filters.</td></tr>`;
      return;
    }

    const selectedId = App.state.ui.selectedPlayerId;
    const notes = App.state.notes;

    tbody.innerHTML = players.map((p) => {
      const selectedClass = p.playerId === selectedId ? 'selected' : '';
      const lockedClass = App.keeperActions.isPendingKeeper(p.playerId) ? ' keeper-pending' : '';
      const icon = cellIcon(p.playerId, notes[p.playerId] ? notes[p.playerId].text : '', p.posGroup);
      const tierIdx = App.util.tierColorIndex(p.tier);
      const tierAttr = tierIdx === null ? '' : ` data-tier-idx="${tierIdx}"`;
      const tierCell = tierIdx === null
        ? p.tier
        : `<span class="tier-badge">${p.tier}</span>`;
      return `<tr class="${selectedClass}${lockedClass}" data-player-id="${p.playerId}"${tierAttr}>
        <td>${p.rk}</td>
        <td>${tierCell}</td>
        <td class="col-player"><span class="player-name-link" data-player-id="${p.playerId}">${App.util.escapeHtml(p.name)}</span></td>
        <td>${App.util.escapeHtml(p.team)}</td>
        <td class="col-projpts">${projPtsCell(p)}</td>
        <td class="col-vor">${vorCell(p)}</td>
        <td>${App.util.escapeHtml(p.pos)}</td>
        <td>${ecrCell(p.ecrVsAdp)}</td>
        <td class="col-notes-icon">${icon}</td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('tr[data-player-id]').forEach((tr) => {
      tr.addEventListener('click', () => App.draftActions.selectPlayer(tr.dataset.playerId));
    });
    tbody.querySelectorAll('.player-name-link').forEach((span) => {
      span.addEventListener('click', (e) => {
        e.stopPropagation();
        App.ui.notesModal.open(span.dataset.playerId);
      });
    });
  }

  // Position view's own sort state (separate from list view's sortColumn/
  // sortDir — different columns, and both tables can be sorted
  // independently). "Best player first" means something different per
  // column — low is best for a rank, high is best for points — so each
  // column gets its own natural default direction the first time it's
  // clicked, rather than every column defaulting to plain ascending.
  // (No 'vor' entry — VOR is shown here but not sortable, since within a
  // single position it's just Proj Pts minus a constant baseline, so
  // sorting by it would always match sorting by Proj Pts exactly.)
  const POS_SORT_DEFAULT_DIR = { posRank: 'asc', projPts: 'desc' };

  function onPosSortToggle(col) {
    const ui = App.state.ui;
    if (ui.posSortColumn === col) {
      ui.posSortDir = ui.posSortDir === 'asc' ? 'desc' : 'asc';
    } else {
      ui.posSortColumn = col;
      ui.posSortDir = POS_SORT_DEFAULT_DIR[col] || 'asc';
    }
    App.stateApi.render();
  }

  // Position view's <thead> is rebuilt from scratch on every render (unlike
  // list view's static one) since there's one per position card, so the
  // active/arrow state is just baked directly into the markup here instead
  // of a separate post-render pass like list view's renderSortHeaders().
  function posSortHeaderHtml(col, label) {
    const { posSortColumn, posSortDir } = App.state.ui;
    const isActive = posSortColumn === col;
    const arrow = isActive ? (posSortDir === 'desc' ? '▼' : '▲') : '↕';
    return `<button type="button" class="sort-toggle pos-sort-toggle${isActive ? ' active' : ''}" data-pos-sort-col="${col}">${label}<span class="sort-arrow"> ${arrow}</span></button>`;
  }

  function renderPositionMode() {
    const container = document.getElementById('position-view-container');
    const listEl = document.getElementById('list-view-scroll');
    const posTabs = document.getElementById('pos-tabs');
    listEl.hidden = true;
    posTabs.hidden = true;
    container.hidden = false;

    const groups = ['QB', 'RB', 'WR', 'TE'];
    const { search: rawSearch, showGone, showMine } = App.state.ui;
    const search = rawSearch.toLowerCase();
    const statusMap = App.stateApi.draftedStatusMap();
    const byGroup = Object.fromEntries(groups.map((g) => [g, []]));
    for (const p of App.state.rankings.players) {
      if (!groups.includes(p.posGroup)) continue;
      if (search && !p.name.toLowerCase().includes(search)) continue;
      if (!showGone && statusMap.get(p.playerId) === 'other') continue;
      if (!showMine && statusMap.get(p.playerId) === 'mine') continue;
      byGroup[p.posGroup].push(p);
    }

    for (const group of groups) {
      byGroup[group] = sortByColumn(byGroup[group], App.state.ui.posSortColumn, App.state.ui.posSortDir);
    }

    const selectedId = App.state.ui.selectedPlayerId;
    const notes = App.state.notes;

    container.innerHTML = groups.map((group) => {
      const players = byGroup[group];
      return `<section class="position-table-card" data-group="${group}">
        <h4>${group}</h4>
        <div class="position-table-scroll">
          <table>
            <thead>
              <tr><th>Player</th><th>${posSortHeaderHtml('posRank', 'Pos Rank')}</th><th>Quick Notes</th><th>${posSortHeaderHtml('projPts', 'Proj Pts')}</th><th>VOR</th></tr>
            </thead>
            <tbody>
              ${players.length ? players.map((p) => {
                const posRank = (String(p.pos || '').match(/\d+/) || ['-'])[0];
                const selectedClass = p.playerId === selectedId ? 'selected' : '';
                const locked = App.keeperActions.isPendingKeeper(p.playerId);
                const icon = cellIcon(p.playerId, notes[p.playerId] ? notes[p.playerId].text : '', p.posGroup);
                const tierIdx = App.util.tierColorIndex(p.tier);
                const tierAttr = tierIdx === null ? '' : ` data-tier-idx="${tierIdx}"`;
                return `<tr class="${selectedClass}${locked ? ' keeper-pending' : ''}" data-player-id="${p.playerId}"${tierAttr}>
                  <td><span class="player-name-link" data-player-id="${p.playerId}">${App.util.escapeHtml(p.name)}</span></td>
                  <td>${posRank}</td>
                  <td class="col-notes-icon">${icon}</td>
                  <td class="col-projpts">${projPtsCell(p)}</td>
                  <td class="col-vor">${vorCell(p)}</td>
                </tr>`;
              }).join('') : `<tr><td colspan="5" class="empty-row">No players</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>`;
    }).join('');

    container.querySelectorAll('tr[data-player-id]').forEach((tr) => {
      tr.addEventListener('click', () => App.draftActions.selectPlayer(tr.dataset.playerId));
    });
    container.querySelectorAll('.pos-sort-toggle').forEach((btn) => {
      btn.addEventListener('click', () => onPosSortToggle(btn.dataset.posSortCol));
    });
    container.querySelectorAll('.player-name-link').forEach((span) => {
      span.addEventListener('click', (e) => {
        e.stopPropagation();
        App.ui.notesModal.open(span.dataset.playerId);
      });
    });
  }

  // Position/strategy views have no natural height of their own (their
  // content just scrolls), so we stretch them to match the bottom of the
  // My Team panel instead of guessing a pixel value that breaks whenever
  // the roster config changes.
  function syncViewHeights() {
    const teamPanel = document.getElementById('my-team-panel');
    if (!teamPanel || teamPanel.hidden) return;
    ['position-view-container', 'strategy-view-container', 'planner-panel'].forEach((id) => {
      const container = document.getElementById(id);
      if (!container || container.hidden) return;
      const height = teamPanel.getBoundingClientRect().bottom - container.getBoundingClientRect().top;
      if (height > 0) container.style.height = `${height}px`;
    });
  }

  // Called on every note keystroke — updates just one cell, no full re-render,
  // so it never fights with focus/cursor position in the notes textarea.
  function updateRowIcon(playerId, text) {
    const tr = document.querySelector(`tr[data-player-id="${playerId}"]`);
    if (!tr) return;
    const cell = tr.querySelector('.col-notes-icon');
    if (!cell) return;
    const player = App.stateApi.playersById().get(playerId);
    cell.textContent = cellIcon(playerId, text, player ? player.posGroup : '');
  }

  function render() {
    const tableMode = App.state.ui.tableMode || 'list';
    const listEl = document.getElementById('list-view-scroll');
    const positionEl = document.getElementById('position-view-container');
    const strategyEl = document.getElementById('strategy-view-container');
    const plannerEl = document.getElementById('planner-panel');
    const posTabs = document.getElementById('pos-tabs');
    const searchInput = document.getElementById('search-input');
    const viewButtons = document.querySelectorAll('.view-mode-tab');

    viewButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.viewMode === tableMode);
    });
    // visibility, not `hidden` — keeps the box's width so the tabs next to
    // it don't jump sideways when the search field disappears.
    searchInput.style.visibility = (tableMode === 'strategy' || tableMode === 'planner') ? 'hidden' : '';
    renderSortHeaders();
    // The position filter row stays visible (and clickable) from Position/
    // Strategy/Round planner too, not just List view — clicking a position
    // there jumps straight to List view filtered to it (see renderTabs()'s
    // click handler). Show drafted is the one exception: it's a chronological
    // history, not position-filtered, so the row would just be inert there.
    posTabs.hidden = tableMode === 'drafted';
    renderTabs();

    if (tableMode === 'planner') {
      positionEl.hidden = true;
      listEl.hidden = true;
      strategyEl.hidden = true;
      plannerEl.hidden = false;
      App.ui.plannerPanel.render();
      return;
    }
    plannerEl.hidden = true;

    if (tableMode === 'strategy') {
      positionEl.hidden = true;
      listEl.hidden = true;
      strategyEl.hidden = false;
      App.ui.strategyView.render();
      return;
    }
    strategyEl.hidden = true;

    if (tableMode === 'position') {
      positionEl.hidden = false;
      listEl.hidden = true;
      renderPositionMode();
      return;
    }

    if (tableMode === 'drafted') {
      positionEl.hidden = true;
      listEl.hidden = false;
      renderRows();
      return;
    }

    positionEl.hidden = true;
    listEl.hidden = false;
    renderRows();
  }

  function wireEvents() {
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('input', () => {
      App.state.ui.search = searchInput.value;
      App.stateApi.render();
    });

    document.querySelectorAll('.view-mode-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clickedMode = btn.dataset.viewMode;
        const currentMode = App.state.ui.tableMode || 'list';
        App.state.ui.tableMode = currentMode === clickedMode ? 'list' : clickedMode;
        App.stateApi.render();
      });
    });

    // Excel-style column sort: click a column to sort by it ascending,
    // click again to flip to descending. The <thead> is static markup
    // (unlike <tbody>, it's never rebuilt), so these only need wiring once.
    document.querySelectorAll('.sort-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const col = btn.dataset.sortCol;
        const ui = App.state.ui;
        ui.sortDir = ui.sortColumn === col && ui.sortDir === 'asc' ? 'desc' : 'asc';
        ui.sortColumn = col;
        App.stateApi.render();
      });
    });
  }

  App.ui = App.ui || {};
  App.ui.playerTable = { render, renderRows, updateRowIcon, wireEvents, syncViewHeights };
})();
