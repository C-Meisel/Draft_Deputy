# Draft Deputy

A fantasy football draft aid that runs on your own computer, as a Mac app or in
your browser. Both use the same code and the same saved data.

## Install the Mac app

Needs an Apple Silicon Mac (M1 or later) on macOS 12 or later. On an Intel Mac or
Windows, use the [browser version](#run-it-in-your-browser) instead.

1. Download the `.zip` from the repo's **Releases** page and unzip it.
2. Drag **Draft Deputy** into your Applications folder.
3. Open it. The first time, macOS will block it because it isn't signed with a paid
   Apple Developer account. Go to **System Settings → Privacy & Security**, scroll
   down, and click **Open Anyway**. You only do this once per download.

Python is included, so there's nothing else to install.

## Run it in your browser

```
python3 server.py
```

Opens your browser automatically. Stop with Ctrl+C.

Don't have the app and the browser version open at the same time: they share
saved data, and each can overwrite the other's changes.

## Changing the code

There is one server (`server.py` and `lib/`) and one page (`frontend/`), used by
both versions. After a change:

- **Browser version:** restart `python3 server.py`.
- **App:** run `./build_app.sh`, then replace the app in Applications with the new
  `dist/Draft Deputy.app`. It also makes the `.zip` to attach to a GitHub Release.

`mac/main.swift` is only the window around the page: menus, file pickers,
downloads, saving on quit. Building needs Xcode (or its command line tools) and a
self-contained Python 3 such as Miniconda's; see the top of `build_app.sh`.

For a new version, change the number in `VERSION`, commit, and tag it (for example
`git tag v2027.2`). To go back, download an older release, or check out its tag
and rebuild. The 2026 version is tagged `v2026-final`.

## Data

On a Mac, everything you enter is saved in `~/Library/Application Support/Draft Deputy/`
(in the app: **Draft → Show Data Folder**), so replacing the app never touches it.
On other systems it's in `data/` next to the code. They're plain files, so they're
easy to inspect or back up:

- `settings.json` — league settings (teams, roster config, your draft slot)
- `draft_state.json` — every pick made so far
- `notes.json` — your per-player notes
- `rankings_cache.json`, `projections_cache.json` — the last CSVs you uploaded
- `keepers.json` — saved keeper presets (see below)
- `draft_setups.json`, `draft_plan.json` — saved setups and the round planner
- `strategies/` — your strategy notes, one `.md` file each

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
Presets persist across restarts in `keepers.json`, same as everything else.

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

Quit first. Then, in the data folder, delete `notes.json` and `rankings_cache.json`
(and `draft_state.json` if you want a clean draft too). Your league settings stay.

## Access from your phone

The app is just a web page, so your phone's browser works fine — you don't need
a separate mobile app. The only catch: by default the server only listens for
connections from the same machine it's running on. To reach it from your phone
you need (1) the server listening for outside connections, and (2) a network
path from your phone to your computer.

**1. Turn on phone access.** In the app, choose **Draft → Allow Phone Access**. It
shows the address to open on your phone, and turns itself off when you quit. If
macOS asks whether to allow incoming connections, click Allow.

In the browser version, start the server with `--lan` instead:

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

**3. On your phone**, go to `http://<ip>:8430` (or whatever port the app or
terminal showed), where `<ip>` is:
- the computer's Tailscale IP (Tailscale app → your computer's device → shows
  a `100.x.y.z` address), if using Tailscale, or
- the computer's WiFi IP (System Settings → Wi-Fi → Details, or `ipconfig
  getifaddr en0` in Terminal), if on the same WiFi.

**Before draft day:** test this end-to-end at least once — turn on phone
access, turn off your phone's WiFi (so it's truly on cellular / a
different network) if testing the Tailscale path, and confirm the page loads
and a test pick saves. Also keep the computer plugged in and awake for the
whole draft (System Settings → Lock Screen → don't sleep) — closing the
laptop lid or letting it sleep drops the server.

## Notes

- One open copy at a time — two tabs, or the app plus a tab or phone, can overwrite each
  other's saves.
