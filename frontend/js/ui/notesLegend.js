// Reference for the icons that show up in the player table's Quick Notes
// column: the typed #tags from notes.js's TAG_ICONS (rendered straight
// from that list so it can't drift out of sync if a tag is ever
// added/renamed there), plus the 🔒 keeper lock and the "#<number>"
// position-rank tag, neither of which is a fixed icon from that list but
// both of which appear in the same column. Rendered via .notes-legend-list into the
// ⓘ hover/focus popup on the table's "Quick Notes" header (see
// .notes-info-icon in main.css) — querySelectorAll rather than a single
// getElementById in case that ever becomes more than one place again.
// Purely static content — nothing here depends on app state, so it's
// rendered once at boot rather than wired into the main renderAll().
(function () {
  window.App = window.App || {};

  function render() {
    const targets = document.querySelectorAll('.notes-legend-list');
    if (!targets.length) return;

    const rows = App.notes.TAG_ICONS.map(({ tag, icon }) => `
      <li><span class="notes-legend-icon">${icon}</span><span>${App.util.escapeHtml(tag)}</span></li>`);

    rows.push(`
      <li><span class="notes-legend-icon">🔒</span><span>Kept — set automatically from the Keepers table, not a typed tag</span></li>`);

    rows.push(`
      <li><span class="notes-legend-icon">WR39</span><span>#&lt;number&gt; — the position rank you're targeting them at, e.g. #39 on a WR shows WR39</span></li>`);

    const html = rows.join('');
    targets.forEach((el) => { el.innerHTML = html; });
  }

  App.ui = App.ui || {};
  App.ui.notesLegend = { render };
})();
