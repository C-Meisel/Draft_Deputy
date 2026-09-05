// Keeper auto-draft: when keepers are enabled, whichever player is
// assigned to a team for a given round gets pushed onto draft.picks
// automatically the moment it becomes that team's turn — same snake-order
// math draftActions/ticker use, just triggered without a manual click.
(function () {
  window.App = window.App || {};

  function activeKeeperItem() {
    const k = App.state.keepers;
    if (!k) return null;
    return k.items.find((i) => i.name === k.active) || null;
  }

  function keeperFor(teamIdx, round) {
    const item = activeKeeperItem();
    if (!item) return null;
    return item.keepers.find((k) => k.teamIdx === teamIdx && k.round === round && k.playerId) || null;
  }

  // The active preset's entry for this player (resolved playerId only),
  // regardless of whether their round has come up yet — the single source
  // of truth for "is this player somebody's keeper" used by both the 🔒
  // badge and the pre-round draft lock below. Nothing if keepers are off.
  function keeperEntryForPlayer(playerId) {
    if (!App.state.keepers || !App.state.keepers.enabled) return null;
    const item = activeKeeperItem();
    if (!item) return null;
    return item.keepers.find((k) => k.playerId === playerId) || null;
  }

  // True once a player is assigned as a keeper but hasn't actually been
  // drafted yet — i.e. it's locked to whoever's keeper it is and shouldn't
  // be pickable by anyone else (or by that team early) until their round.
  function isPendingKeeper(playerId) {
    if (!keeperEntryForPlayer(playerId)) return false;
    return !App.state.draft.picks.some((p) => p.playerId === playerId);
  }

  // Fills in every consecutive upcoming pick that's covered by a keeper,
  // starting from whatever the current next pick is. Stops (without
  // erroring) at the first pick that either has no keeper assigned or
  // whose keeper can't be resolved — e.g. the player name doesn't match
  // anything in the uploaded rankings, or it was already drafted by
  // someone else — leaving that pick for a normal manual draft instead.
  // Returns true if any pick was added (caller is responsible for saving).
  function autoFillKeeperPicks() {
    if (!App.state.keepers || !App.state.keepers.enabled) return false;
    const rankings = App.state.rankings;
    if (!rankings || !rankings.players || !rankings.players.length) return false;

    let added = false;
    for (;;) {
      const settings = App.state.settings;
      const pickState = App.snakeDraft.currentPickState({
        draftedTotal: App.state.draft.picks.length,
        numTeams: settings.num_teams,
        mySlot: settings.my_team_idx + 1,
        draftRounds: settings.draft_rounds,
      });
      if (pickState.draftComplete) break;

      const keeper = keeperFor(pickState.teamSlot - 1, pickState.round);
      if (!keeper) break;

      const alreadyDrafted = App.state.draft.picks.some((p) => p.playerId === keeper.playerId);
      const playerExists = rankings.players.some((p) => p.playerId === keeper.playerId);
      if (alreadyDrafted || !playerExists) break;

      App.state.draft.picks.push({
        playerId: keeper.playerId,
        status: pickState.isMyPick ? 'mine' : 'other',
        isKeeper: true,
      });
      added = true;
    }
    return added;
  }

  const KEEPER_TARGET_MARKER = '🔒 Keeper: ';

  // Mirrors *my* keeper into the Planner's Player Targets field for
  // whichever round it's assigned to, so it doesn't have to be retyped by
  // hand there too. Fully resyncs on every call — strips any previously
  // added marker line from every round, then re-adds it wherever the
  // keeper currently sits — so a moved round, renamed player, or cleared
  // keeper never leaves a stale line behind. Only ever touches lines
  // carrying the marker, so it never disturbs targets typed by hand.
  function syncMyKeeperIntoPlanner() {
    const settings = App.state.settings;
    const plan = App.state.draftPlan;
    if (!settings || !plan) return;

    for (const round of Object.keys(plan)) {
      const entry = plan[round];
      if (entry && entry.targets && entry.targets.includes(KEEPER_TARGET_MARKER)) {
        entry.targets = entry.targets
          .split('\n')
          .filter((line) => !line.startsWith(KEEPER_TARGET_MARKER))
          .join('\n')
          .replace(/^\n+/, '');
      }
    }

    const item = activeKeeperItem();
    const mine = item && item.keepers.find((k) => k.teamIdx === settings.my_team_idx);
    if (!mine || !mine.round || !mine.playerName) return;

    const target = App.ui.plannerPanel.entryForRound(mine.round);
    const line = `${KEEPER_TARGET_MARKER}${mine.playerName}`;
    target.targets = target.targets ? `${line}\n${target.targets}` : line;
  }

  App.keeperActions = {
    activeKeeperItem, keeperFor, keeperEntryForPlayer, isPendingKeeper, autoFillKeeperPicks,
    syncMyKeeperIntoPlanner,
  };
})();
