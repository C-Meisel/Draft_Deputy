"""JSON-file persistence for Draft Deputy: one file per concern in the data folder,
atomic writes, default-seeding on first run, and one-time migration of the
old Streamlit-era settings file."""

import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _data_dir() -> Path:
    """Where everything you enter is saved. On a Mac that's outside the code, so
    the app and the browser version share it and replacing the app can't erase
    it. Set DRAFT_DEPUTY_DATA to use a different folder (e.g. for testing)."""
    override = os.environ.get("DRAFT_DEPUTY_DATA")
    if override:
        return Path(override).expanduser().resolve()
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "Draft Deputy"
    return BASE_DIR / "data"


DATA_DIR = _data_dir()
OLD_SETTINGS_FILE = BASE_DIR / "ff_draft_settings.json"
STRATEGIES_DIR = DATA_DIR / "strategies"
STRATEGIES_ACTIVE_FILE = STRATEGIES_DIR / ".active"

DEFAULT_ROSTER = {"QB": 1, "RB": 2, "WR": 3, "TE": 1, "FLEX": 1, "DST": 1, "K": 1, "BE": 6}
DEFAULT_NUM_TEAMS = 12

DEFAULTS = {
    "settings": {
        "team_names": [f"Team {i + 1}" for i in range(DEFAULT_NUM_TEAMS)],
        "my_team_idx": 0,
        "num_teams": DEFAULT_NUM_TEAMS,
        "draft_rounds": 16,
        "roster_config": DEFAULT_ROSTER,
    },
    "draft": {"picks": []},
    "notes": {},
    "rankings": {"uploadedAt": None, "sourceFilename": None, "players": []},
    # A second, optional file — projected points per player, from whatever
    # separate source the user tracks that in (not part of the FantasyPros
    # rankings export). Joined to rankings players by name+team in the
    # frontend (see frontend/js/projections.js) to fill the list view's
    # "Proj Pts" column; never required for the app to function.
    "projections": {"uploadedAt": None, "sourceFilename": None, "rows": []},
    "draftPlan": {},  # {"<round>": {"posTarget": str, "targets": str}}
    "keepers": {"enabled": False, "active": None, "items": []},
    # items: [{"name": str, "updatedAt": str,
    #          "keepers": [{"teamIdx": int, "playerId": str, "playerName": str, "team": str, "round": int}]}]
    "draftSetups": {"active": None, "items": []},
    # A named, saveable bundle of everything you'd configure *before* a
    # draft starts — league settings, roster config, the planner, and the
    # rankings file — so a whole league's setup can be snapshotted and
    # recalled later. Deliberately excludes draft/notes/keepers/strategies:
    # those already have their own save story, and picks especially
    # shouldn't get silently overwritten by loading a setup.
    # items: [{"name": str, "updatedAt": str, "settings": {...}, "draftPlan": {...}, "rankings": {...}}]
}

FILES = {
    "settings": DATA_DIR / "settings.json",
    "draft": DATA_DIR / "draft_state.json",
    "notes": DATA_DIR / "notes.json",
    "rankings": DATA_DIR / "rankings_cache.json",
    "projections": DATA_DIR / "projections_cache.json",
    "draftPlan": DATA_DIR / "draft_plan.json",
    "keepers": DATA_DIR / "keepers.json",
    "draftSetups": DATA_DIR / "draft_setups.json",
    "strategies": STRATEGIES_DIR,  # a directory of .txt files, not a single JSON file — see below
}


def _atomic_write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2))
    os.replace(tmp, path)


def _migrated_settings() -> dict:
    settings = dict(DEFAULTS["settings"])
    if OLD_SETTINGS_FILE.exists():
        try:
            old = json.loads(OLD_SETTINGS_FILE.read_text())
            settings.update({k: v for k, v in old.items() if k in settings})
        except (json.JSONDecodeError, OSError):
            pass
    return settings


def init_data_files() -> None:
    """Create data/ and seed any missing resource file with defaults
    (settings.json is seeded from the old ff_draft_settings.json if present)."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    STRATEGIES_DIR.mkdir(parents=True, exist_ok=True)
    for name, path in FILES.items():
        if name == "strategies":
            continue  # a directory of real .txt files, not a seeded JSON blob
        if path.exists():
            continue
        seed = _migrated_settings() if name == "settings" else DEFAULTS[name]
        _atomic_write(path, seed)


def read_json(name: str):
    if name == "strategies":
        return _read_strategies()
    path = FILES[name]
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return DEFAULTS[name]


def write_json(name: str, data) -> None:
    if name == "strategies":
        _write_strategies(data)
        return
    _atomic_write(FILES[name], data)


# ── Strategy notes: one real .md file per strategy, so they're editable
# outside the app too (and render nicely on GitHub/in an editor), rather
# than one JSON blob nobody else can read. Old .txt strategies from before
# .md became the default are migrated in place the first time the server
# starts post-upgrade; a .txt can still be uploaded from the UI any time
# (see strategyView.js) and is just saved as .md like everything else. ──
_UNSAFE_FILENAME_CHARS = re.compile(r'[\/\\:\*\?"<>\|]')
_STRATEGY_EXT = ".md"
_STRATEGY_GLOB_EXTS = ("*.md", "*.txt")  # read both; .txt only matters pre-migration


def _safe_strategy_filename(name: str) -> str:
    cleaned = _UNSAFE_FILENAME_CHARS.sub("-", str(name or "")).strip().strip(".")
    return cleaned or "Untitled"


def _migrate_txt_strategies_to_md() -> None:
    """One-time upgrade path: rename Foo.txt -> Foo.md, skipping any name
    that already has a .md (never overwrite/lose data on a collision)."""
    for path in STRATEGIES_DIR.glob("*.txt"):
        md_path = path.with_suffix(_STRATEGY_EXT)
        if not md_path.exists():
            path.rename(md_path)


def _read_strategies() -> dict:
    STRATEGIES_DIR.mkdir(parents=True, exist_ok=True)
    _migrate_txt_strategies_to_md()
    items = []
    paths = [p for pattern in _STRATEGY_GLOB_EXTS for p in STRATEGIES_DIR.glob(pattern)]
    for path in sorted(paths):
        try:
            text = path.read_text()
        except OSError:
            continue
        updated_at = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).isoformat()
        items.append({"name": path.stem, "text": text, "updatedAt": updated_at})

    active = None
    if STRATEGIES_ACTIVE_FILE.exists():
        active = STRATEGIES_ACTIVE_FILE.read_text().strip() or None
    if active not in {i["name"] for i in items}:
        active = items[0]["name"] if items else None

    return {"active": active, "items": items}


def _write_strategies(data: dict) -> None:
    STRATEGIES_DIR.mkdir(parents=True, exist_ok=True)
    items = data.get("items") or []

    keep_names = set()
    for item in items:
        filename = _safe_strategy_filename(item.get("name"))
        keep_names.add(filename)
        (STRATEGIES_DIR / f"{filename}{_STRATEGY_EXT}").write_text(item.get("text") or "")

    for pattern in _STRATEGY_GLOB_EXTS:
        for path in STRATEGIES_DIR.glob(pattern):
            if path.stem not in keep_names:
                path.unlink()

    active = data.get("active") or ""
    STRATEGIES_ACTIVE_FILE.write_text(active)
