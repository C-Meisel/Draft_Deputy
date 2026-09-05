"""
Fantasy Football Draft Aid 2025

Usage (any of these work):
  streamlit run ff_draft_aid.py
  python ff_draft_aid.py
"""

import os
import sys

# ── Self-launcher ──────────────────────────────────────────────────────────────
# When run directly with Python (e.g. VS Code "Run File"), re-launch via
# Streamlit automatically.  We must check whether we're ALREADY inside a live
# Streamlit runtime first – Streamlit also sets __name__ == "__main__", so
# without this guard the launcher would fire on every re-run and open infinite
# browser windows.
if __name__ == "__main__":
    _in_streamlit = False
    try:
        from streamlit.runtime.scriptrunner import get_script_run_ctx
        _in_streamlit = get_script_run_ctx() is not None
    except Exception:
        pass

    if not _in_streamlit:
        from pathlib import Path
        import subprocess
        launch_args = [sys.executable, "-m", "streamlit", "run",
                       str(Path(__file__).resolve())]
        sys.exit(subprocess.call(launch_args))
# ──────────────────────────────────────────────────────────────────────────────

import json
from pathlib import Path

import streamlit as st
import streamlit.components.v1 as components
import pandas as pd
from io import BytesIO

# ── Persistent settings (survives browser/server restarts) ─────────────────────
_SETTINGS_FILE = Path(__file__).parent / "ff_draft_settings.json"

def _load_settings() -> dict:
    try:
        return json.loads(_SETTINGS_FILE.read_text())
    except Exception:
        return {}

def _save_settings(**kwargs):
    try:
        data = _load_settings()
        data.update(kwargs)
        _SETTINGS_FILE.write_text(json.dumps(data))
    except Exception:
        pass

st.set_page_config(
    page_title="🏈 FF Draft Aid 2025",
    layout="wide",
    initial_sidebar_state="expanded",
)

# ── Styling ────────────────────────────────────────────────────────────────────
st.markdown("""
<style>
  /* Hide Streamlit's top toolbar so it doesn't cover content */
  [data-testid="stHeader"]  { display: none !important; }
  [data-testid="stToolbar"] { display: none !important; }

  .block-container { padding-top: 1rem; padding-bottom: 0.5rem; }
  h1 { font-size: 1.5rem !important; margin-bottom: 0 !important; }
  h3 { font-size: 1.05rem !important; margin-bottom: 0.2rem !important; }
  .stTabs [data-baseweb="tab"] {
      font-size: 0.85rem; font-weight: 600; padding: 4px 12px;
  }
  .my-team-player {
      padding: 3px 6px; margin: 2px 0;
      border-left: 3px solid #27ae60;
      font-size: 0.82rem;
      border-radius: 0 4px 4px 0;
  }
  div[data-testid="stMetricValue"] { font-size: 2.1rem !important; font-weight: 800 !important; }
  div[data-testid="stMetricLabel"] { font-size: 1.4rem !important; font-weight: 700 !important; }
  /* Tighten gap between the stats row and the divider under it */
  .st-key-stats_bar div[data-testid="stVerticalBlock"] { gap: 0.25rem !important; }
  .st-key-stats_bar hr { margin-top: 0.25rem !important; margin-bottom: 0.25rem !important; }
  /* Tighten sidebar spacing */
  [data-testid="stSidebar"] .block-container { padding-top: 1rem; }
  /* Taller, bigger-font Draft + Undo buttons */
  .st-key-draft_action_bar [data-testid="baseButton-primary"],
  .st-key-draft_action_bar [data-testid="baseButton-secondary"] {
      min-height: 5rem !important;
      font-size: 1.6rem !important;
      font-weight: 700 !important;
  }
  /* Player table: header + row cell text (both built from the same st.columns
     widths, so they line up exactly regardless of font/content) */
  .ptable-h {
      font-size: 0.75rem; font-weight: 700; opacity: 0.6;
      text-transform: uppercase; letter-spacing: 0.03em;
      padding: 2px 4px; white-space: nowrap;
  }
  .ptable-c {
      font-size: 0.85rem; padding: 2px 4px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  /* Row wrapper: card styling + positioning context for the invisible click overlay */
  div[class*="st-key-rw_"] {
      position: relative;
      border: 1px solid rgba(128,128,128,0.25);
      border-radius: 6px;
      margin-bottom: 4px;
      padding: 4px 6px;
  }
  div[class*="st-key-rw_"]:hover { background: rgba(128,128,128,0.08); }
  /* Streamlit wraps the button in its own relatively-positioned, zero-height
     element-container — neutralize it so the button's inset:0 below resolves
     against the row wrapper itself, not that empty inner box. */
  div[class*="st-key-rw_"] [data-testid="stElementContainer"] {
      position: static !important;
  }
  /* The row's Draft-select button: stretched invisibly over the whole row so
     clicking anywhere on the row (not just its text) selects the player */
  div[class*="st-key-rw_"] [data-testid="stButton"] {
      position: absolute !important; inset: 0 !important; margin: 0 !important;
  }
  div[class*="st-key-rw_"] [data-testid="stButton"] button {
      width: 100%; height: 100%;
      opacity: 0; border: none; padding: 0; margin: 0;
      cursor: pointer; background: transparent;
  }
  /* Close gap between ticker and draft button */
  [data-testid="stCustomComponentV1"] { margin-bottom: -2.5rem !important; }
</style>
""", unsafe_allow_html=True)


# ── Data loading ───────────────────────────────────────────────────────────────
@st.cache_data(show_spinner="Loading rankings…")
def load_players(data: bytes) -> pd.DataFrame:
    df = pd.read_csv(BytesIO(data))
    # Strip quotes FantasyPros wraps around some values
    for col in df.columns:
        if df[col].dtype == object:
            df[col] = df[col].astype(str).str.strip('"').str.strip()
    df.columns = df.columns.str.strip().str.strip('"')

    df['RK']    = pd.to_numeric(df['RK'],    errors='coerce')
    df['TIERS'] = pd.to_numeric(df['TIERS'], errors='coerce')
    # "WR1" → "WR",  "RB12" → "RB",  etc.
    df['POS_GROUP'] = df['POS'].str.extract(r'^([A-Za-z]+)', expand=False).str.upper()

    df['BYE']       = df['BYE WEEK']      if 'BYE WEEK'    in df.columns else ''
    df['ECR VS. ADP'] = df['ECR VS. ADP'] if 'ECR VS. ADP' in df.columns else ''

    df = df.dropna(subset=['RK']).sort_values('RK').reset_index(drop=True)
    df['RK']    = df['RK'].astype(int)
    df['TIERS'] = df['TIERS'].fillna(99).astype(int)
    return df


# ── Session state ──────────────────────────────────────────────────────────────
_DEFAULT_ROSTER = {
    'QB': 1, 'RB': 2, 'WR': 3, 'TE': 1,
    'FLEX': 1, 'DST': 1, 'K': 1, 'BE': 6,
}

_DEFAULT_NUM_TEAMS = 12

_saved = _load_settings()

for _k, _v in {
    'drafted':          {},
    'my_team':          [],
    'file_bytes':       None,
    'num_teams':        _saved.get('num_teams',    _DEFAULT_NUM_TEAMS),
    'my_team_idx':      _saved.get('my_team_idx',  0),
    'draft_rounds':     _saved.get('draft_rounds', 16),
    'selected_player':  None,
    'roster_config':    _saved.get('roster_config', _DEFAULT_ROSTER),
    'team_names':       _saved.get('team_names',   [f"Team {i+1}" for i in range(_DEFAULT_NUM_TEAMS)]),
}.items():
    if _k not in st.session_state:
        st.session_state[_k] = _v


# ── Helpers ────────────────────────────────────────────────────────────────────
def mark_mine(name: str, row: pd.Series):
    st.session_state.drafted[name] = 'mine'
    if not any(p['name'] == name for p in st.session_state.my_team):
        st.session_state.my_team.append({
            'name':      name,
            'team':      row['TEAM'],
            'pos':       row['POS'],
            'pos_group': row['POS_GROUP'],
            'rk':        int(row['RK']),
            'tier':      int(row['TIERS']),
            'bye':       str(row.get('BYE', '')),
        })

def mark_other(name: str):
    st.session_state.drafted[name] = 'other'
    st.session_state.my_team = [p for p in st.session_state.my_team if p['name'] != name]

def undo_player(name: str):
    st.session_state.drafted.pop(name, None)
    st.session_state.my_team = [p for p in st.session_state.my_team if p['name'] != name]


def fill_roster_slots(my_team: list, cfg: dict) -> list[tuple]:
    """Return [(slot_label, player_dict_or_None), ...] in ESPN display order."""
    from collections import defaultdict
    pools: dict = defaultdict(list)
    for p in my_team:
        pools[p['pos_group']].append(p)

    placed: set = set()
    slots:  list = []

    # Starters: QB → RB → WR → TE → K → DST
    for pos in ('QB', 'RB', 'WR', 'TE', 'K', 'DST'):
        for i in range(cfg.get(pos, 0)):
            avail = [p for p in pools[pos] if p['name'] not in placed]
            if avail:
                slots.append((pos, avail[0]))
                placed.add(avail[0]['name'])
            else:
                slots.append((pos, None))

    # FLEX (RB / WR / TE overflow)
    for _ in range(cfg.get('FLEX', 0)):
        flex_pool = [p for grp in ('RB', 'WR', 'TE')
                     for p in pools[grp] if p['name'] not in placed]
        if flex_pool:
            slots.append(('FLEX', flex_pool[0]))
            placed.add(flex_pool[0]['name'])
        else:
            slots.append(('FLEX', None))

    # Bench: any unplaced player
    bench = [p for p in my_team if p['name'] not in placed]
    for i in range(cfg.get('BE', 0)):
        if i < len(bench):
            slots.append(('BE', bench[i]))
            placed.add(bench[i]['name'])
        else:
            slots.append(('BE', None))

    return slots


def build_ticker_html(team_names: list, my_slot: int,
                      draft_rounds: int, num_teams: int,
                      total_drafted: int) -> str:
    """
    Build a full self-contained HTML page for the ESPN-style sliding ticker.
    Rendered via st.components.v1.html so JavaScript executes properly.
    """
    current_overall = total_drafted + 1

    # All picks in order, with team slot (snake) and my-pick flag
    picks = []
    for rd in range(1, draft_rounds + 1):
        for col in range(1, num_teams + 1):
            overall   = (rd - 1) * num_teams + col
            team_slot = col if rd % 2 == 1 else (num_teams - col + 1)
            name      = (team_names[team_slot - 1]
                         if team_slot - 1 < len(team_names)
                         else f"Team {team_slot}")
            picks.append({
                'overall':    overall,
                'rd':         rd,
                'team_slot':  team_slot,
                'team_name':  name,
                'is_mine':    (team_slot == my_slot),
                'is_current': (overall == current_overall),
                'is_past':    (overall < current_overall),
            })

    on_clock = any(p['is_current'] and p['is_mine'] for p in picks)

    # Build card divs
    cards_html = ""
    for p in picks:
        cid = 'id="cur"' if p['is_current'] else ''
        if p['is_current']:
            bg, border, col, shadow = (
                '#e67e22','#f39c12','#fff',
                '0 0 14px 4px rgba(230,126,34,0.75)')
            scale = 'transform:scale(1.08);'
        elif p['is_mine'] and p['is_past']:
            bg, border, col, shadow = '#1e8449','#27ae60','#fff','none'
            scale = ''
        elif p['is_mine']:
            bg, border, col, shadow = '#d5f5e3','#27ae60','#1a5e34','none'
            scale = ''
        elif p['is_past']:
            bg, border, col, shadow = '#2c3e50','#3d5166','#5d7a8a','none'
            scale = 'opacity:0.55;'
        else:
            bg, border, col, shadow = '#1a2530','#2c3e50','#7f8c8d','none'
            scale = ''

        rd_label = f"Rd {p['rd']}"
        cards_html += f"""
<div {cid} style="
  display:inline-flex;flex-direction:column;align-items:center;justify-content:center;
  background:{bg};border:2px solid {border};color:{col};
  border-radius:10px;padding:7px 10px;min-width:90px;max-width:110px;
  flex-shrink:0;box-shadow:{shadow};{scale}transition:transform 0.2s;">
  <div style="font-size:0.58rem;font-weight:800;letter-spacing:.06em;opacity:.85;">PICK {p['overall']}</div>
  <div style="font-size:0.55rem;opacity:.6;margin-bottom:3px;">{rd_label}</div>
  <div style="font-size:0.72rem;font-weight:700;text-align:center;line-height:1.2;word-break:break-word;">{p['team_name']}</div>
</div>"""

    banner = ""
    if on_clock:
        banner = """<div style="
  background:linear-gradient(90deg,#c0392b,#e74c3c);
  color:#fff;text-align:center;padding:5px 12px;
  font-weight:800;font-size:0.82rem;border-radius:6px;
  margin-bottom:8px;letter-spacing:.04em;
  animation:pulse 1.2s ease-in-out infinite;">
  🏈 &nbsp; YOU ARE ON THE CLOCK!
</div>"""

    return f"""<!DOCTYPE html><html><head><style>
*{{box-sizing:border-box;margin:0;padding:0;}}
body{{background:transparent;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:4px 2px;}}
#ticker{{display:flex;gap:7px;overflow-x:auto;padding:6px 4px 22px;
  scrollbar-width:thin;scrollbar-color:#555 transparent;}}
#ticker::-webkit-scrollbar{{height:8px;}}
#ticker::-webkit-scrollbar-thumb{{background:#555;border-radius:3px;}}
@keyframes pulse{{0%,100%{{opacity:1;}}50%{{opacity:.65;}}}}
</style></head><body>
{banner}
<div id="ticker">{cards_html}</div>
<script>
window.addEventListener('load',function(){{
  var el=document.getElementById('cur');
  if(el)el.scrollIntoView({{behavior:'instant',inline:'center',block:'nearest'}});
}});
</script>
</body></html>"""


# ══════════════════════════════════════════════════════════════════════════════
# SIDEBAR  – file upload + league settings
# ══════════════════════════════════════════════════════════════════════════════
with st.sidebar:
    st.markdown("## 🏈 FF Draft Aid 2025")
    st.divider()

    st.markdown("### 📂 Rankings File")
    uploaded = st.file_uploader(
        "Upload FantasyPros CSV",
        type=["csv"],
        help="Export from FantasyPros → Draft → Rankings → Download",
        label_visibility="collapsed",
    )
    if uploaded is not None:
        new_bytes = uploaded.getvalue()
        if new_bytes != st.session_state.file_bytes:
            st.session_state.file_bytes = new_bytes
            st.session_state.drafted   = {}
            st.session_state.my_team   = []

    if st.session_state.file_bytes:
        st.success("✅ Rankings loaded")
    else:
        st.info("⬆️ Upload your FantasyPros rankings CSV to begin.")

    st.divider()
    st.markdown("### ⚙️ League Settings")
    new_num_teams = st.slider("Number of teams", 8, 16, st.session_state.num_teams)
    if new_num_teams != st.session_state.num_teams:
        st.session_state.num_teams = new_num_teams
        # Resize team_names list to match
        current = st.session_state.team_names
        if len(current) < new_num_teams:
            current += [f"Team {i+1}" for i in range(len(current), new_num_teams)]
        else:
            current = current[:new_num_teams]
        st.session_state.team_names = current
        # Clamp draft slot
        if st.session_state.my_team_idx >= new_num_teams:
            st.session_state.my_team_idx = new_num_teams - 1
    st.session_state.draft_rounds = st.slider("Draft rounds",   10, 20, st.session_state.draft_rounds)

    st.divider()
    with st.expander("👥 Team Settings", expanded=False):
        st.caption("Enter each team name and select your draft slot.")
        n = st.session_state.num_teams
        # Ensure list is right length
        names = st.session_state.team_names
        if len(names) != n:
            names = (names + [f"Team {i+1}" for i in range(len(names), n)])[:n]
            st.session_state.team_names = names

        # ── Draft slot selector at the top ────────────────────────────────────
        st.session_state.my_team_idx = st.selectbox(
            "My draft slot (pick #)",
            options=list(range(n)),
            index=min(st.session_state.my_team_idx, n - 1),
            format_func=lambda i: f"Pick {i+1} — {st.session_state.team_names[i]}",
            key="my_slot_select",
        )

        # ── Team name inputs ──────────────────────────────────────────────────
        new_names = []
        for i in range(n):
            val = st.text_input(
                f"Pick {i+1}",
                value=names[i],
                key=f"tname_{i}",
                label_visibility="visible",
            )
            new_names.append(val.strip() if val.strip() else f"Team {i+1}")
        st.session_state.team_names = new_names

        # ── Persist to disk ───────────────────────────────────────────────────
        _save_settings(
            team_names=new_names,
            my_team_idx=st.session_state.my_team_idx,
            num_teams=st.session_state.num_teams,
            draft_rounds=st.session_state.draft_rounds,
            roster_config=st.session_state.roster_config,
        )

    st.divider()
    with st.expander("🏟️ Roster Settings", expanded=False):
        rc = st.session_state.roster_config
        c1, c2 = st.columns(2)
        with c1:
            rc['QB']   = st.number_input("QB",         0, 5, rc.get('QB',   1), key='rc_QB')
            rc['RB']   = st.number_input("RB",         0, 8, rc.get('RB',   2), key='rc_RB')
            rc['WR']   = st.number_input("WR",         0, 8, rc.get('WR',   3), key='rc_WR')
            rc['TE']   = st.number_input("TE",         0, 4, rc.get('TE',   1), key='rc_TE')
        with c2:
            rc['FLEX'] = st.number_input("FLEX",       0, 4, rc.get('FLEX', 1), key='rc_FLEX')
            rc['DST']  = st.number_input("D/ST",       0, 2, rc.get('DST',  1), key='rc_DST')
            rc['K']    = st.number_input("K",          0, 2, rc.get('K',    1), key='rc_K')
            rc['BE']   = st.number_input("Bench (BE)", 0,12, rc.get('BE',   6), key='rc_BE')
        total = sum(rc.values())
        st.caption(f"Total roster spots: **{total}**")
        st.session_state.roster_config = rc

    st.divider()
    if st.button("🔄 Reset Draft", type="secondary", use_container_width=True):
        st.session_state.drafted  = {}
        st.session_state.my_team  = []
        st.rerun()


# ── Require a loaded file before going further ─────────────────────────────────
if not st.session_state.file_bytes:
    st.markdown("## 🏈 FF Draft Aid 2025")
    st.info("👈 Open the sidebar and upload your **FantasyPros rankings CSV** to get started.")
    st.stop()

try:
    players_df = load_players(st.session_state.file_bytes)
except Exception as e:
    st.error(f"❌ Could not parse CSV: {e}")
    st.stop()


# ══════════════════════════════════════════════════════════════════════════════
# DRAFT STATS BAR
# ══════════════════════════════════════════════════════════════════════════════
num_teams     = st.session_state.num_teams
drafted_total = len(st.session_state.drafted)
my_picks      = len(st.session_state.my_team)
opp_picks     = drafted_total - my_picks
current_round = (drafted_total // num_teams) + 1
pick_in_round = (drafted_total % num_teams) + 1
available     = len(players_df) - drafted_total

_drafted_names = list(st.session_state.drafted.keys())
_drafted_df    = players_df[players_df['PLAYER NAME'].isin(_drafted_names)]
wr_taken       = int((_drafted_df['POS_GROUP'] == 'WR').sum())
rb_taken       = int((_drafted_df['POS_GROUP'] == 'RB').sum())

with st.container(key="stats_bar"):
    s1, s2, s3, s4 = st.columns(4)
    s1.metric("Round",     current_round)
    s2.metric("Pick #",    drafted_total + 1)
    s3.metric("WRs Taken", wr_taken)
    s4.metric("RBs Taken", rb_taken)

    st.divider()

# ── Draft board ticker ─────────────────────────────────────────────────────────
draft_rounds = st.session_state.draft_rounds
team_names   = st.session_state.team_names
# my_team_idx is 0-based; ticker uses 1-based slot numbers
my_slot = st.session_state.my_team_idx + 1

components.html(
    build_ticker_html(team_names, my_slot, draft_rounds, num_teams, drafted_total),
    height=160,
    scrolling=False,
)

# ── Draft action bar ───────────────────────────────────────────────────────────
# Compute who is on the clock right now
_current_overall = drafted_total + 1
if drafted_total < num_teams * draft_rounds:
    _rd   = (_current_overall - 1) // num_teams + 1
    _col  = (_current_overall - 1) % num_teams + 1
    _slot = _col if _rd % 2 == 1 else (num_teams - _col + 1)
    _is_my_pick = (_slot == my_slot)
else:
    _is_my_pick = False

_sel_name   = st.session_state.get('selected_player')
_sel_status = st.session_state.drafted.get(_sel_name) if _sel_name else None

with st.container(key="draft_action_bar"):
    _btn_col, _undo_col, _info_col = st.columns([2, 1, 5])

    with _btn_col:
        if st.button(
            "Draft",
            disabled=(not _sel_name or _sel_status is not None),
            use_container_width=True,
            type="primary",
            key="draft_btn_main",
        ):
            _pr = players_df[players_df['PLAYER NAME'] == _sel_name]
            if not _pr.empty:
                if _is_my_pick:
                    mark_mine(_sel_name, _pr.iloc[0])
                else:
                    mark_other(_sel_name)
            st.rerun()

    with _undo_col:
        if st.button("↩ Undo", key="undo_btn_main",
                     disabled=(not _sel_name or _sel_status is None),
                     use_container_width=True):
            undo_player(_sel_name)
            st.rerun()

    with _info_col:
        if _sel_name:
            _label = {'mine': '✅ on my team', 'other': '❌ gone'}.get(_sel_status, '🔵 available')
            st.markdown(f"**{_sel_name}** — {_label}")
        else:
            st.caption("☝️ Click a player in the table below, then press Draft.")

st.divider()

# ══════════════════════════════════════════════════════════════════════════════
# MAIN LAYOUT  –  player tables (left) + my team (right)
# ══════════════════════════════════════════════════════════════════════════════
main_col, team_col = st.columns([3, 1], gap="medium")


# ── RIGHT: My Team ─────────────────────────────────────────────────────────────
with team_col:
    team_tab, picks_tab = st.tabs(["📋 My Team", "📊 My Picks"])

    with team_tab:
        rc   = st.session_state.roster_config
        slots = fill_roster_slots(st.session_state.my_team, rc)
        filled = sum(1 for _, p in slots if p is not None)
        total_slots = len(slots)

        all_drafted_names = list(st.session_state.drafted.keys())

        # Render each slot row
        for slot_pos, player in slots:
            col_pos, col_player, col_bye, col_rm = st.columns([1.1, 3.5, 0.9, 0.5])

            with col_pos:
                st.markdown(f"**{slot_pos}**")

            if player:
                try:
                    bye_lbl = player['bye']
                except ValueError:
                    bye_lbl = player['bye']

                with col_player:
                    st.markdown(
                        f'<div class="my-team-player">'
                        f'<b>{player["name"]}</b><br>'
                        f'<small style="opacity:0.7">{player["team"]} · {player["pos"]}</small>'
                        f'</div>',
                        unsafe_allow_html=True,
                    )
                with col_bye:
                    st.markdown(f"<small>{bye_lbl}</small>", unsafe_allow_html=True)
                with col_rm:
                    if st.button("✕", key=f"rm_{slot_pos}_{player['name']}", help="Remove"):
                        undo_player(player['name'])
                        st.rerun()
            else:
                with col_player:
                    st.markdown("<span style='opacity:0.35;font-style:italic'>Empty</span>",
                                unsafe_allow_html=True)
                with col_bye:
                    st.markdown("<small style='opacity:0.35'>-</small>", unsafe_allow_html=True)

        st.divider()
        st.caption(f"Roster: **{filled} / {total_slots}** players")

        # Export
        if st.session_state.my_team:
            export_csv = pd.DataFrame(st.session_state.my_team).to_csv(index=False)
            st.download_button("⬇ Export My Team", data=export_csv,
                               file_name="my_ff_team.csv", mime="text/csv",
                               use_container_width=True)

    with picks_tab:
        # Build a map: overall pick number → player name (for my picks only)
        my_picks_by_overall = {}
        for overall_idx, (name, status) in enumerate(st.session_state.drafted.items()):
            if status == 'mine':
                my_picks_by_overall[overall_idx + 1] = name

        # Pre-build every scheduled pick slot using snake draft logic
        picks_data = []
        for rd in range(1, st.session_state.draft_rounds + 1):
            col = my_slot if rd % 2 == 1 else (num_teams - my_slot + 1)
            overall_pick = (rd - 1) * num_teams + col
            player_name  = my_picks_by_overall.get(overall_pick, '')
            pos = ''
            if player_name:
                player_info = next(
                    (p for p in st.session_state.my_team if p['name'] == player_name), None
                )
                pos = player_info['pos'] if player_info else ''
            picks_data.append({
                'Rd':     rd,
                'Pick':   overall_pick,
                'Player': player_name,
                'Pos':    pos,
            })

        st.dataframe(
            pd.DataFrame(picks_data),
            column_config={
                'Rd':     st.column_config.NumberColumn('Rd',     width=45),
                'Pick':   st.column_config.NumberColumn('Pick',   width=55),
                'Player': st.column_config.TextColumn('Player',   width=160),
                'Pos':    st.column_config.TextColumn('Pos',      width=55),
            },
            hide_index=True,
            use_container_width=True,
            height=min(600, max(150, len(picks_data) * 36 + 50)),
        )


# ── LEFT: Player tables ────────────────────────────────────────────────────────
with main_col:

    # Filter row (no max-tier dropdown)
    fc1, fc2, fc3 = st.columns([3, 1.5, 1.5])
    with fc1:
        search = st.text_input("Search", "", placeholder="🔍  Player name…",
                               label_visibility="collapsed")
    with fc2:
        show_gone = st.checkbox("Show drafted", value=False)
    with fc3:
        show_mine = st.checkbox("Show my picks", value=False)

    # Tabs
    all_pos_groups = ['QB', 'RB', 'WR', 'TE', 'K', 'DST']
    found_pos      = sorted(players_df['POS_GROUP'].dropna().unique().tolist())
    extra          = [p for p in found_pos if p not in all_pos_groups and p not in ('nan', '')]
    positions      = ['All'] + all_pos_groups + extra

    def pos_count(pos):
        return len(players_df) if pos == 'All' else len(players_df[players_df['POS_GROUP'] == pos])

    tabs = st.tabs([f"{p} ({pos_count(p)})" for p in positions])

    # Shared column proportions for the header and every data row — real flex
    # columns, so alignment doesn't depend on font metrics like a monospace hack does.
    _COL_WIDTHS = [0.5, 0.5, 3.0, 0.6, 0.7, 0.5, 0.8, 0.9]
    _COL_LABELS = ['RK', 'Tier', 'Player', 'Team', 'Pos', 'Bye', 'ECR/ADP', 'Status']

    def render_player_table(df_slice: pd.DataFrame, key_prefix: str):
        if df_slice.empty:
            st.info("No players match the current filters.")
            return

        display = df_slice[['RK', 'TIERS', 'PLAYER NAME', 'TEAM', 'POS', 'BYE', 'ECR VS. ADP']].copy()
        display.rename(columns={'ECR VS. ADP': 'ECR/ADP'}, inplace=True)
        display = display.reset_index(drop=True)

        # ── Header ───────────────────────────────────────────────────────────
        hcols = st.columns(_COL_WIDTHS)
        for c, label in zip(hcols, _COL_LABELS):
            c.markdown(f'<div class="ptable-h">{label}</div>', unsafe_allow_html=True)

        # ── Click-anywhere-on-row selectable table ──────────────────────────────
        selected_name = st.session_state.get('selected_player')
        with st.container(height=min(500, max(200, len(display) * 40 + 20)), key=f"ptable_{key_prefix}"):
            for i, row in display.iterrows():
                name = row['PLAYER NAME']
                status_raw = st.session_state.drafted.get(name)
                status = ('✅ Mine' if status_raw == 'mine'
                          else ('❌ Gone' if status_raw == 'other' else ''))
                is_selected = (name == selected_name)

                row_key = f"rw_{key_prefix}_{i}"
                if is_selected:
                    st.markdown(
                        f'<style>.st-key-{row_key} {{ background:rgba(39,174,96,0.18) !important; '
                        f'border-color:#27ae60 !important; }}</style>',
                        unsafe_allow_html=True,
                    )
                with st.container(key=row_key):
                    rcols = st.columns(_COL_WIDTHS)
                    values = [int(row['RK']), int(row['TIERS']), name, row['TEAM'],
                              row['POS'], row['BYE'], row['ECR/ADP'], status]
                    for c, val in zip(rcols, values):
                        c.markdown(f'<div class="ptable-c">{val}</div>', unsafe_allow_html=True)
                    if st.button(" ", key=f"btn_{row_key}", use_container_width=True):
                        if not is_selected:
                            st.session_state['selected_player'] = name
                            st.rerun()

    for tab, pos in zip(tabs, positions):
        with tab:
            df_pos = players_df.copy()
            if pos != 'All':
                df_pos = df_pos[df_pos['POS_GROUP'] == pos]
            if search:
                df_pos = df_pos[df_pos['PLAYER NAME'].str.contains(search, case=False, na=False)]
            if not show_gone:
                df_pos = df_pos[~df_pos['PLAYER NAME'].apply(
                    lambda n: st.session_state.drafted.get(n) == 'other')]
            if not show_mine:
                df_pos = df_pos[~df_pos['PLAYER NAME'].apply(
                    lambda n: st.session_state.drafted.get(n) == 'mine')]

            render_player_table(df_pos.reset_index(drop=True), key_prefix=pos)
