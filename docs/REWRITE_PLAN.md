# Rewrite FF Draft Aid: Streamlit → local HTML/JS + tiny Python server

## Context

The Streamlit app (`ff_draft_aid.py`) has hit real limits. Its rerun-the-whole-script
model plus a canvas-rendered dataframe forced increasingly hacky workarounds just to
get "click anywhere on a row to select a player" working (culminating in a CSS
overlay-button hack to fight a Streamlit internal positioning quirk). With ~750 player
rows now rendered as individual widgets and no virtualization, the app reruns
everything on every click and has become slow. On top of that, the user wants to add
per-player notes with tag-derived quick-glance icons (🟢 `#High`, ❌ `#DoNotDraft`) —
a feature that's trivial in plain HTML/JS (a click handler, a textarea, a regex) but
would mean *more* per-row Streamlit widgets, making the performance problem worse.

The user also flagged that the current single 744-line `.py` file is clunky and asked
for better organization.

Decision, reached through discussion: rewrite as a plain HTML/CSS/JS frontend backed
by a tiny stdlib-only Python HTTP server, whose only job is serving files and
persisting state to inspectable JSON files on disk (mirroring the existing
`ff_draft_settings.json` pattern, extended). This was chosen over a zero-server
static-file + `localStorage` approach specifically because the user will be editing
notes regularly over the preseason and wants that data (plus draft-day state) to
survive browser cache clears / browser switches / crashes — properties `localStorage`
doesn't reliably give, and which matter for data accumulated over a season. Module
splitting turned out not to be the deciding factor (classic `<script>` tags work
without a server too) — disk-backed durability is.

Also fixing along the way: draft picks / my-roster are currently **not** persisted
(only league settings are) — a real gap for a multi-hour live draft. The rewrite
persists draft state too.

## Architecture

**Backend**: `http.server.ThreadingHTTPServer` + a custom handler. No Flask/pip
dependencies — zero-install launch stays a priority. Its entire job: serve static
frontend files, and expose a small, uniform JSON-file read/write API. All app logic
(CSV parsing, snake-draft math, roster-fill, tag parsing, rendering) lives in the
frontend.

**Frontend**: vanilla JS, split into single-purpose files loaded via classic
`<script src="...">` tags (no build step, no bundler). Each file attaches its
exports to a shared `window.App` namespace object to avoid polluting globals.

**Persistence**: one JSON file per concern under `data/`, not one giant blob —
this is what makes the "start fresh next year" story a one-line reset (delete
`notes.json` + `rankings_cache.json`, keep everything else) and keeps each file
small enough to hand-inspect or back up individually.

## Directory layout

```
Draft_aid_2026/
  ff_draft_aid.py              # existing Streamlit version — left in place as reference until the rewrite is validated, then removable
  ff_draft_settings.json       # existing — migrated into data/settings.json on first run of the new app

  server.py                    # entry point: python3 server.py — binds port, opens browser, serves forever
  lib/
    storage.py                 # JSON read/write, atomic write (temp file + os.replace), default-seeding on first run, one-time migration of the old settings file
    http_handler.py            # static file serving (explicit MIME map) + /api/* routing

  data/
    settings.json              # league settings (direct evolution of ff_draft_settings.json)
    draft_state.json           # ordered array of picks — source of truth for round/pick math
    notes.json                 # per-player notes, keyed by playerId
    rankings_cache.json        # last-uploaded CSV, parsed to JSON (survives refresh, no re-upload needed)

  frontend/
    index.html
    styles/
      main.css
    js/
      main.js                  # bootstraps app, wires modules, owns render loop
      api.js                   # fetch() wrappers for the 4 resources (GET/POST each)
      csv.js                   # hand-rolled CSV parser (handles quoted fields) + FantasyPros column normalization
      players.js                # playerId derivation (slug of name+team — stable across rankings re-uploads, NOT rank-based), POS/POS-rank splitting
      snakeDraft.js              # round/pick/teamSlot/isMyPick math, derived from array position — single source of truth
      rosterFill.js               # roster-slot-filling algorithm (QB→RB→WR→TE→K→DST, then FLEX, then bench) — ports fill_roster_slots
      draftActions.js              # mark mine/other, undo — mutates in-memory state + triggers persistence
      notes.js                      # tag parsing (#High → 🟢, #DoNotDraft → ❌ — simple lookup table), debounced save
      state.js                       # central in-memory app state + re-render triggering
      ui/
        ticker.js                    # draft board ticker (ports build_ticker_html)
        statsBar.js                  # round / pick / WRs taken / RBs taken
        actionBar.js                 # selected player + Draft/Undo buttons
        playerTable.js               # search, position tabs, click-row-to-select, quick-glance notes column
        myTeam.js                    # roster panel, remove button, CSV export
        myPicks.js                   # my-picks-by-round table
        settingsPanel.js             # league settings form (+ lock guard, see below)
        notesModal.js                # note editor panel, opened by clicking a player name
```

This splits the current single file into ~3 backend files and ~16 small frontend
modules, each with one clear responsibility — directly addressing the "one big file
is clunky" feedback.

## State shape & API

`draft_state.json` stores only an **ordered array**; round/pick/turn/isMyPick are
always *derived* from array position (via `snakeDraft.js`), never stored — this
mirrors the current app's actual behavior (including that undoing a non-final pick
retroactively renumbers everyone after it) rather than introducing a new edge case.

```jsonc
// data/draft_state.json
{ "picks": [
    { "playerId": "ja-marr-chase-cin", "status": "mine" },
    { "playerId": "some-kicker-nyj",   "status": "other" }
] }

// data/settings.json
{ "team_names": [...], "my_team_idx": 3, "num_teams": 12,
  "draft_rounds": 16, "roster_config": {"QB":1,"RB":2,"WR":3,"TE":1,"FLEX":1,"DST":1,"K":1,"BE":6} }

// data/notes.json
{ "ja-marr-chase-cin": { "text": "Elite WR1 #High, huge target share", "updatedAt": "..." } }

// data/rankings_cache.json
{ "uploadedAt": "...", "sourceFilename": "...",
  "players": [ { "playerId": "...", "rk": 1, "tier": 1, "name": "...", "team": "CIN", "pos": "WR", "posRank": 1, "bye": 12, "ecrVsAdp": "+2" }, ... ] }
```

API — one uniform pattern (full-file GET/POST) across all four resources, kept
deliberately simple since payloads are small (max ~750 rows):

```
GET  /                    → frontend/index.html + static assets
GET  /api/settings   POST /api/settings
GET  /api/draft       POST /api/draft
GET  /api/notes       POST /api/notes
GET  /api/rankings    POST /api/rankings
```

CSV parsing stays 100% client-side (`csv.js`); the browser parses the uploaded file
and POSTs the already-parsed JSON to `/api/rankings` for caching — the server never
touches CSV, keeping it a generic JSON-blob persister.

Write timing, handled client-side: draft/undo POSTs immediately (durability matters
live); notes save on a debounce (~500ms after last keystroke, and on modal close) —
but the 🟢/❌ quick-glance icon re-renders instantly from in-memory state on every
keystroke, never waiting on the network.

## Notable behaviors carried over / fixed

- **Fixed**: draft picks + roster now persist to disk (`draft_state.json`), not just
  league settings — survives restarts/crashes mid-draft.
- **Carried over**: undo-by-name semantics (removing an arbitrary pick, not just the
  latest, renumbers later picks) — this is today's actual behavior; not changing it.
- **New safety guard**: `settingsPanel.js` warns (or locks) `num_teams` /
  `my_team_idx` / `draft_rounds` once `draft_state.json` has any picks, since those
  values retroactively change the meaning of every historical pick.
- **Season reset story**: next year, delete `data/notes.json` and
  `data/rankings_cache.json` (optionally `draft_state.json`) — `settings.json` and
  all code stay untouched. Document this as a one-line note in the README.

## Local-app specifics

- `ThreadingHTTPServer`, explicit `Content-Type` map for `.html/.js/.css/.json`
  (don't trust OS mimetypes — a wrong MIME type on `.js` is a silent failure mode).
- Atomic writes (`temp file + os.replace`) for every JSON file — protects against a
  half-written file if the process is killed mid-save.
- Resolve paths via `Path(__file__).resolve().parent`, not CWD.
- Bind `127.0.0.1` only (no LAN exposure — no auth exists, so don't expose mutation
  endpoints beyond localhost).
- Port fallback: try a default port, retry a few sequential ones on `OSError`, print
  whichever one it lands on (guards against a leftover process from a prior session).
- Launch: `python3 server.py` → seed `data/*.json` with defaults (migrating the old
  `ff_draft_settings.json` on first run if present) → bind → `webbrowser.open()` →
  serve until Ctrl+C. One command, no install step — strictly simpler than today's
  self-relaunch-into-streamlit trick.
- Single-tab assumption: concurrent tabs can clobber each other's saves (last write
  wins). Acceptable for a single-user tool; worth one line in the README rather than
  building locking for it.

## Build order

1. `server.py` + `lib/` (storage, routing, static serving) + empty `data/*.json`
   seeding + settings migration — verify the server boots and serves a placeholder
   page.
2. `csv.js`, `players.js`, `snakeDraft.js`, `rosterFill.js` — port the pure-logic
   pieces first, since the whole UI depends on them and they're the most direct
   translations from the existing Python.
3. Core UI: `playerTable.js`, `actionBar.js`, `statsBar.js`, `ticker.js`,
   `draftActions.js`, `state.js` — get feature parity on the main draft-tracking loop
   working end-to-end (upload CSV → see table → click row → draft → see ticker/stats
   update) before adding notes.
4. `myTeam.js`, `myPicks.js`, `settingsPanel.js` — round out feature parity with the
   current app.
5. `notes.js`, `notesModal.js`, quick-glance column in `playerTable.js` — the new
   feature, built once the table/click infrastructure already exists to hang it off
   of.
6. Migrate `ff_draft_settings.json` → `data/settings.json`, smoke-test against a real
   FantasyPros CSV, leave `ff_draft_aid.py` in place as a fallback until confirmed
   working.

## Verification

- `python3 server.py` starts without errors, opens the browser to a working page.
- Upload a real FantasyPros CSV → table populates, position tabs show correct counts.
- Click a row anywhere (not just the text) → player selected → Draft button enables →
  drafting updates stats bar, ticker, my-team panel correctly, including snake-draft
  turn logic (mine vs. other).
- Restart `server.py` mid-draft → picks and roster are still there.
- Add a note with `#High` → 🟢 appears in the table instantly, before the debounced
  save fires; restart the server → note is still there.
- Confirm `data/*.json` are valid, individually-readable JSON files.
