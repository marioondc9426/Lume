"""Senhas das contas (as do PC e as de amigos).

- Senha e codigo de recuperacao sao guardados so como scrypt com sal proprio (nunca em texto).
- Sessoes: um token aleatorio por aparelho; so o SHA-256 dele fica na memoria, e tudo cai quando o app fecha.
- Muitas tentativas erradas na mesma conta fazem a espera dobrar (30 s, 1 min, 2 min... ate 15 min); vale tambem para o codigo.
O arquivo (accounts_auth.json) fica fora das pastas das contas, entao nunca entra numa exportacao."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
import unicodedata

MIN_LEN = 7          # "maior que 6"
MAX_LEN = 10000      # so para ninguem mandar um texto gigante de proposito
SCRYPT = (2 ** 15, 8, 1)     # cerca de 32 MB de memoria por tentativa: caro para quem tenta adivinhar
SESSION_SECONDS = 12 * 3600  # sem uso por esse tempo, pede a senha de novo
FREE_TRIES, BASE_WAIT, MAX_WAIT = 5, 30, 900
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"   # sem 0/O/1/I/L


class AuthError(ValueError):
    """code: short, long, wrong, locked, nopass, broken. wait: segundos para tentar de novo."""
    def __init__(self, code, wait=0):
        super().__init__(code); self.code, self.wait = code, wait


def _norm(password):
    return unicodedata.normalize("NFKC", password if isinstance(password, str) else "").encode("utf-8", "surrogatepass")


def _derive(secret, salt, n, r, p):
    return hashlib.scrypt(secret, salt=salt, n=n, r=r, p=p, maxmem=132 * r * n * p, dklen=32)


def hash_secret(secret):
    salt = secrets.token_bytes(16); n, r, p = SCRYPT
    return "scrypt$%d$%d$%d$%s$%s" % (n, r, p, base64.b64encode(salt).decode(), base64.b64encode(_derive(secret, salt, n, r, p)).decode())


def check_secret(secret, stored):
    try:
        kind, n, r, p, salt, want = str(stored).split("$")
        n, r, p = int(n), int(r), int(p)
        if kind != "scrypt" or not (2 <= n <= 2 ** 20 and 1 <= r <= 32 and 1 <= p <= 16): return False
        return hmac.compare_digest(_derive(secret, base64.b64decode(salt), n, r, p), base64.b64decode(want))
    except (ValueError, TypeError, MemoryError):
        return False


def new_recovery_code():
    return "-".join("".join(secrets.choice(CODE_ALPHABET) for _ in range(5)) for _ in range(4))   # ~99 bits


def norm_code(code):
    return "".join(c for c in str(code or "").upper() if c in CODE_ALPHABET).encode()


class Auth:
    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.slots = threading.BoundedSemaphore(2)   # no maximo 2 scrypt ao mesmo tempo (cada um usa bastante memoria)
        self.sessions = {}     # sha256(token) -> {key, created, last, ip, ua}
        self.tries = {}        # chave -> [erros seguidos, bloqueado ate]
        self.broken = False    # arquivo existe mas nao da para ler: tudo fica trancado (nunca "sem senha")
        self.data = self._load()
        self._dummy = None

    # ---------- arquivo ----------
    def _load(self):
        if not os.path.exists(self.path): return {}
        try:
            with open(self.path, encoding="utf-8") as f: d = json.load(f)
            if not isinstance(d, dict) or not all(isinstance(v, dict) and v.get("password") for v in d.values()): raise ValueError
            return d
        except (OSError, ValueError):
            self.broken = True; return {}

    def _save(self):
        tmp = self.path + ".tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f: json.dump(self.data, f, indent=1)
        os.replace(tmp, self.path)

    # ---------- consultas ----------
    def has(self, key):
        return self.broken or key in self.data

    def info(self, key):
        e = self.data.get(key) or {}
        return {"has_password": self.has(key), "changed": e.get("changed", 0), "broken": self.broken}

    # ---------- tentativas ----------
    def wait_for(self, key, lane="pc", now=None):
        t = self.tries.get(key + "|" + lane); now = now or time.time()
        return max(0, int(t[1] - now + .999)) if t else 0

    def _attempt(self, key, secret, field, lane):
        """Confere um segredo contando a tentativa ANTES (pedidos simultaneos nao passam do limite)."""
        if self.broken: raise AuthError("broken")
        with self.lock:
            now = time.time(); wait = self.wait_for(key, lane, now)
            if wait: raise AuthError("locked", wait)
            if len(self.tries) > 2000:   # nomes inventados nao acumulam para sempre
                self.tries = {k: v for k, v in self.tries.items() if v[1] > now}
            t = self.tries.setdefault(key + "|" + lane, [0, 0]); t[0] += 1
            if t[0] >= FREE_TRIES: t[1] = now + min(MAX_WAIT, BASE_WAIT * 2 ** (t[0] - FREE_TRIES))
            stored = (self.data.get(key) or {}).get(field)
        with self.slots:
            if stored: ok = check_secret(secret, stored)
            else:   # conta sem senha: gasta o mesmo tempo, para nao revelar quais existem
                self._dummy = self._dummy or hash_secret(b"nada")
                check_secret(secret, self._dummy); ok = False
        if not ok: raise AuthError("wrong", self.wait_for(key, lane))
        with self.lock: self.tries.pop(key + "|" + lane, None)

    def _forget_tries(self, key):
        for lane in ("pc", "rede"): self.tries.pop(key + "|" + lane, None)

    def verify(self, key, password, lane="pc"):
        raw = _norm(password)
        if len(raw) > MAX_LEN * 4: raise AuthError("wrong")
        self._attempt(key, raw, "password", lane)

    @staticmethod
    def validate(password):
        if not isinstance(password, str) or len(unicodedata.normalize("NFKC", password)) < MIN_LEN: raise AuthError("short")
        if len(password) > MAX_LEN: raise AuthError("long")

    # ---------- mudancas ----------
    def _write(self, key, password):
        code = new_recovery_code()
        with self.slots: entry = {"password": hash_secret(_norm(password)), "recovery": hash_secret(norm_code(code)), "changed": time.time()}
        with self.lock:
            self.data[key] = entry; self._forget_tries(key); self._save()
        return code

    def set_password(self, key, password, current=None, lane="pc"):
        """Cria ou troca a senha. Para trocar precisa da atual. Devolve o codigo de recuperacao novo (so aparece agora)."""
        if self.broken: raise AuthError("broken")
        self.validate(password)
        with self.lock: exists = key in self.data
        if exists: self.verify(key, current, lane)
        code = self._write(key, password); self.drop(key); return code

    def recover(self, key, code, password, lane="pc"):
        """Esqueci minha senha: o codigo vale uma vez; sai a senha nova e um codigo novo."""
        self.validate(password)
        used = norm_code(code)
        self._attempt(key, used, "recovery", lane)
        with self.lock:   # dois pedidos ao mesmo tempo com o mesmo codigo: so um vale
            old = (self.data.get(key) or {}).get("recovery")
            if not old or not check_secret(used, old): raise AuthError("wrong")
            new = self._write(key, password)
        self.drop(key); return new

    def new_code(self, key, current, lane="pc"):
        self.verify(key, current, lane)
        code = new_recovery_code()
        with self.slots: h = hash_secret(norm_code(code))
        with self.lock: self.data[key]["recovery"] = h; self._save()
        return code

    def remove(self, key, current=None, force=False, lane="pc"):
        """Tira a senha. force: so para quem manda na conta (dono) ou quando a conta e apagada."""
        if self.broken: raise AuthError("broken")
        if not force: self.verify(key, current, lane)
        with self.lock:
            if self.data.pop(key, None) is not None: self._save()
            self._forget_tries(key)
        self.drop(key)

    # ---------- sessoes ----------
    @staticmethod
    def _h(token):
        return hashlib.sha256(str(token or "").encode()).hexdigest()

    def open(self, key, ip="", ua=""):
        tok = secrets.token_urlsafe(32); now = time.time()
        with self.lock:
            self.sessions[self._h(tok)] = {"key": key, "created": now, "last": now, "ip": ip, "ua": (ua or "")[:80]}
            mine = sorted((h for h, s in self.sessions.items() if s["key"] == key), key=lambda h: self.sessions[h]["last"])
            for h in mine[:-10]: del self.sessions[h]
        return tok

    def unlocked(self, key, tokens):
        """True se a conta nao tem senha ou se algum destes tokens e uma sessao valida dela."""
        if not self.has(key): return True
        now = time.time()
        with self.lock:
            for tok in tokens:
                h = self._h(tok); s = self.sessions.get(h)
                if not s or s["key"] != key: continue
                if now - s["last"] > SESSION_SECONDS: del self.sessions[h]; continue
                s["last"] = now; return True
        return False

    def close(self, tokens):
        with self.lock:
            for tok in tokens: self.sessions.pop(self._h(tok), None)

    def drop(self, key, keep=()):
        kept = {self._h(t) for t in keep}
        with self.lock:
            for h in [h for h, s in self.sessions.items() if s["key"] == key and h not in kept]: del self.sessions[h]

    def listing(self, key, tokens=()):
        mine = {self._h(t) for t in tokens}
        with self.lock:
            return [{"ip": s["ip"], "ua": s["ua"], "created": s["created"], "last": s["last"], "here": h in mine} for h, s in self.sessions.items() if s["key"] == key]
