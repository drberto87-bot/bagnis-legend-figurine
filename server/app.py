"""Bagni's Legend – server dello scambio figurine.

FastAPI + SQLite. Serve la pagina (index.html e immagini) e le API /api/*.
Nessun dato personale: soprannome, contea, password (hash scrypt) e, se
l'utente lo sceglie, un profilo social.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict, deque
from contextlib import contextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from starlette.middleware.sessions import SessionMiddleware

TOT = 581
N_CONTEE = 4
PUNTI = [
    "Stand Bagni's Games in piazza (sabato 10-12)",
    "Biblioteca comunale (orari di apertura)",
    "Edicola del centro",
    "Festa finale dei Giochi",
]
STATI_APERTI = ("in attesa", "accettata")

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = os.environ.get("FIGURINE_DB", str(ROOT / "figurine.db"))
SECRET = os.environ.get("FIGURINE_SECRET") or ""
HTTPS_ONLY = os.environ.get("FIGURINE_HTTPS", "1") == "1"
PUBLIC_URL = os.environ.get("FIGURINE_PUBLIC_URL", "https://bagnislegend.duckdns.org").rstrip("/")
# profili social degli utenti e accesso con Facebook: spenti finché non si mette FIGURINE_SOCIAL=1
SOCIAL = os.environ.get("FIGURINE_SOCIAL", "0") == "1"
FB_APP_ID = os.environ.get("FB_APP_ID", "")
FB_APP_SECRET = os.environ.get("FB_APP_SECRET", "")
FB_ON = bool(FB_APP_ID and FB_APP_SECRET)
FB_REDIRECT = PUBLIC_URL + "/auth/facebook/callback"
STATIC = {"": "index.html", "index.html": "index.html", "scudo.webp": "scudo.webp",
          "alce.jpg": "alce.jpg", "granchio.jpg": "granchio.jpg", "trota.jpg": "trota.jpg",
          "vipera.jpg": "vipera.jpg", "app.js": "app.js",
          "privacy": "privacy.html", "privacy.html": "privacy.html"}

if not SECRET:
    if os.environ.get("FIGURINE_DEV") == "1":
        SECRET = "dev-only-secret"
    else:
        raise SystemExit("FIGURINE_SECRET mancante: impostalo nel file .env")

# ---------------------------------------------------------------- database

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  nick TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pw TEXT NOT NULL,
  contea INTEGER NOT NULL DEFAULT 0,
  soc_t TEXT NOT NULL DEFAULT '',
  soc_h TEXT NOT NULL DEFAULT '',
  soc_pub INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cards(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  num INTEGER NOT NULL,
  dup INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, num)
);
CREATE TABLE IF NOT EXISTS proposals(
  id INTEGER PRIMARY KEY,
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  give TEXT NOT NULL,
  get TEXT NOT NULL,
  punto TEXT NOT NULL,
  status TEXT NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_prop_from ON proposals(from_id);
CREATE INDEX IF NOT EXISTS ix_prop_to ON proposals(to_id);
"""


def connect() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    con.execute("PRAGMA journal_mode=WAL")
    return con


def init_db() -> None:
    with connect() as con:
        con.executescript(SCHEMA)
        cols = {r["name"] for r in con.execute("PRAGMA table_info(users)")}
        if "fb_id" not in cols:
            con.execute("ALTER TABLE users ADD COLUMN fb_id TEXT")
        con.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_users_fb ON users(fb_id) WHERE fb_id IS NOT NULL")


@contextmanager
def tx():
    con = connect()
    try:
        con.execute("BEGIN IMMEDIATE")
        yield con
        con.execute("COMMIT")
    except BaseException:
        con.execute("ROLLBACK")
        raise
    finally:
        con.close()


def db():
    con = connect()
    try:
        yield con
    finally:
        con.close()


# ---------------------------------------------------------------- password

def hash_pw(pw: str) -> str:
    salt = secrets.token_bytes(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return "scrypt$" + salt.hex() + "$" + h.hex()


def check_pw(pw: str, stored: str) -> bool:
    try:
        _, salt, h = stored.split("$")
        got = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(got.hex(), h)
    except Exception:
        return False


# limite tentativi: 10 errori in 15 minuti per IP o per soprannome
_fails: dict[str, deque] = defaultdict(deque)


def _too_many(key: str) -> bool:
    q = _fails[key]
    now = time.time()
    while q and now - q[0] > 900:
        q.popleft()
    return len(q) >= 10


def _fail(key: str) -> None:
    _fails[key].append(time.time())


def client_ip(req: Request) -> str:
    return req.headers.get("x-real-ip") or (req.client.host if req.client else "?")


# ---------------------------------------------------------------- app

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(SessionMiddleware, secret_key=SECRET, session_cookie="figurine",
                   max_age=60 * 60 * 24 * 90, same_site="lax", https_only=HTTPS_ONLY)


@app.on_event("startup")
def _startup() -> None:
    init_db()


@app.middleware("http")
async def headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "same-origin"
    resp.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


def current_user(request: Request, con: sqlite3.Connection = Depends(db)) -> sqlite3.Row:
    uid = request.session.get("uid")
    if not uid:
        raise HTTPException(401, "Non hai fatto l'accesso")
    row = con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    if not row:
        request.session.clear()
        raise HTTPException(401, "Non hai fatto l'accesso")
    return row


def same_origin(request: Request) -> None:
    """Blocca richieste di scrittura da altri siti (difesa CSRF semplice)."""
    origin = request.headers.get("origin")
    if origin and origin.split("://", 1)[-1] != request.headers.get("host"):
        raise HTTPException(403, "Origine non valida")


NICK_RE = re.compile(r"^[\w àèéìòù.'-]{3,20}$", re.UNICODE)
HANDLE_RE = re.compile(r"^[A-Za-z0-9._]{1,40}$")
FB_ID_RE = re.compile(r"^id:\d{3,25}$")
FB_SHARE_RE = re.compile(r"^share:[A-Za-z0-9]{3,40}$")


def norm_social(t: str, raw: str) -> tuple[str, str]:
    """Accetta il nome utente oppure il link copiato da Instagram/Facebook.
    Restituisce (tipo, handle) dove handle è 'nome', 'id:123' (profile.php) o 'share:abc' (link di condivisione)."""
    s = raw.strip()
    m = re.match(r"^(?:https?://)?(?:[a-z]+\.)?(instagram\.com|instagr\.am|facebook\.com|fb\.com|fb\.me)/(.*)$", s, re.I)
    if m:
        host, rest = m.group(1).lower(), m.group(2)
        t = "ig" if host.startswith("instagr") else "fb"
        path, _, query = rest.partition("?")
        parts = [p for p in path.split("/") if p]
        if t == "fb" and parts[:1] == ["profile.php"]:
            q = urllib.parse.parse_qs(query)
            return t, "id:" + (q.get("id", [""])[0])
        if t == "fb" and parts[:1] == ["share"] and len(parts) > 1:
            return t, "share:" + parts[-1]
        if parts[:1] == ["people"] and len(parts) > 2:
            return t, "id:" + parts[2]
        s = parts[0] if parts else ""
    return t, s.lstrip("@")


def valid_handle(t: str, h: str) -> bool:
    if t == "fb" and (FB_ID_RE.match(h) or FB_SHARE_RE.match(h)):
        return True
    return bool(HANDLE_RE.match(h))


def public_user(u: sqlite3.Row) -> dict:
    soc = {"t": u["soc_t"], "h": u["soc_h"]} if SOCIAL and u["soc_pub"] and u["soc_t"] and u["soc_h"] else None
    return {"id": u["id"], "nick": u["nick"], "contea": u["contea"], "soc": soc}


def me_dict(u: sqlite3.Row) -> dict:
    return {"id": u["id"], "nick": u["nick"], "contea": u["contea"],
            "soc": {"t": u["soc_t"], "h": u["soc_h"], "pub": bool(u["soc_pub"])},
            "fb": bool(u["fb_id"]), "has_pw": bool(u["pw"])}


# ---------------------------------------------------------------- auth

class Cred(BaseModel):
    nick: str = Field(min_length=3, max_length=20)
    password: str = Field(min_length=6, max_length=100)
    contea: int = 0


@app.get("/api/config")
def config(request: Request):
    return {"tot": TOT, "punti": PUNTI, "fb": FB_ON and SOCIAL, "social": SOCIAL,
            "fb_pending": {"first": request.session["fb_pending"].get("first", "")} if request.session.get("fb_pending") else None}


@app.post("/api/register", dependencies=[Depends(same_origin)])
def register(c: Cred, request: Request):
    nick = " ".join(c.nick.split())
    if not NICK_RE.match(nick):
        raise HTTPException(400, "Il soprannome può avere da 3 a 20 lettere, numeri o spazi")
    if not 0 <= c.contea < N_CONTEE:
        raise HTTPException(400, "Contea non valida")
    ip = "reg:" + client_ip(request)
    if _too_many(ip):
        raise HTTPException(429, "Troppi tentativi, riprova tra qualche minuto")
    _fail(ip)  # conta anche le registrazioni riuscite: max 10 ogni 15 minuti per IP
    try:
        with tx() as con:
            cur = con.execute("INSERT INTO users(nick,pw,contea,created) VALUES(?,?,?,?)",
                              (nick, hash_pw(c.password), c.contea, int(time.time())))
            uid = cur.lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(409, "Questo soprannome è già usato, scegline un altro")
    request.session["uid"] = uid
    return {"ok": True}


@app.post("/api/login", dependencies=[Depends(same_origin)])
def login(c: Cred, request: Request, con: sqlite3.Connection = Depends(db)):
    keys = ("ip:" + client_ip(request), "nick:" + c.nick.strip().lower())
    if any(_too_many(k) for k in keys):
        raise HTTPException(429, "Troppi tentativi, riprova tra qualche minuto")
    u = con.execute("SELECT * FROM users WHERE nick=?", (" ".join(c.nick.split()),)).fetchone()
    if not u or not u["pw"] or not check_pw(c.password, u["pw"]):
        for k in keys:
            _fail(k)
        raise HTTPException(401, "Soprannome o password sbagliati")
    request.session["uid"] = u["id"]
    return {"ok": True}


@app.post("/api/logout", dependencies=[Depends(same_origin)])
def logout(request: Request):
    request.session.clear()
    return {"ok": True}


# ---------------------------------------------------------------- profilo

@app.get("/api/me")
def me(u=Depends(current_user)):
    return me_dict(u)


class Profile(BaseModel):
    contea: int
    soc_t: str = ""
    soc_h: str = ""
    soc_pub: bool = False


@app.put("/api/me", dependencies=[Depends(same_origin)])
def update_me(p: Profile, u=Depends(current_user)):
    if not 0 <= p.contea < N_CONTEE:
        raise HTTPException(400, "Contea non valida")
    t = p.soc_t if p.soc_t in ("ig", "fb") else ""
    t, h = norm_social(t, p.soc_h[:300]) if t or p.soc_h.strip() else ("", "")
    if t not in ("ig", "fb"):
        t = ""
    if h and not valid_handle(t, h):
        raise HTTPException(400, "Link o nome utente del profilo non valido")
    with tx() as con:
        con.execute("UPDATE users SET contea=?,soc_t=?,soc_h=?,soc_pub=? WHERE id=?",
                    (p.contea, t, h if t else "", int(p.soc_pub and bool(t and h)), u["id"]))
    return {"ok": True, "soc": {"t": t, "h": h if t else "", "pub": bool(p.soc_pub and t and h)}}


class Delete(BaseModel):
    password: str = ""


@app.post("/api/me/delete", dependencies=[Depends(same_origin)])
def delete_me(d: Delete, request: Request, u=Depends(current_user)):
    if u["pw"] and not check_pw(d.password, u["pw"]):
        raise HTTPException(401, "Password sbagliata")
    if not u["pw"] and d.password.strip().upper() != "CANCELLA":
        raise HTTPException(400, "Scrivi CANCELLA per confermare")
    with tx() as con:
        con.execute("DELETE FROM users WHERE id=?", (u["id"],))
    request.session.clear()
    return {"ok": True}


# ---------------------------------------------------------------- album

def album_of(con, uid: int) -> dict:
    have, dup = [], {}
    for r in con.execute("SELECT num,dup FROM cards WHERE user_id=? ORDER BY num", (uid,)):
        have.append(r["num"])
        if r["dup"] > 0:
            dup[r["num"]] = r["dup"]
    return {"have": have, "dup": dup}


@app.get("/api/album")
def get_album(u=Depends(current_user), con: sqlite3.Connection = Depends(db)):
    return album_of(con, u["id"])


class AlbumSet(BaseModel):
    # ogni voce: [numero, ce_l_ho (0/1), doppioni]
    items: list[tuple[int, int, int]] = Field(max_length=TOT)


@app.post("/api/album", dependencies=[Depends(same_origin)])
def set_album(s: AlbumSet, u=Depends(current_user)):
    with tx() as con:
        for num, have, dup in s.items:
            if not 1 <= num <= TOT or not 0 <= dup <= 99:
                raise HTTPException(400, f"Numero non valido: {num}")
            if have or dup:
                con.execute("INSERT INTO cards(user_id,num,dup) VALUES(?,?,?) "
                            "ON CONFLICT(user_id,num) DO UPDATE SET dup=excluded.dup",
                            (u["id"], num, dup))
            else:
                con.execute("DELETE FROM cards WHERE user_id=? AND num=?", (u["id"], num))
    return {"ok": True}


# ---------------------------------------------------------------- scambi

def reserved(con, uid: int, statuses: tuple = STATI_APERTI) -> dict[int, int]:
    """Doppioni già promessi in proposte aperte."""
    res: dict[int, int] = defaultdict(int)
    marks = ",".join("?" * len(statuses))
    q = f"SELECT from_id,to_id,give,get FROM proposals WHERE (from_id=? OR to_id=?) AND status IN ({marks})"
    for r in con.execute(q, (uid, uid, *statuses)):
        mine = json.loads(r["give"]) if r["from_id"] == uid else json.loads(r["get"])
        for n in mine:
            res[n] += 1
    return res


@app.get("/api/matches")
def matches(u=Depends(current_user), con: sqlite3.Connection = Depends(db)):
    uid = u["id"]
    mine = album_of(con, uid)
    owned = set(mine["have"])
    res = reserved(con, uid)
    my_dups = {n for n, c in mine["dup"].items() if c - res.get(n, 0) > 0}
    others: dict[int, dict] = {}
    for r in con.execute("SELECT user_id,num,dup FROM cards WHERE user_id<>?", (uid,)):
        o = others.setdefault(r["user_id"], {"have": set(), "dup": set()})
        o["have"].add(r["num"])
        if r["dup"] > 0:
            o["dup"].add(r["num"])
    out = []
    users = {r["id"]: r for r in con.execute("SELECT * FROM users WHERE id<>?", (uid,))}
    for oid, o in others.items():
        give = sorted(my_dups - o["have"])
        get = sorted(o["dup"] - owned)
        if (give or get) and oid in users:
            out.append({**public_user(users[oid]), "give": give, "get": get, "n": min(len(give), len(get))})
    out.sort(key=lambda m: (-m["n"], -(len(m["give"]) + len(m["get"]))))
    return out[:100]


class NewProp(BaseModel):
    to: int
    give: list[int] = Field(min_length=1, max_length=200)
    get: list[int] = Field(min_length=1, max_length=200)
    punto: str


@app.post("/api/proposals", dependencies=[Depends(same_origin)])
def new_prop(p: NewProp, u=Depends(current_user)):
    if p.punto not in PUNTI:
        raise HTTPException(400, "Punto d'incontro non valido")
    if p.to == u["id"]:
        raise HTTPException(400, "Non puoi scambiare con te stesso")
    give, get = sorted(set(p.give)), sorted(set(p.get))
    with tx() as con:
        if not con.execute("SELECT 1 FROM users WHERE id=?", (p.to,)).fetchone():
            raise HTTPException(404, "Collezionista non trovato")
        open_n = con.execute("SELECT COUNT(*) FROM proposals WHERE from_id=? AND status='in attesa'",
                             (u["id"],)).fetchone()[0]
        if open_n >= 30:
            raise HTTPException(429, "Hai già troppe proposte in attesa")
        mine = album_of(con, u["id"])
        res = reserved(con, u["id"])
        for n in give:
            if mine["dup"].get(n, 0) - res.get(n, 0) <= 0:
                raise HTTPException(409, f"Il n° {n} non è più tra i tuoi doppioni liberi")
        theirs = album_of(con, p.to)
        for n in get:
            if theirs["dup"].get(n, 0) <= 0:
                raise HTTPException(409, f"Il n° {n} non è più tra i suoi doppioni")
        now = int(time.time())
        con.execute("INSERT INTO proposals(from_id,to_id,give,get,punto,status,created,updated) "
                    "VALUES(?,?,?,?,?,?,?,?)",
                    (u["id"], p.to, json.dumps(give), json.dumps(get), p.punto, "in attesa", now, now))
    return {"ok": True}


@app.get("/api/proposals")
def list_props(u=Depends(current_user), con: sqlite3.Connection = Depends(db)):
    uid = u["id"]
    rows = con.execute("SELECT p.*, f.nick fn, f.contea fc, f.soc_t ft, f.soc_h fh, f.soc_pub fp, "
                       "t.nick tn, t.contea tc, t.soc_t tt, t.soc_h th, t.soc_pub tp "
                       "FROM proposals p JOIN users f ON f.id=p.from_id JOIN users t ON t.id=p.to_id "
                       "WHERE p.from_id=? OR p.to_id=? ORDER BY p.updated DESC LIMIT 200", (uid, uid))
    out = []
    for r in rows:
        out_dir = r["from_id"] == uid
        k = "t" if out_dir else "f"
        soc = ({"t": r[k + "t"], "h": r[k + "h"]} if SOCIAL and r[k + "p"] and r[k + "t"] and r[k + "h"] else None)
        give, get = json.loads(r["give"]), json.loads(r["get"])
        out.append({"id": r["id"], "dir": "out" if out_dir else "in",
                    "other": {"nick": r[k + "n"], "contea": r[k + "c"], "soc": soc},
                    # dal punto di vista di chi guarda
                    "give": give if out_dir else get, "get": get if out_dir else give,
                    "punto": r["punto"], "status": r["status"]})
    return out


@app.post("/api/proposals/{pid}/{action}", dependencies=[Depends(same_origin)])
def act_prop(pid: int, action: str, u=Depends(current_user)):
    uid = u["id"]
    with tx() as con:
        p = con.execute("SELECT * FROM proposals WHERE id=? AND (from_id=? OR to_id=?)", (pid, uid, uid)).fetchone()
        if not p:
            raise HTTPException(404, "Proposta non trovata")
        st, is_from = p["status"], p["from_id"] == uid
        if action == "withdraw" and is_from and st in STATI_APERTI:
            new = "ritirata"
        elif action in ("accept", "reject") and not is_from and st == "in attesa":
            if action == "accept":
                theirs = album_of(con, uid)
                res = reserved(con, uid, ("accettata",))
                for n in json.loads(p["get"]):
                    if theirs["dup"].get(n, 0) - res.get(n, 0) <= 0:
                        raise HTTPException(409, f"Non hai più il doppione n° {n}")
            new = "accettata" if action == "accept" else "rifiutata"
        elif action == "cancel" and st == "accettata":
            new = "annullata"
        elif action == "done" and st == "accettata":
            new = "fatto"
            # chi propone dà "give" e riceve "get"; l'altro il contrario
            moves = ((p["from_id"], json.loads(p["give"]), json.loads(p["get"])),
                     (p["to_id"], json.loads(p["get"]), json.loads(p["give"])))
            for who, out_nums, in_nums in moves:
                for n in out_nums:
                    con.execute("UPDATE cards SET dup=MAX(dup-1,0) WHERE user_id=? AND num=?", (who, n))
                for n in in_nums:
                    con.execute("INSERT INTO cards(user_id,num,dup) VALUES(?,?,0) "
                                "ON CONFLICT(user_id,num) DO UPDATE SET dup=dup+1", (who, n))
        else:
            raise HTTPException(409, "Azione non possibile su questa proposta")
        con.execute("UPDATE proposals SET status=?,updated=? WHERE id=?", (new, int(time.time()), pid))
    return {"ok": True, "status": new}


# ---------------------------------------------------------------- pagina

@app.exception_handler(HTTPException)
async def http_err(_req, exc: HTTPException):
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code)


# ---------------------------------------------------------------- facebook

def _fb_get(url: str, params: dict) -> dict:
    full = url + "?" + urllib.parse.urlencode(params)
    try:
        with urllib.request.urlopen(full, timeout=10) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raise HTTPException(502, "Facebook non ha risposto correttamente") from e
    except Exception as e:
        raise HTTPException(502, "Facebook non raggiungibile") from e


@app.get("/auth/facebook")
def fb_start(request: Request, link: int = 0):
    if not FB_ON:
        raise HTTPException(404, "Accesso con Facebook non attivo")
    state = secrets.token_urlsafe(24)
    request.session["fb_state"] = state
    request.session["fb_link"] = bool(link and request.session.get("uid"))
    q = urllib.parse.urlencode({"client_id": FB_APP_ID, "redirect_uri": FB_REDIRECT,
                                "state": state, "scope": "public_profile", "response_type": "code"})
    return RedirectResponse("https://www.facebook.com/dialog/oauth?" + q, status_code=302)


@app.get("/auth/facebook/callback")
def fb_callback(request: Request, code: str = "", state: str = "", error: str = ""):
    expected = request.session.pop("fb_state", None)
    link = request.session.pop("fb_link", False)
    if error or not code:
        return RedirectResponse("/#accesso-annullato", status_code=302)
    if not FB_ON or not expected or not hmac.compare_digest(expected, state):
        return RedirectResponse("/#accesso-errore", status_code=302)
    tok = _fb_get("https://graph.facebook.com/oauth/access_token",
                  {"client_id": FB_APP_ID, "client_secret": FB_APP_SECRET,
                   "redirect_uri": FB_REDIRECT, "code": code})
    me_fb = _fb_get("https://graph.facebook.com/me", {"fields": "id,first_name", "access_token": tok.get("access_token", "")})
    fb_id = str(me_fb.get("id", ""))
    if not fb_id.isdigit():
        return RedirectResponse("/#accesso-errore", status_code=302)
    with tx() as con:
        existing = con.execute("SELECT id FROM users WHERE fb_id=?", (fb_id,)).fetchone()
        uid = request.session.get("uid")
        if link and uid:
            if existing and existing["id"] != uid:
                return RedirectResponse("/#facebook-gia-usato", status_code=302)
            con.execute("UPDATE users SET fb_id=? WHERE id=?", (fb_id, uid))
            return RedirectResponse("/#album", status_code=302)
    if existing:
        request.session.clear()
        request.session["uid"] = existing["id"]
        return RedirectResponse("/#album", status_code=302)
    # primo accesso: chiediamo soprannome e contea
    request.session["fb_pending"] = {"id": fb_id, "first": str(me_fb.get("first_name", ""))[:20]}
    return RedirectResponse("/#completa", status_code=302)


class FbReg(BaseModel):
    nick: str = Field(min_length=3, max_length=20)
    contea: int = 0


@app.post("/api/register_fb", dependencies=[Depends(same_origin)])
def register_fb(c: FbReg, request: Request):
    pend = request.session.get("fb_pending")
    if not pend:
        raise HTTPException(400, "Accesso con Facebook scaduto, riprova")
    nick = " ".join(c.nick.split())
    if not NICK_RE.match(nick):
        raise HTTPException(400, "Il soprannome può avere da 3 a 20 lettere, numeri o spazi")
    if not 0 <= c.contea < N_CONTEE:
        raise HTTPException(400, "Contea non valida")
    try:
        with tx() as con:
            cur = con.execute("INSERT INTO users(nick,pw,contea,created,fb_id) VALUES(?,?,?,?,?)",
                              (nick, "", c.contea, int(time.time()), pend["id"]))
            uid = cur.lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(409, "Questo soprannome è già usato, scegline un altro")
    request.session.pop("fb_pending", None)
    request.session["uid"] = uid
    return {"ok": True}


@app.post("/api/me/unlink_fb", dependencies=[Depends(same_origin)])
def unlink_fb(u=Depends(current_user)):
    if not u["pw"]:
        raise HTTPException(400, "Prima imposta una password, altrimenti non potresti più entrare")
    with tx() as con:
        con.execute("UPDATE users SET fb_id=NULL WHERE id=?", (u["id"],))
    return {"ok": True}


class SetPw(BaseModel):
    password: str = Field(min_length=6, max_length=100)


@app.post("/api/me/password", dependencies=[Depends(same_origin)])
def set_pw(p: SetPw, u=Depends(current_user)):
    if u["pw"]:
        raise HTTPException(400, "Hai già una password")
    with tx() as con:
        con.execute("UPDATE users SET pw=? WHERE id=?", (hash_pw(p.password), u["id"]))
    return {"ok": True}


@app.get("/{name:path}")
def static(name: str):
    f = STATIC.get(name)
    if not f:
        raise HTTPException(404, "Pagina non trovata")
    return FileResponse(ROOT / f, headers={"Cache-Control": "no-cache"})
