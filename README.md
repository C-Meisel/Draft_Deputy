# FF Draft Aid

## Run it

```
python3 server.py
```

Opens your browser automatically. Stop with Ctrl+C.

## Data

Everything lives in `data/` as plain JSON files, so it's easy to inspect or back up:

- `settings.json` — league settings (teams, roster config, your draft slot)
- `draft_state.json` — every pick made so far
- `notes.json` — your per-player notes
- `rankings_cache.json` — the last CSV you uploaded, so you don't have to re-upload
  after a restart
- `keepers.json` — saved keeper presets (see below)

## Keepers

For leagues where each team keeps one player at a set round, open **🔒 Keepers**
in the sidebar. It auto-populates a row per team; type a player into the
**Keeper** column (it only accepts names that match the uploaded rankings —
matches turn black, unmatched text stays flagged in red) and set the round
they're kept at. Check **Keepers active this draft** and each team's keeper
gets drafted for them automatically the instant the draft reaches their pick
in that round — no manual clicking needed.

The whole table is a named, saveable preset (e.g. `MyLeague_keeper_2026`) —
use **+ New** to start another one and the **preset dropdown** to switch back.
Presets persist across restarts in `data/keepers.json`, same as everything
else.

Two things worth knowing:
- Turning keepers on can immediately fill round-1 picks (if any team's keeper
  round is 1), which locks the "Number of teams"/"Draft rounds" sliders the
  same way a manual pick does — get those settings right first.
- Undo (✕ on a roster row, or the Undo button) removes a pick by player, not
  by draft position. Undoing an early pick shifts what round/team every later
  pick in the array is treated as belonging to — true for manual picks too,
  but worth knowing since a keeper can end up auto-refilling a now-shifted
  slot. Prefer Reset Draft over undoing early picks once keepers are live.

## Notes & tags

Click a player's name to open a notes panel. Add `#High` or `#DoNotDraft` anywhere
in the text to get a quick-glance 🟢 or ❌ in the table's Notes column.

## Starting fresh next year

Delete `data/notes.json` and `data/rankings_cache.json` (and `data/draft_state.json`
if you want a clean draft too). `settings.json` and all the code stay untouched.

## Publishing to GitHub

Everything personal (team names, roster settings, draft state, notes, keeper
presets, the cached rankings CSV) lives under `data/`, which `.gitignore`
already excludes, along with the legacy `ff_draft_settings.json`. So the repo
itself — code, `README.md`, nothing else — is safe to push as-is; a fresh
`git clone` regenerates an empty `data/` with defaults on first run. Once
you're ready: `git init`, `git add .`, `git commit`, then create the GitHub
repo and push.

## Notes

- Single tab only — two browser tabs open at once can overwrite each other's saves.
- `ff_draft_aid.py` (the old Streamlit version) is kept around as a reference/fallback
  and can be deleted once you're happy with this version.
