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

## Access from your phone

The app is just a web page, so your phone's browser works fine — you don't need
a separate mobile app. The only catch: by default the server only listens for
connections from the same machine it's running on. To reach it from your phone
you need (1) the server listening for outside connections, and (2) a network
path from your phone to your computer.

**1. Start the server with `--lan`:**

```
python3 server.py --lan
```

There's no login on this app, so only do this on a network you trust — never
on public/coffee-shop WiFi.

**2. Get a network path from your phone to the computer:**

- **Same WiFi as the computer** (e.g. drafting from another room at home):
  no extra setup — skip to step 3.
- **Different location entirely** (no shared WiFi — most live drafts): install
  [Tailscale](https://tailscale.com) on both the computer and your phone
  (App Store / Google Play), sign into the same account on both, and they can
  reach each other directly and privately over the internet, wherever you
  each are — no public exposure, no router port-forwarding.

**3. On your phone**, go to `http://<ip>:8420` (or whatever port the terminal
printed), where `<ip>` is:
- the computer's Tailscale IP (Tailscale app → your computer's device → shows
  a `100.x.y.z` address), if using Tailscale, or
- the computer's WiFi IP (System Settings → Wi-Fi → Details, or `ipconfig
  getifaddr en0` in Terminal), if on the same WiFi.

**Before draft day:** test this end-to-end at least once — start the server
with `--lan`, turn off your phone's WiFi (so it's truly on cellular / a
different network) if testing the Tailscale path, and confirm the page loads
and a test pick saves. Also keep the computer plugged in and awake for the
whole draft (System Settings → Lock Screen → don't sleep) — closing the
laptop lid or letting it sleep drops the server.

## Notes

- Single tab only — two browser tabs open at once can overwrite each other's saves.
