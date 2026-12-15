#!/usr/bin/env bash
# Installa o aggiorna il sito figurine sul server. Da lanciare con sudo dalla cartella del repo:
#   sudo bash deploy/install.sh
# Non tocca AlphaBOT: utente, cartelle, porta (8092) e servizio sono separati.
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"

id figurine &>/dev/null || useradd --system --home /opt/figurine --shell /usr/sbin/nologin figurine
install -d -o root -g root -m 755 /opt/figurine
install -d -o figurine -g figurine -m 750 /var/lib/figurine

# copia del codice (solo lettura per il servizio)
rm -rf /opt/figurine/app.new
mkdir -p /opt/figurine/app.new/server
cp "$SRC"/index.html "$SRC"/privacy.html "$SRC"/app.js "$SRC"/scudo.webp "$SRC"/{alce,granchio,trota,vipera}.jpg /opt/figurine/app.new/
cp "$SRC"/server/app.py "$SRC"/server/manage.py "$SRC"/server/requirements.txt /opt/figurine/app.new/server/
rm -rf /opt/figurine/app.old; [ -d /opt/figurine/app ] && mv /opt/figurine/app /opt/figurine/app.old
mv /opt/figurine/app.new /opt/figurine/app
chown -R root:root /opt/figurine/app; chmod -R a+rX /opt/figurine/app

[ -d /opt/figurine/venv ] || python3 -m venv /opt/figurine/venv
/opt/figurine/venv/bin/pip install -q --upgrade pip
/opt/figurine/venv/bin/pip install -q -r /opt/figurine/app/server/requirements.txt

if [ ! -f /opt/figurine/.env ]; then
  umask 077
  cat > /opt/figurine/.env <<ENV
FIGURINE_SECRET=$(python3 -c 'import secrets;print(secrets.token_hex(32))')
FIGURINE_DB=/var/lib/figurine/figurine.db
FIGURINE_HTTPS=1
ENV
  chown root:figurine /opt/figurine/.env; chmod 640 /opt/figurine/.env
fi

install -m 644 "$SRC"/deploy/figurine.service /etc/systemd/system/figurine.service
systemctl daemon-reload
systemctl enable --now figurine
systemctl restart figurine
for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:8092/api/config >/dev/null 2>&1; then echo "OK: sito figurine attivo su 127.0.0.1:8092"; exit 0; fi
  sleep 1
done
echo "ERRORE: il servizio non risponde, vedi: journalctl -u figurine -n 50" >&2; exit 1
