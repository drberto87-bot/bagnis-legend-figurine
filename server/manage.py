"""Piccoli comandi di amministrazione.

  sudo -u figurine env $(cat /opt/figurine/.env | xargs) /opt/figurine/venv/bin/python \
      /opt/figurine/app/server/manage.py reset-password "Soprannome"
  ... manage.py stats
"""
import getpass
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
os.environ.setdefault("FIGURINE_DEV", "1")
import app  # noqa: E402

app.init_db()
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
with app.tx() as con:
    if cmd == "reset-password" and len(sys.argv) == 3:
        pw = getpass.getpass("Nuova password (min 6): ")
        if len(pw) < 6:
            sys.exit("Troppo corta")
        n = con.execute("UPDATE users SET pw=? WHERE nick=?", (app.hash_pw(pw), sys.argv[2])).rowcount
        print("Fatto" if n else "Soprannome non trovato")
    elif cmd == "stats":
        for t in ("users", "cards", "proposals"):
            print(t, con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0])
    else:
        print(__doc__)
