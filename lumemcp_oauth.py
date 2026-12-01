"""Login OAuth dos servidores MCP remotos (padrao MCP: descoberta, registro automatico do cliente, codigo com PKCE e volta em 127.0.0.1).
Os tokens ficam so neste computador, em TOKENS_FILE."""
import base64, hashlib, json, os, secrets, threading, time, urllib.error, urllib.parse, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer

TOKENS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mcp_tokens.json")
WAIT = 180      # quanto tempo esperar a pessoa terminar o login no navegador
_lock = threading.Lock()

class AuthError(Exception): pass

def _load():
    try:
        with open(TOKENS_FILE, encoding="utf-8") as f: return json.load(f)
    except (OSError, ValueError): return {}

def _store(url, data):
    with _lock:
        todos = _load(); todos[url] = data; tmp = TOKENS_FILE + ".tmp"
        with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f: json.dump(todos, f)
        os.replace(tmp, TOKENS_FILE)

def _safe_url(u):
    """So https (ou http no proprio computador): o token nunca viaja aberto pela rede."""
    p = urllib.parse.urlsplit(str(u or ""))
    if p.scheme == "https" or (p.scheme == "http" and p.hostname in ("127.0.0.1", "localhost", "::1")): return str(u)
    raise AuthError(f"endereco de login inseguro ou invalido: {str(u)[:100]}")

def _json(url, data=None, form=False):
    body, h = None, {"Accept": "application/json", "User-Agent": "lume-app"}
    if data is not None:
        body = (urllib.parse.urlencode(data) if form else json.dumps(data)).encode(); h["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
    with urllib.request.urlopen(urllib.request.Request(_safe_url(url), data=body, headers=h), timeout=30) as r: return json.load(r)

def _well_known(base, name):
    p = urllib.parse.urlsplit(base); raiz = f"{p.scheme}://{p.netloc}"; path = p.path.rstrip("/")
    for u in ([f"{raiz}/.well-known/{name}{path}"] if path else []) + [f"{raiz}/.well-known/{name}"]:
        try: return _json(u)
        except (OSError, ValueError, AuthError): pass
    return None

def discover(url):
    res = _well_known(url, "oauth-protected-resource") or {}
    p = urllib.parse.urlsplit(url); emissor = (res.get("authorization_servers") or [f"{p.scheme}://{p.netloc}"])[0]
    meta = _well_known(emissor, "oauth-authorization-server") or _well_known(emissor, "openid-configuration")
    if not meta or not meta.get("authorization_endpoint") or not meta.get("token_endpoint"): raise AuthError("este servidor nao oferece login OAuth")
    meta["_scope"] = " ".join(res.get("scopes_supported") or [])
    return meta

def _keep(url, tok, base):
    if not tok.get("access_token"): raise AuthError("o servidor nao devolveu um token")
    data = dict(base, access_token=tok["access_token"], refresh_token=tok.get("refresh_token") or base.get("refresh_token", ""),
                expires=time.time() + float(tok["expires_in"]) if tok.get("expires_in") else 0)
    _store(url, data); return data["access_token"]

def _refresh(url, d):
    form = {"grant_type": "refresh_token", "refresh_token": d["refresh_token"], "client_id": d["client_id"], "resource": url}
    if d.get("client_secret"): form["client_secret"] = d["client_secret"]
    return _keep(url, _json(d["token_endpoint"], form, True), d)

def token(url, force_refresh=False):
    """Token guardado (renovado se venceu), ou "" se for preciso entrar de novo."""
    d = _load().get(url)
    if not d: return ""
    if not force_refresh and (not d.get("expires") or d["expires"] - 60 > time.time()): return d.get("access_token", "")
    if not d.get("refresh_token"): return ""
    try: return _refresh(url, d)
    except (OSError, ValueError, AuthError): return ""

def login(url, open_browser=webbrowser.open):
    """Abre o navegador para a pessoa entrar e devolve o token."""
    meta = discover(url); got = {}; state = secrets.token_urlsafe(24)

    class Volta(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(self.path).query))
            ok = q.get("state") == state
            if ok: got.update(q)
            self.send_response(200 if ok else 400); self.send_header("Content-Type", "text/plain; charset=utf-8"); self.end_headers()
            self.wfile.write(("Pronto, pode fechar esta aba e voltar ao Lume." if ok else "Pedido desconhecido.").encode())

    srv = HTTPServer(("127.0.0.1", 0), Volta); srv.timeout = 1
    try:
        redirect = f"http://127.0.0.1:{srv.server_port}/callback"
        if not meta.get("registration_endpoint"): raise AuthError("o servidor exige um cliente cadastrado a mao; use a chave em \"headers\"")
        reg = _json(meta["registration_endpoint"], {"client_name": "Lume", "redirect_uris": [redirect], "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"], "token_endpoint_auth_method": "none"})
        verifier = secrets.token_urlsafe(64)
        q = {"response_type": "code", "client_id": reg["client_id"], "redirect_uri": redirect, "state": state, "resource": url,
             "code_challenge": base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode(), "code_challenge_method": "S256"}
        if meta["_scope"]: q["scope"] = meta["_scope"]
        destino = _safe_url(meta["authorization_endpoint"]); open_browser(destino + ("&" if "?" in destino else "?") + urllib.parse.urlencode(q))
        fim = time.time() + WAIT
        while not got and time.time() < fim: srv.handle_request()
    finally: srv.server_close()
    if not got.get("code"): raise AuthError(got.get("error_description") or got.get("error") or "o login nao foi concluido a tempo")
    form = {"grant_type": "authorization_code", "code": got["code"], "redirect_uri": redirect, "client_id": reg["client_id"], "code_verifier": verifier, "resource": url}
    if reg.get("client_secret"): form["client_secret"] = reg["client_secret"]
    return _keep(url, _json(meta["token_endpoint"], form, True), {"client_id": reg["client_id"], "client_secret": reg.get("client_secret", ""), "token_endpoint": meta["token_endpoint"]})
