// Ports fill_roster_slots: assigns drafted players to roster slots in
// ESPN display order (starters QB->RB->WR->TE->K->DST, then FLEX from
// RB/WR/TE overflow, then bench).
(function () {
  window.App = window.App || {};

  const STARTER_ORDER = ['QB', 'RB', 'WR', 'TE', 'K', 'DST'];
  const FLEX_POOL = ['RB', 'WR', 'TE'];

  // myTeam: array of player objects (must have playerId + posGroup)
  // cfg: {QB,RB,WR,TE,FLEX,DST,K,BE} counts
  // returns [[slotLabel, playerOrNull], ...]
  function fillRosterSlots(myTeam, cfg) {
    const pools = {};
    for (const p of myTeam) {
      (pools[p.posGroup] = pools[p.posGroup] || []).push(p);
    }
    const placed = new Set();
    const slots = [];

    for (const pos of STARTER_ORDER) {
      const count = cfg[pos] || 0;
      for (let i = 0; i < count; i++) {
        const avail = (pools[pos] || []).filter((p) => !placed.has(p.playerId));
        if (avail.length) {
          slots.push([pos, avail[0]]);
          placed.add(avail[0].playerId);
        } else {
          slots.push([pos, null]);
        }
      }
    }

    const flexCount = cfg.FLEX || 0;
    for (let i = 0; i < flexCount; i++) {
      // In draft order across RB/WR/TE together — not grouped position by
      // position (that would let a late-drafted RB bump an earlier-drafted
      // WR into FLEX just for being RB). myTeam is already in draft order.
      const flexPool = myTeam.filter((p) => FLEX_POOL.includes(p.posGroup) && !placed.has(p.playerId));
      if (flexPool.length) {
        slots.push(['FLEX', flexPool[0]]);
        placed.add(flexPool[0].playerId);
      } else {
        slots.push(['FLEX', null]);
      }
    }

    const bench = myTeam.filter((p) => !placed.has(p.playerId));
    const beCount = cfg.BE || 0;
    for (let i = 0; i < beCount; i++) {
      if (i < bench.length) {
        slots.push(['BE', bench[i]]);
        placed.add(bench[i].playerId);
      } else {
        slots.push(['BE', null]);
      }
    }

    return slots;
  }

  App.rosterFill = { fillRosterSlots };
})();
