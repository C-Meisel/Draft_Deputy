// Per-player notes: tag parsing for the quick-glance table column.
// Add new tags here — this table is the only thing that needs to change.
(function () {
  window.App = window.App || {};

  const TAG_ICONS = [
    { tag: '#DoNotDraft', icon: '❌' },
    { tag: '#High', icon: '🟢' },
    { tag: '#Handcuff', icon: '🔗' },
    { tag: '#DartThrow', icon: '🎯' },
    { tag: '#MixedSignals', icon: '🟡' },
    { tag: '#Sleeper', icon: '😴' },
    { tag: '#HighFloor', icon: '🏗️' },
    { tag: '#HighUpside', icon: '📈' },
    { tag: '#HighVariance', icon: '🎢' },
    { tag: '#LowFloor', icon: '🕳️' },
    { tag: '#Low', icon: '🔴' },
    { tag: '#Bust', icon: '🛑' },
    { tag: '#LeagueWinner', icon: '🏆' },
  ];

  // The alternation must be grouped before the trailing lookahead — `|` has
  // the lowest precedence of any regex operator, so `a|b(?!X)` only guards
  // `b`, not `a`. Wrapped in (?:...), the boundary check applies to every
  // tag alike, which is what actually stops "#High" from matching inside
  // "#HighFloor" (longest-first ordering alone doesn't prevent that).
  const TAG_PATTERN = new RegExp(
    '(?:' +
    TAG_ICONS
      .map(({ tag }) => tag)
      .sort((a, b) => b.length - a.length)
      .map((tag) => tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|')
    + ')' + String.raw`(?![a-zA-Z0-9])`,
    'gi',
  );
  const ICON_BY_TAG = new Map(TAG_ICONS.map(({ tag, icon }) => [tag.toLowerCase(), icon]));

  // Tags stack: every occurrence gets its icon, in the order it appears in
  // the text — so "#Sleeper #DartThrow" shows both, and "#High #High"
  // shows the green circle twice.
  function tagIcon(text) {
    if (!text) return '';
    let icons = '';
    for (const match of text.matchAll(TAG_PATTERN)) {
      icons += ICON_BY_TAG.get(match[0].toLowerCase()) || '';
    }
    return icons;
  }

  // A bare "#<number>" (e.g. "#39") is a positional-rank tag — the spot the
  // player's targeted to come off the board at, within their own position.
  // Rendered as POS+number (e.g. "#39" on a WR → "WR39") rather than an
  // icon, since it's a number that varies per note, not a fixed symbol.
  // Same trailing-boundary guard as TAG_PATTERN so "#39" doesn't match
  // inside something like "#392". Only the first one counts — a player has
  // one target rank, not a stack of them.
  const RANK_PATTERN = /#(\d+)(?![a-zA-Z0-9])/;

  function rankLabel(text, posGroup) {
    if (!text || !posGroup) return '';
    const match = text.match(RANK_PATTERN);
    return match ? `${posGroup}${match[1]}` : '';
  }

  function getNote(playerId) {
    return (App.state.notes[playerId] && App.state.notes[playerId].text) || '';
  }

  function setNote(playerId, text) {
    if (text) {
      App.state.notes[playerId] = { text, updatedAt: new Date().toISOString() };
    } else {
      delete App.state.notes[playerId];
    }
  }

  // Exported so ui/notesLegend.js can render the tag list without keeping
  // its own copy in sync by hand.
  App.notes = { TAG_ICONS, tagIcon, rankLabel, getNote, setNote };
})();
