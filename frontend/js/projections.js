// Optional second file: projected points per player, from whatever source
// the user tracks that in separately from their FantasyPros rankings.
// Joined to a ranked player by name+team, with three fallback tiers below
// it for when the two files just don't spell a name the same way —
// "James Cook" vs "James Cook III", "De'Von Achane" vs "Devon Achane" —
// down to "Proj Pts" without hand-editing either file.
(function () {
  window.App = window.App || {};

  // rawRows: parsed CSV rows (string values, header names as given in the
  // file — case/spacing varies by source, hence firstValue's alias lookup)
  // -> [{name, team, pos, points}]
  function normalizeProjections(rawRows) {
    const rows = [];
    for (const raw of rawRows) {
      const name = App.players.firstValue(raw, ['PlayerName', 'Player Name', 'Player', 'Name']);
      if (!name) continue;
      const team = App.players.firstValue(raw, ['Team']);
      const pos = App.players.firstValue(raw, ['Position', 'Pos']);
      const pointsRaw = App.players.firstValue(raw, ['Points', 'ProjPts', 'Proj Pts', 'ProjectedPoints', 'Projected Points', 'Pts', 'FPTS']);
      const points = parseFloat(pointsRaw);
      rows.push({ name, team, pos, points: Number.isFinite(points) ? points : null });
    }
    return rows;
  }

  // Defense/special-teams rows are the one case where name-matching just
  // isn't the right tool — one file calls it "Seattle Defense", the other
  // "Seahawks" or a bare team name, and nothing about those strings is a
  // simple suffix/punctuation variant of each other (unlike "James Cook
  // III" vs "James Cook"). There's exactly one DST per team though, so
  // team code alone is a safe, unambiguous join key for these.
  function isDefenseRow(pos) {
    const p = String(pos || '').toUpperCase();
    return p.startsWith('DEF') || p.startsWith('DST') || p.startsWith('D/ST');
  }

  // Different sources don't always agree on a team's short code even when
  // they agree on everything else — e.g. the Rams show up as "LAR" in one
  // file and "LA" in another. Canonicalizes the common variants down to one
  // code before comparing, same spirit as fuzzyNameKey above but for teams.
  const TEAM_ALIASES = {
    ARZ: 'ARI',
    GNB: 'GB',
    JAX: 'JAC',
    KAN: 'KC',
    LA: 'LAR', STL: 'LAR',
    LVR: 'LV', OAK: 'LV',
    NWE: 'NE',
    NOR: 'NO',
    SD: 'LAC', SDG: 'LAC',
    SFO: 'SF',
    TAM: 'TB',
    WSH: 'WAS',
  };

  function canonicalTeam(team) {
    const t = String(team || '').trim().toUpperCase();
    return TEAM_ALIASES[t] || t;
  }

  // A looser name key than App.players.slugify — strips suffixes
  // ("III", "Jr") and apostrophes/periods entirely rather than turning them
  // into separators, which is exactly what trips up slugify() on a name
  // like "De'Von Achane" (-> "de-von-achane", which doesn't match
  // "Devon Achane" -> "devon-achane" since the apostrophe became its own
  // separator instead of just disappearing). This is *only* used for
  // matching projections to a player, never as the stable playerId — that
  // one has to stay exactly as-is, since notes/keepers/draft picks are all
  // keyed off it.
  function fuzzyNameKey(name) {
    return String(name || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // strip accents (e.g. "é" -> "e")
      .toLowerCase()
      .replace(/['’‘`.]/g, '') // drop apostrophes/periods rather than splitting on them
      .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '') // drop generational suffixes
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  // Dice's coefficient over character bigrams — a small, dependency-free
  // similarity score (0..1) for the last-resort fuzzy fallback. Cheap
  // enough here since it only ever runs for the handful of names that miss
  // every exact tier above it, not for the whole player pool every render.
  function bigrams(s) {
    const grams = [];
    for (let i = 0; i < s.length - 1; i++) grams.push(s.slice(i, i + 2));
    return grams;
  }

  function similarity(a, b) {
    if (a === b) return 1;
    const ga = bigrams(a);
    const gb = bigrams(b);
    if (!ga.length || !gb.length) return 0;
    const counts = new Map();
    for (const g of ga) counts.set(g, (counts.get(g) || 0) + 1);
    let matches = 0;
    for (const g of gb) {
      const c = counts.get(g) || 0;
      if (c > 0) { matches++; counts.set(g, c - 1); }
    }
    return (2 * matches) / (ga.length + gb.length);
  }

  // A wrong match is worse than a blank cell here, so this floor is
  // deliberately high — comfortably above where two genuinely different
  // players' names tend to land, well within the "basically a spelling
  // variant" range the fuzzyNameKey tier above it doesn't already catch.
  const FUZZY_MATCH_THRESHOLD = 0.82;

  // Lookup structures are rebuilt only when the rows array reference
  // changes (a fresh upload) rather than on every call — this gets asked
  // once per table row on every render.
  let cachedRows = null;
  let byPlayerId = new Map();
  let byNameSlug = new Map();
  let byFuzzyKey = new Map();
  let byTeamDefense = new Map();
  let fuzzyEntries = []; // [{key, points}] — scanned only as a last resort

  function rebuildIndex(rows) {
    cachedRows = rows;
    byPlayerId = new Map();
    byNameSlug = new Map();
    byFuzzyKey = new Map();
    byTeamDefense = new Map();
    fuzzyEntries = [];
    for (const r of rows) {
      if (r.points === null) continue;
      byPlayerId.set(App.players.playerId(r.name, r.team), r.points);
      if (isDefenseRow(r.pos)) {
        const teamSlug = App.players.slugify(canonicalTeam(r.team));
        if (!byTeamDefense.has(teamSlug)) byTeamDefense.set(teamSlug, r.points);
        continue; // team-only match is the whole story for a DST row — no name tiers for it
      }
      const slug = App.players.slugify(r.name);
      if (!byNameSlug.has(slug)) byNameSlug.set(slug, r.points); // first wins on a rare name collision
      const fkey = fuzzyNameKey(r.name);
      if (!byFuzzyKey.has(fkey)) byFuzzyKey.set(fkey, r.points);
      fuzzyEntries.push({ key: fkey, points: r.points });
    }
  }

  // player: a ranked player object ({name, team, playerId, posGroup, ...})
  // -> number|null. Tries, in order: exact name+team -> (DST: team code
  // alone, nothing else — see isDefenseRow above) -> exact name ->
  // suffix/punctuation-normalized name -> closest fuzzy match above
  // FUZZY_MATCH_THRESHOLD.
  function pointsFor(player) {
    const rows = (App.state.projections && App.state.projections.rows) || [];
    if (rows !== cachedRows) rebuildIndex(rows);

    if (byPlayerId.has(player.playerId)) return byPlayerId.get(player.playerId);

    if (player.posGroup === 'DST') {
      const teamSlug = App.players.slugify(canonicalTeam(player.team));
      return byTeamDefense.has(teamSlug) ? byTeamDefense.get(teamSlug) : null;
    }

    const slug = App.players.slugify(player.name);
    if (byNameSlug.has(slug)) return byNameSlug.get(slug);

    const fkey = fuzzyNameKey(player.name);
    if (byFuzzyKey.has(fkey)) return byFuzzyKey.get(fkey);

    let best = null;
    let bestScore = 0;
    for (const entry of fuzzyEntries) {
      const score = similarity(fkey, entry.key);
      if (score > bestScore) { bestScore = score; best = entry; }
    }
    return best && bestScore >= FUZZY_MATCH_THRESHOLD ? best.points : null;
  }

  App.projections = { normalizeProjections, pointsFor, fuzzyNameKey, similarity };
})();
