// Player identity + FantasyPros row normalization.
(function () {
  window.App = window.App || {};

  function slugify(s) {
    return String(s || '').toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  // Stable across rankings re-uploads (rank/tier shift as rankings update
  // during the preseason; name+team doesn't) — the join key across
  // rankings/draft/notes.
  function playerId(name, team) {
    return `${slugify(name)}-${slugify(team)}`;
  }

  // "WR1" -> {posGroup:"WR", posRank:1}; "DST" -> {posGroup:"DST", posRank:null}
  function splitPos(posRaw) {
    const m = String(posRaw || '').trim().match(/^([A-Za-z]+)(\d*)$/);
    if (!m) return { posGroup: String(posRaw || '').toUpperCase(), posRank: null };
    return { posGroup: m[1].toUpperCase(), posRank: m[2] ? parseInt(m[2], 10) : null };
  }

  function normalizeHeaderKey(key) {
    return String(key || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .replace(/^_+|_+$/g, '');
  }

  function firstValue(raw, aliases) {
    const normalizedAliases = aliases.map((a) => normalizeHeaderKey(a));
    for (const [key, value] of Object.entries(raw)) {
      const normalizedKey = normalizeHeaderKey(key);
      const isMatch = normalizedAliases.includes(normalizedKey);
      if (!isMatch) continue;
      const cleaned = String(value ?? '').trim();
      if (cleaned !== '') return value;
    }
    return '';
  }

  // rawRows: parsed CSV rows (string values, FantasyPros headers) -> ranked player objects
  function normalizeRankings(rawRows) {
    const players = [];
    for (const raw of rawRows) {
      const rk = parseFloat(raw['RK']);
      if (!Number.isFinite(rk)) continue; // matches the old dropna(subset=['RK'])
      const tierRaw = parseFloat(raw['TIERS']);
      const tier = Number.isFinite(tierRaw) ? Math.trunc(tierRaw) : 99;
      const name = raw['PLAYER NAME'] || '';
      const team = raw['TEAM'] || '';
      const posRaw = raw['POS'] || '';
      const { posGroup, posRank } = splitPos(posRaw);
      players.push({
        playerId: playerId(name, team),
        rk: Math.trunc(rk),
        tier,
        name,
        team,
        pos: posRaw,
        posGroup,
        posRank,
        bye: firstValue(raw, ['BYE WEEK', 'BYE']),
        ecrVsAdp: firstValue(raw, ['ECR VS. ADP', 'ECR VS ADP', 'ECR/ADP', 'ECR - ADP', 'ADP']),
      });
    }
    players.sort((a, b) => a.rk - b.rk);
    return players;
  }

  App.players = { slugify, playerId, splitPos, normalizeRankings, firstValue };
})();
