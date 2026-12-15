# Bagni's Legend – Scambio figurine

Sito per scambiare i doppioni dell'album **Bagni's Legend – La Sfida delle Contee** (Bagni's Games 2026).

- `index.html`, `app.js`, immagini: la pagina. Se non trova il server (es. GitHub Pages) parte in **modalità prova**: dati nel browser e collezionisti di esempio.
- `server/`: FastAPI + SQLite. Profili (soprannome + password, nessuna email), album, scambi possibili, proposte.
- `deploy/`: installazione sul server (servizio systemd isolato, Caddy, DuckDNS).

## Privacy
Si mostrano solo soprannome, contea, numeri delle figurine e, se l'utente lo sceglie, il suo profilo Instagram/Facebook (basta incollare il link copiato dall'app: accetta anche i link `profile.php?id=` e `facebook.com/share/...`).

## Grafica
Ripresa dai profili Instagram/Facebook dell'associazione: fondo marmo, titoli dorati (Pirata One, Cinzel), stemmi delle contee (`alce.jpg`, `granchio.jpg`, `trota.jpg`, `vipera.jpg`, presi dalle storie in evidenza di @bagnisgames). Password salvate con scrypt. Ognuno può cancellare il proprio profilo.

## Installazione sul server

1. **DuckDNS**: su duckdns.org aggiungi il sottodominio `bagnislegend` e metti l'IP del server (se l'IP è fisso basta farlo una volta).
2. Sul server, da una copia del repo: `sudo bash deploy/install.sh`
   (crea l'utente `figurine`, copia in `/opt/figurine`, database in `/var/lib/figurine`, servizio `figurine` su 127.0.0.1:8092).
   Serve `python3-venv` (`sudo apt install python3-venv`).
3. **Caddy**: aggiungi il blocco di `deploy/Caddyfile.snippet` a `/etc/caddy/Caddyfile`, poi `sudo systemctl reload caddy`. Caddy prende da solo il certificato HTTPS.

Aggiornare: `git pull && sudo bash deploy/install.sh` (database e `.env` restano).

Amministrazione: vedi `server/manage.py` (`stats`, `reset-password "Soprannome"`).

## Sviluppo
```
pip install -r server/requirements.txt
FIGURINE_DEV=1 FIGURINE_HTTPS=0 uvicorn --app-dir server app:app --port 8090
```
