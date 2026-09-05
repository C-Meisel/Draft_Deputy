// Draft board ticker: one card per overall pick across all rounds,
// color-coded, auto-scrolled to the current pick.
(function () {
  window.App = window.App || {};

  // Only re-center the strip when the current pick actually changes — not
  // on every render() call. render() fires on lots of things that don't
  // move the draft forward (editing a keeper, tweaking a team name, etc.);
  // scrolling the board every time made unrelated edits feel like "the
  // whole draft refreshed".
  let lastScrolledOverall = null;

  function cardStyle(isCurrent, isMine, isPast) {
    if (isCurrent) {
      return { bg: '#e67e22', border: '#f39c12', color: '#fff', shadow: '0 0 14px 4px rgba(230,126,34,0.75)', scale: 'transform:scale(1.08);' };
    }
    if (isMine && isPast) return { bg: '#1e8449', border: '#27ae60', color: '#fff', shadow: 'none', scale: '' };
    if (isMine) return { bg: '#d5f5e3', border: '#27ae60', color: '#1a5e34', shadow: 'none', scale: '' };
    if (isPast) return { bg: '#2c3e50', border: '#3d5166', color: '#5d7a8a', shadow: 'none', scale: 'opacity:0.55;' };
    return { bg: '#1a2530', border: '#2c3e50', color: '#7f8c8d', shadow: 'none', scale: '' };
  }

  function render() {
    const el = document.getElementById('ticker');
    const { settings, draft } = App.state;
    const numTeams = settings.num_teams;
    const draftRounds = settings.draft_rounds;
    const mySlot = settings.my_team_idx + 1;
    const currentOverall = draft.picks.length + 1;

    // render() rebuilds the whole strip from scratch below (innerHTML), which
    // hands back a brand-new #ticker-strip element sitting at scrollLeft: 0.
    // render() fires on plenty of things that aren't a pick changing — e.g.
    // just clicking a player to select it — so without this, doing anything
    // in the app while mid-draft snapped the ticker back to the start.
    const prevStrip = document.getElementById('ticker-strip');
    const prevScrollLeft = prevStrip ? prevStrip.scrollLeft : null;

    let onClock = false;
    let cardsHtml = '';

    for (let round = 1; round <= draftRounds; round++) {
      for (let col = 1; col <= numTeams; col++) {
        const overall = (round - 1) * numTeams + col;
        const { teamSlot } = App.snakeDraft.teamSlotForPick(overall, numTeams);
        const name = settings.team_names[teamSlot - 1] || `Team ${teamSlot}`;
        const isMine = teamSlot === mySlot;
        const isCurrent = overall === currentOverall;
        const isPast = overall < currentOverall;
        if (isCurrent && isMine) onClock = true;

        const s = cardStyle(isCurrent, isMine, isPast);
        cardsHtml += `<div ${isCurrent ? 'id="ticker-current"' : ''} class="ticker-card" style="
          background:${s.bg};border-color:${s.border};color:${s.color};
          box-shadow:${s.shadow};${s.scale}">
          <div class="ticker-pick-label">PICK ${overall}</div>
          <div class="ticker-rd-label">Rd ${round}</div>
          <div class="ticker-team-name">${App.util.escapeHtml(name)}</div>
        </div>`;
      }
    }

    const banner = onClock ? `<div class="ticker-banner">🏈 &nbsp; YOU ARE ON THE CLOCK!</div>` : '';
    el.innerHTML = `${banner}<div id="ticker-strip">${cardsHtml}</div>`;

    if (currentOverall !== lastScrolledOverall) {
      lastScrolledOverall = currentOverall;
      const strip = document.getElementById('ticker-strip');
      const current = document.getElementById('ticker-current');
      // Center directly via scrollLeft math rather than scrollIntoView —
      // scrollIntoView's inline:'center' centers in the viewport, not
      // necessarily within #ticker-strip specifically, and its 'instant'
      // behavior value isn't part of the spec (only 'auto'/'smooth' are),
      // so support for it is inconsistent. Computing scrollLeft ourselves
      // is deterministic across browsers.
      if (strip && current) {
        strip.scrollLeft = current.offsetLeft - (strip.clientWidth / 2) + (current.offsetWidth / 2);
      }
    } else if (prevScrollLeft !== null) {
      // Not re-centering this time — restore wherever the user (or the last
      // re-center) had it scrolled to, instead of leaving the fresh strip at 0.
      const strip = document.getElementById('ticker-strip');
      if (strip) strip.scrollLeft = prevScrollLeft;
    }
  }

  App.ui = App.ui || {};
  App.ui.ticker = { render };
})();
