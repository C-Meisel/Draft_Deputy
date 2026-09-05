# How to Run FF Draft Aid

Two lines in Terminal:

```
cd path/to/Draft_aid_2026
python3 server.py
```

What happens:
1. It prints something like `FF Draft Aid running at http://127.0.0.1:8420 (Ctrl+C to stop)`
2. Your browser opens automatically to that address
3. Upload your FantasyPros CSV in the sidebar and you're off

To stop it, go back to that Terminal window and press `Ctrl+C`.

## Practical notes

- **Leave that Terminal window open** while you use the app — the browser page is
  just the UI, the Python process is what's actually serving it and saving your
  data. Closing the Terminal (or hitting Ctrl+C) shuts down the server, though your
  data on disk is safe either way — you'd just need to run the command again to
  keep working.
- **Just `python3`**, not `python` — this Mac doesn't have a bare `python` command.
- If you ever see a "port already in use" type situation (e.g. you tried to launch
  it twice), it'll automatically pick the next port and print whichever URL it
  actually landed on — just use that one.
- Since you're used to VS Code's "Run" button: if you open `server.py` and hit Run
  there, that also works — it's a normal Python file, no special launcher trick
  needed like the old Streamlit version had.
