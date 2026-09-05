// Value Over Replacement — the flex-pool-aware method from VOR_Methodology.md:
// locked starters (N * roster_config[pos]) are filled first, then the flex
// pool is whoever's left at RB/WR/TE, sorted by projected points league-wide,
// with the top (N * FLEX slots) of that filling the flexes. The baseline at
// each position is the best player who doesn't start anywhere, and VOR is
// just projected points minus that baseline.
//
// Deliberately NOT implemented: the games-missed adjustment (needs an
// expected-games-played projection neither the rankings nor the projections
// file has) and Board Edge (needs real platform ADP, not FantasyPros' own
// board). Both are separate sections of the doc, not part of the core VOR
// number this column shows.
//
// Static, like RK/Tier/ECR-ADP/Proj Pts: computed once from the full
// projected player pool and cached until rankings, projections, or the
// roster/league settings actually change — it does NOT shrink the pool as
// players get drafted. Matches the doc's own framing (a pre-draft
// cheat-sheet calculation), and it means a player's VOR doesn't drift
// mid-draft, same as their rank or tier doesn't.
(function () {
  window.App = window.App || {};

  const FLEX_ELIGIBLE = ['RB', 'WR', 'TE'];
  // QB is a locked-only position (no flex eligibility) but still gets a
  // baseline/VOR; DST and K are excluded entirely — the doc calls VOR at
  // those two positions noise ("treat as zero and draft them last"), so
  // rather than compute a misleading number, valueFor() just returns null.
  const VOR_POSITIONS = ['QB', 'RB', 'WR', 'TE'];
  const TOP_N = 300; // only shown for the top 300 overall-ranked players

  let cachedPlayers = null;
  let cachedProjRows = null;
  let cachedSettingsSig = null;
  let vorByPlayerId = new Map();

  function settingsSig(settings) {
    const rc = settings.roster_config || {};
    return `${settings.num_teams}|QB:${rc.QB || 0}|RB:${rc.RB || 0}|WR:${rc.WR || 0}|TE:${rc.TE || 0}|FLEX:${rc.FLEX || 0}`;
  }

  function computeVor(players, settings) {
    const N = settings.num_teams;
    const rc = settings.roster_config || {};
    const F = rc.FLEX || 0;

    // Every player with a known projection, grouped by position and sorted
    // by points descending — this is μ_{p,i}, the doc's per-position
    // points-ranked list. Independent of the top-300 display cutoff below;
    // the baseline math needs the whole pool to land on the right player.
    const byPos = {};
    for (const p of players) {
      const pts = App.projections.pointsFor(p);
      if (pts === null) continue;
      (byPos[p.posGroup] = byPos[p.posGroup] || []).push({ player: p, pts });
    }
    for (const pos of Object.keys(byPos)) byPos[pos].sort((a, b) => b.pts - a.pts);

    // Step 1: locked starter demand.
    const L = {};
    for (const pos of VOR_POSITIONS) L[pos] = N * (rc[pos] || 0);

    // Steps 2-3: flex pool = everyone at RB/WR/TE ranked below their
    // position's locked cutoff, pooled and sorted by points league-wide;
    // the top N*F of that fill the flex slots.
    const flexPool = [];
    for (const pos of FLEX_ELIGIBLE) {
      const list = byPos[pos] || [];
      for (let i = L[pos] || 0; i < list.length; i++) flexPool.push({ pos, pts: list[i].pts });
    }
    flexPool.sort((a, b) => b.pts - a.pts);
    const f = {};
    for (const entry of flexPool.slice(0, N * F)) f[entry.pos] = (f[entry.pos] || 0) + 1;

    // Step 4: total starter demand.
    const D = {};
    for (const pos of VOR_POSITIONS) D[pos] = (L[pos] || 0) + (FLEX_ELIGIBLE.includes(pos) ? (f[pos] || 0) : 0);

    // Step 5: baseline = the best player at that position who doesn't start
    // anywhere — the (D_p + 1)-th ranked player, i.e. index D_p in the
    // 0-indexed points-sorted list.
    const B = {};
    for (const pos of VOR_POSITIONS) {
      const list = byPos[pos] || [];
      const idx = D[pos];
      B[pos] = idx < list.length ? list[idx].pts : null;
    }

    // Step 6: VOR = projected points minus that position's baseline.
    const map = new Map();
    for (const pos of VOR_POSITIONS) {
      if (B[pos] === null) continue;
      for (const entry of byPos[pos] || []) {
        map.set(entry.player.playerId, entry.pts - B[pos]);
      }
    }
    return map;
  }

  function rebuildIfNeeded() {
    const rankings = App.state.rankings;
    const projections = App.state.projections;
    const settings = App.state.settings;
    const players = (rankings && rankings.players) || [];
    const projRows = (projections && projections.rows) || [];
    if (!settings || !players.length || !projRows.length) {
      cachedPlayers = players; cachedProjRows = projRows; cachedSettingsSig = null;
      vorByPlayerId = new Map();
      return;
    }

    const sig = settingsSig(settings);
    if (players === cachedPlayers && projRows === cachedProjRows && sig === cachedSettingsSig) return;

    cachedPlayers = players;
    cachedProjRows = projRows;
    cachedSettingsSig = sig;
    vorByPlayerId = computeVor(players, settings);
  }

  // player: a ranked player object ({playerId, rk, posGroup, ...}) -> number|null
  function valueFor(player) {
    rebuildIfNeeded();
    if (!Number.isFinite(player.rk) || player.rk > TOP_N) return null;
    return vorByPlayerId.has(player.playerId) ? vorByPlayerId.get(player.playerId) : null;
  }

  App.vor = { valueFor };
})();
