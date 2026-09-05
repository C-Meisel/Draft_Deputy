// Single source of truth for round/pick/turn math. Draft state only ever
// stores an ordered array of picks — round/overall/teamSlot/isMyPick are
// always *derived* from array position, never stored, so they can't drift.
(function () {
  window.App = window.App || {};

  // 1-based overall pick number -> {round, col, teamSlot}, snake order
  // (odd rounds go 1..N, even rounds go N..1).
  function teamSlotForPick(overall, numTeams) {
    const round = Math.floor((overall - 1) / numTeams) + 1;
    const col = ((overall - 1) % numTeams) + 1;
    const teamSlot = (round % 2 === 1) ? col : (numTeams - col + 1);
    return { round, col, teamSlot };
  }

  // Inverse: for a given round + my 1-based team slot, what overall pick is mine?
  function overallForSlot(round, teamSlot, numTeams) {
    const col = (round % 2 === 1) ? teamSlot : (numTeams - teamSlot + 1);
    return (round - 1) * numTeams + col;
  }

  // draftedTotal: number of picks made so far (array length).
  // mySlot: 1-based draft slot.
  function currentPickState({ draftedTotal, numTeams, mySlot, draftRounds }) {
    const currentOverall = draftedTotal + 1;
    const totalPicks = numTeams * draftRounds;
    if (draftedTotal >= totalPicks) {
      return { currentOverall, round: draftRounds, teamSlot: null, isMyPick: false, draftComplete: true };
    }
    const { round, teamSlot } = teamSlotForPick(currentOverall, numTeams);
    return { currentOverall, round, teamSlot, isMyPick: teamSlot === mySlot, draftComplete: false };
  }

  App.snakeDraft = { teamSlotForPick, overallForSlot, currentPickState };
})();
