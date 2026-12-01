"""Cliente MCP (Model Context Protocol) do Lume: liga servidores MCP por stdio e por endereco (Streamable HTTP ou o antigo SSE, com login OAuth), no mesmo formato "mcpServers" do Claude Desktop
e mostra as ferramentas deles para a IA do modo Code. Cada servidor e um programa que o Lume abre (ex.: npx ... ou python ...) e conversa por JSON-RPC, uma mensagem por linha.
So o dono configura (um servidor MCP roda comandos no PC); as chamadas das ferramentas sempre passam pela permissao do Lume."""
import hashlib, json, os, re, shutil, subprocess, sys, threading, time, urllib.error, urllib.parse, urllib.request
import lumemcp_oauth as oauth

PROTOCOL = "2024-11-05"
HTTP_PROTOCOL = "2025-06-18"
NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
START_TIMEOUT = 60      # a 1a vez que o npx baixa um servidor pode demorar
CALL_TIMEOUT = 120
MAX_RESULT = 20000

class McpError(Exception): pass

class Server:
    def __init__(self, name, cfg, interactive=False):
        self.name, self.cfg = name, cfg
        self.interactive = interactive      # so quando o dono clica em salvar o Lume pode abrir o navegador para o login
        self.proc = None; self.tools = []; self.error = ""; self.ready = False; self.starting = False; self.caps = {}
        self._id = 0; self._pending = {}; self._wlock = threading.Lock(); self.log_tail = []
        self.url = str(cfg.get("url") or "") if not cfg.get("command") else ""; self.session = ""; self.version = ""
        self.sse = bool(self.url) and (str(cfg.get("type") or "").lower() == "sse" or urllib.parse.urlsplit(self.url).path.rstrip("/").endswith("/sse"))
        self.stream = None; self.post_url = ""

    def _headers(self):
        h = {str(k): str(v) for k, v in (self.cfg.get("headers") or {}).items()}
        if not any(k.lower() == "authorization" for k in h):
            t = oauth.token(self.url)
            if t: h["Authorization"] = "Bearer " + t
        return h

    def _open(self, make, timeout):
        """urlopen com login: no 401 renova o token (ou abre o navegador, se o dono pediu) e tenta uma vez mais."""
        for tentativa in (0, 1):
            try: return urllib.request.urlopen(make(), timeout=timeout)
            except urllib.error.HTTPError as e:
                if e.code != 401 or tentativa or any(k.lower() == "authorization" for k in (self.cfg.get("headers") or {})): raise
                if oauth.token(self.url, force_refresh=True): continue
                if not self.interactive: raise McpError("este servidor pede login: abra Servidores MCP e clique em \"Salvar e conectar\" (se ele usa chave, ponha em \"headers\")")
                try: oauth.login(self.url)
                except (oauth.AuthError, OSError, ValueError, KeyError) as erro: raise McpError(f"login falhou ({erro}); se o servidor usa chave, ponha em \"headers\"")

    # ---- SSE antigo: um GET fica aberto e traz as respostas; as mensagens vao por POST no endereco que ele informa
    def _start_sse(self):
        pronto = threading.Event()
        r = self._open(lambda: urllib.request.Request(self.url, headers={"Accept": "text/event-stream", "User-Agent": "lume-app", **self._headers()}), START_TIMEOUT)
        self.stream = r
        try: r.fp.raw._sock.settimeout(None)   # o fluxo fica aberto o tempo todo
        except AttributeError: pass

        def ler():
            evento, dados = "message", []
            try:
                for raw in r:
                    line = raw.decode("utf-8", "replace").rstrip("\r\n")
                    if line.startswith("event:"): evento = line[6:].strip(); continue
                    if line.startswith("data:"): dados.append(line[5:].lstrip()); continue
                    if line: continue
                    texto, tipo = "\n".join(dados), evento; evento, dados = "message", []
                    if tipo == "endpoint":
                        alvo = urllib.parse.urljoin(self.url, texto.strip())
                        if urllib.parse.urlsplit(alvo)[:2] == urllib.parse.urlsplit(self.url)[:2]: self.post_url = alvo   # nunca manda a chave para outro site
                        pronto.set(); continue
                    try: msg = json.loads(texto)
                    except ValueError: continue
                    if not isinstance(msg, dict): continue
                    if "method" in msg:
                        if "id" in msg:
                            try: self._send(self._reply(msg))
                            except Exception: pass
                    elif msg.get("id") in self._pending:
                        slot = self._pending.pop(msg["id"]); slot["msg"] = msg; slot["ev"].set()
            except Exception: pass
            finally:
                pronto.set()
                if self.stream is r:
                    for slot in list(self._pending.values()): slot.setdefault("msg", {"error": {"message": "o servidor MCP fechou"}}); slot["ev"].set()
                    self.ready = False

        threading.Thread(target=ler, daemon=True).start()
        if not pronto.wait(START_TIMEOUT) or not self.post_url: raise McpError("o servidor SSE nao informou um endereco valido")

    @staticmethod
    def _reply(msg):
        """Resposta a um pedido do servidor: so ping; o resto nao e suportado."""
        base = {"jsonrpc": "2.0", "id": msg["id"]}
        if msg.get("method") == "ping": return {**base, "result": {}}
        return {**base, "error": {"code": -32601, "message": "not supported by Lume"}}

    # ---- baixo nivel
    def _send(self, obj):
        if self.sse:
            h = {"Content-Type": "application/json", "User-Agent": "lume-app", **self._headers()}
            try:
                with urllib.request.urlopen(urllib.request.Request(self.post_url, data=json.dumps(obj, ensure_ascii=False).encode("utf-8"), headers=h), timeout=30): return
            except OSError as e: raise McpError(f"nao consegui falar com o servidor: {getattr(e, 'reason', e)}")
        data = (json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8")
        with self._wlock:
            self.proc.stdin.write(data); self.proc.stdin.flush()

    def _read_out(self):
        try:
            for raw in iter(self.proc.stdout.readline, b""):
                line = raw.decode("utf-8", "replace").strip()
                if not line: continue
                try: msg = json.loads(line)
                except ValueError: self.log_tail = (self.log_tail + [line[:300]])[-20:]; continue   # linha de log no stdout: ignora
                if not isinstance(msg, dict): continue
                if "method" in msg and "id" in msg:   # o servidor pediu algo ao Lume: so respondemos ping; o resto nao e suportado
                    try: self._send(self._reply(msg))
                    except Exception: pass
                elif "id" in msg and msg["id"] in self._pending:
                    slot = self._pending.pop(msg["id"]); slot["msg"] = msg; slot["ev"].set()
        except Exception: pass
        finally:
            for slot in list(self._pending.values()):   # o processo acabou: acorda quem esperava
                slot.setdefault("msg", {"error": {"message": "o servidor MCP fechou"}}); slot["ev"].set()
            self.ready = False

    def _read_err(self):
        try:
            for raw in iter(self.proc.stderr.readline, b""):
                t = raw.decode("utf-8", "replace").strip()
                if t: self.log_tail = (self.log_tail + [t[:300]])[-20:]
        except Exception: pass

    # ---- Streamable HTTP: cada mensagem e um POST; a resposta vem como JSON ou como eventos (SSE)
    def _http_post(self, obj, timeout):
        h = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "User-Agent": "lume-app"}
        if self.session: h["Mcp-Session-Id"] = self.session
        if self.version: h["MCP-Protocol-Version"] = self.version
        corpo = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        try: r = self._open(lambda: urllib.request.Request(self.url, data=corpo, headers={**h, **self._headers()}), timeout)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403): raise McpError(f"o servidor recusou o acesso ({e.code}): confira a chave em \"headers\"  ou refaca o login")
            if e.code == 404 and self.session: self.session = ""; self.ready = False; raise McpError("a sessao do servidor expirou: religue o servidor")
            raise McpError(f"o servidor respondeu {e.code}: {e.read(300).decode('utf-8', 'replace')}")
        except OSError as e: raise McpError(f"nao consegui falar com o servidor: {getattr(e, 'reason', e)}")
        with r:
            self.session = r.headers.get("Mcp-Session-Id") or self.session
            if "id" not in obj: return None   # notificacao: so confirma
            fim = time.time() + timeout
            if "text/event-stream" in (r.headers.get("Content-Type") or ""):
                dados, tamanho = [], 0
                for raw in r:
                    tamanho += len(raw)
                    if time.time() > fim or tamanho > 8_000_000: raise McpError("a resposta do servidor demorou ou ficou grande demais")
                    line = raw.decode("utf-8", "replace").rstrip("\r\n")
                    if line.startswith("data:"): dados.append(line[5:].lstrip()); continue
                    if line or not dados: continue
                    try: msg = json.loads("\n".join(dados))
                    except ValueError: msg = None
                    dados = []
                    if isinstance(msg, dict) and msg.get("id") == obj["id"] and "method" not in msg: return msg
                if dados:
                    msg = json.loads("\n".join(dados))
                    if msg.get("id") == obj["id"]: return msg
                raise McpError("o servidor fechou sem responder")
            try: msg = json.loads(r.read(8_000_000))
            except ValueError: raise McpError("o servidor respondeu algo que nao e MCP")
            if isinstance(msg, list): msg = next((m for m in msg if m.get("id") == obj["id"]), {})
            return msg

    def request(self, method, params=None, timeout=CALL_TIMEOUT):
        if self.url and not self.sse:
            with self._wlock: self._id += 1; rid = self._id
            msg = self._http_post({"jsonrpc": "2.0", "id": rid, "method": method, "params": params or {}}, timeout) or {}
            if "error" in msg:
                e = msg["error"]; raise McpError(str(e.get("message") if isinstance(e, dict) else e))
            return msg.get("result") or {}
        if self.sse:
            if not self.stream: raise McpError("o servidor MCP nao esta conectado")
        elif not self.proc or self.proc.poll() is not None: raise McpError("o servidor MCP nao esta rodando")
        self._id += 1; rid = self._id; slot = {"ev": threading.Event()}; self._pending[rid] = slot
        self._send({"jsonrpc": "2.0", "id": rid, "method": method, "params": params or {}})
        if not slot["ev"].wait(timeout):
            self._pending.pop(rid, None); raise McpError(f"sem resposta em {timeout}s ({method})")
        msg = slot["msg"]
        if "error" in msg:
            e = msg["error"]; raise McpError(str(e.get("message") if isinstance(e, dict) else e))
        return msg.get("result") or {}

    def notify(self, method, params=None):
        if self.url and not self.sse: self._http_post({"jsonrpc": "2.0", "method": method, **({"params": params} if params else {})}, 30); return
        self._send({"jsonrpc": "2.0", "method": method, **({"params": params} if params else {})})

    # ---- ciclo de vida
    def start(self):
        self.starting = True; self.error = ""; self.ready = False
        try:
            self.session = ""; self.version = ""
            if self.sse:
                self._start_sse()
                self._finish_start(self.request("initialize", {"protocolVersion": PROTOCOL, "capabilities": {}, "clientInfo": {"name": "Lume", "version": "1"}}, START_TIMEOUT)); return
            if self.url:
                init = self.request("initialize", {"protocolVersion": HTTP_PROTOCOL, "capabilities": {}, "clientInfo": {"name": "Lume", "version": "1"}}, START_TIMEOUT)
                self.version = str(init.get("protocolVersion") or HTTP_PROTOCOL); self._finish_start(init); return
            cmd = str(self.cfg.get("command") or "").strip()
            if not cmd: raise McpError("falta o \"command\"")
            exe = shutil.which(cmd) or cmd
            args = [str(a) for a in (self.cfg.get("args") or [])]
            env = dict(os.environ); env.update({str(k): str(v) for k, v in (self.cfg.get("env") or {}).items()})
            try:
                self.proc = subprocess.Popen([exe] + args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, cwd=self.cfg.get("cwd") or None, creationflags=NO_WINDOW)
            except FileNotFoundError: raise McpError(f"programa nao encontrado: {cmd} (instale-o ou use o caminho completo)")
            threading.Thread(target=self._read_out, daemon=True).start(); threading.Thread(target=self._read_err, daemon=True).start()
            init = self.request("initialize", {"protocolVersion": PROTOCOL, "capabilities": {}, "clientInfo": {"name": "Lume", "version": "1"}}, START_TIMEOUT)
            self._finish_start(init)
        except Exception as e:
            self.error = str(e) + ((" | " + " / ".join(self.log_tail[-3:])) if self.log_tail else ""); self.stop()
        finally:
            self.starting = False

    def _finish_start(self, init):
        self.caps = init.get("capabilities") if isinstance(init.get("capabilities"), dict) else {}
        self.notify("notifications/initialized")
        tools, cursor = [], None
        while "tools" in self.caps or not self.caps:
            res = self.request("tools/list", {"cursor": cursor} if cursor else {}, START_TIMEOUT)
            tools += [t for t in (res.get("tools") or []) if isinstance(t, dict) and t.get("name")]
            cursor = res.get("nextCursor")
            if not cursor or len(tools) > 300: break
        self.tools = tools; self.ready = True

    def stop(self):
        p, self.proc = self.proc, None; self.ready = False
        r, self.stream = self.stream, None
        if r:
            try: r.fp.raw._sock.shutdown(2)   # acorda a leitura antes de fechar
            except Exception: pass
        if p:
            try: p.terminate()
            except Exception: pass

    def _content(self, content, structured=None):
        """Lista de conteudos MCP (texto, imagem, audio, recurso) -> (texto, [imagens base64])."""
        parts, imgs = [], []
        for c in content or []:
            if not isinstance(c, dict): continue
            t = c.get("type")
            if t == "text": parts.append(str(c.get("text", "")))
            elif t == "image" and c.get("data"):
                if len(imgs) < 3: imgs.append(str(c["data"])); parts.append(f"[imagem {len(imgs)} anexada a esta mensagem]")
                else: parts.append("[imagem omitida: so as 3 primeiras sao anexadas]")
            elif t == "audio": parts.append("[audio omitido: o Lume nao toca audio de ferramentas MCP]")
            elif t == "resource":
                r = c.get("resource") or {}; parts.append(str(r.get("text") or f"[recurso binario {r.get('uri', '')} ({r.get('mimeType', '?')})]"))
            else: parts.append(json.dumps(c, ensure_ascii=False)[:500])
        if not parts and structured is not None: parts.append(json.dumps(structured, ensure_ascii=False))
        out = "\n".join(parts).strip() or "(sem saida)"
        if len(out) > MAX_RESULT: out = out[:MAX_RESULT] + f"\n...[cortado, {len(out) - MAX_RESULT} caracteres omitidos]"
        return out, imgs

    def call(self, tool, args, timeout=CALL_TIMEOUT):
        res = self.request("tools/call", {"name": tool, "arguments": args if isinstance(args, dict) else {}}, timeout)
        out, imgs = self._content(res.get("content"), res.get("structuredContent"))
        return (("Erro: " + out) if res.get("isError") else out), imgs

    def list_resources(self):
        items = []
        for method, key in (("resources/list", "resources"), ("resources/templates/list", "resourceTemplates")):
            try: items += (self.request(method, {}, 30).get(key) or [])
            except McpError: pass
        if not items: return "(nenhum recurso)", []
        return "\n".join(f"- {r.get('uri') or r.get('uriTemplate')}  {r.get('name', '')}" + (f": {str(r.get('description'))[:120]}" if r.get("description") else "") for r in items[:80]), []

    def read_resource(self, uri):
        res = self.request("resources/read", {"uri": str(uri)}, CALL_TIMEOUT)
        out = []
        for c in res.get("contents") or []:
            out.append({"type": "resource", "resource": c})
        return self._content(out)

    def list_prompts(self):
        items = self.request("prompts/list", {}, 30).get("prompts") or []
        if not items: return "(nenhum prompt)", []
        return "\n".join(f"- {p.get('name')}" + (f" ({', '.join(a.get('name', '') + ('' if a.get('required') else '?') for a in p.get('arguments') or [])})" if p.get("arguments") else "") + (f": {str(p.get('description'))[:120]}" if p.get("description") else "") for p in items[:80]), []

    def get_prompt(self, name, args):
        res = self.request("prompts/get", {"name": str(name), "arguments": {k: str(v) for k, v in (args or {}).items()} if isinstance(args, dict) else {}}, CALL_TIMEOUT)
        lines, imgs = [], []
        for msg in res.get("messages") or []:
            c = msg.get("content")
            text, im = self._content([c] if isinstance(c, dict) else [{"type": "text", "text": str(c)}]); imgs += im
            lines.append(f"[{msg.get('role', '?')}] {text}")
        return "\n".join(lines) or "(prompt vazio)", imgs[:3]

# ---------------------------------------------------------------- varios servidores
_servers = {}      # nome -> Server
_lock = threading.RLock()

def parse_config(obj):
    """Aceita {"mcpServers": {...}} (o formato do Claude Desktop) ou direto {"nome": {...}}. Devolve {nome: {command, args, env, cwd, enabled}}."""
    if isinstance(obj, str):
        try: obj = json.loads(obj)
        except ValueError as e: raise ValueError(f"JSON invalido: {e}")
    if not isinstance(obj, dict): raise ValueError("o JSON precisa ser um objeto")
    obj = obj.get("mcpServers", obj)
    if not isinstance(obj, dict): raise ValueError("\"mcpServers\" precisa ser um objeto")
    out = {}
    for name, c in obj.items():
        if not isinstance(c, dict): raise ValueError(f"\"{name}\": precisa ser um objeto com \"command\"")
        if c.get("url") and not c.get("command"):   # servidor remoto (Streamable HTTP)
            url = str(c["url"]).strip(); headers = c.get("headers") or {}
            if not re.match(r"https?://[^\s]+$", url): raise ValueError(f"\"{name}\": \"url\" precisa comecar com http:// ou https://")
            if not isinstance(headers, dict): raise ValueError(f"\"{name}\": \"headers\" precisa ser um objeto")
            out[str(name)[:40]] = {"url": url, **({"type": "sse"} if str(c.get("type") or "").lower() == "sse" else {}), "headers": {str(k): str(v) for k, v in headers.items()}, "enabled": c.get("enabled", True) is not False}; continue
        if not str(c.get("command") or "").strip(): raise ValueError(f"\"{name}\": falta o \"command\"")
        args = c.get("args") or []
        if not isinstance(args, list): raise ValueError(f"\"{name}\": \"args\" precisa ser uma lista")
        env = c.get("env") or {}
        if not isinstance(env, dict): raise ValueError(f"\"{name}\": \"env\" precisa ser um objeto")
        out[str(name)[:40]] = {"command": str(c["command"]).strip(), "args": [str(a) for a in args], "env": {str(k): str(v) for k, v in env.items()}, **({"cwd": str(c["cwd"])} if c.get("cwd") else {}), "enabled": c.get("enabled", True) is not False}
    return out

def to_json(configs):
    return json.dumps({"mcpServers": {n: {k: v for k, v in c.items() if not (k == "enabled" and v) and not (k in ("args", "env", "headers") and not v)} for n, c in (configs or {}).items()}}, ensure_ascii=False, indent=2)

def sync(configs, wait=False, interactive=False):
    """Deixa os servidores rodando iguais a configuracao: para os que sumiram ou mudaram e inicia os novos (em segundo plano)."""
    threads = []
    with _lock:
        for name in list(_servers):
            s = _servers[name]; c = configs.get(name)
            if not c or not c.get("enabled", True) or s.cfg != c or (interactive and not s.ready and not s.starting): s.stop(); del _servers[name]
        for name, c in (configs or {}).items():
            if not c.get("enabled", True) or name in _servers: continue
            s = Server(name, c, interactive); _servers[name] = s
            t = threading.Thread(target=s.start, daemon=True); t.start(); threads.append(t)
    if wait:
        for t in threads: t.join(START_TIMEOUT + 5)

def stop_all():
    with _lock:
        for s in _servers.values(): s.stop()
        _servers.clear()

def status(configs=None):
    with _lock:
        out = []
        for name, c in (configs or {}).items():
            s = _servers.get(name)
            out.append({"name": name, "enabled": c.get("enabled", True), "command": (c.get("url", "").split("?")[0] or (c.get("command", "") + " " + " ".join(c.get("args", []))).strip())[:160],
                        "state": "off" if not s else "starting" if s.starting else "ready" if s.ready else "error",
                        "tools": [t["name"] for t in (s.tools if s else [])], "error": (s.error if s else "")})
        return out

# ---------------------------------------------------------------- servidores MCP do proprio Pollinations (usam a chave dele salva no Lume)
POLLI_URL = "https://gen.pollinations.ai/mcp/"
POLLI = (   # (id, nome, o que faz, cobra pollen?) - catalogo em https://gen.pollinations.ai/mcp
    ("pollinations", "Pollinations", "modelos, texto, imagem, video, audio, 3D e saldo", True),
    ("ask-jev", "Ask Jev", "perguntas de escolha, nota e probabilidade", True),
    ("ffmpeg", "FFmpeg", "cortar, converter e comprimir audio e video", True),
    ("exa", "Exa Search", "pesquisar a web e ler paginas", True),
    ("composio", "Conectores", "Gmail, GitHub, Sheets e Slack (cada conta e ligada por voce)", True),
    ("computer", "Computer", "um computador privado com arquivos e terminal", True),
    ("machines", "Machines", "maquinas Linux isoladas (cobra enquanto rodam)", True),
    ("visuals", "Visuals", "graficos, diagramas e tabelas em imagem", True),
    ("calculators", "Calculators", "horario, cron, QR code, hashes e cambio", False),
    ("network", "Network", "DNS, HTTP, sub-redes e dominios", False),
    ("packages", "Packages", "versoes de pacotes, falhas conhecidas e Hugging Face", False),
    ("news", "News & Feeds", "Hacker News, RSS, paginas arquivadas e terremotos", False),
    ("research", "Research", "Wikipedia, arXiv, artigos e dados publicos", False),
    ("repo", "Pollinations Repo", "pesquisar e ler o codigo do Pollinations", False),
)

def polli_configs(ids, key):
    if not key: return {}
    return {f"polli-{i[0]}": {"url": POLLI_URL + i[0], "headers": {"Authorization": "Bearer " + key}, "enabled": True} for i in POLLI if i[0] in (ids or [])}

def polli_state(ids, key):
    st = {s["name"]: s for s in status(polli_configs(ids, key))}
    return [{"id": i, "name": n, "desc": d, "paid": p, "on": i in (ids or []), **{k: st.get(f"polli-{i}", {}).get(k, v) for k, v in (("state", "off"), ("tools", []), ("error", ""))}} for i, n, d, p in POLLI]

def _safe(s): return re.sub(r"\W+", "_", str(s)).strip("_") or "x"

def _full(sname, tname):
    full = f"mcp__{_safe(sname)}__{_safe(tname)}"
    return full if len(full) <= 64 else full[:55] + "_" + hashlib.md5(full.encode()).hexdigest()[:8]

_NOARGS = {"type": "object", "properties": {}}
def tool_defs():
    """Ferramentas de todos os servidores prontos: [{full, server, tool, kind, description, schema}] (o nome completo e mcp__servidor__ferramenta).
    Servidores com recursos e/ou prompts ganham ferramentas extras: list_resources, read_resource, list_prompts, get_prompt."""
    out = []
    with _lock:
        for sname, s in _servers.items():
            if not s.ready: continue
            names = set()
            for t in s.tools:
                full = _full(sname, t["name"]); names.add(full)
                out.append({"full": full, "server": sname, "tool": t["name"], "kind": "tool", "description": str(t.get("description") or "")[:400], "schema": t.get("inputSchema") if isinstance(t.get("inputSchema"), dict) else _NOARGS})
            extra = []
            if "resources" in s.caps:
                extra += [("list_resources", "Lista os recursos (arquivos, dados) que este servidor oferece", _NOARGS),
                          ("read_resource", "Le um recurso deste servidor pelo uri", {"type": "object", "properties": {"uri": {"type": "string"}}, "required": ["uri"]})]
            if "prompts" in s.caps:
                extra += [("list_prompts", "Lista os prompts prontos que este servidor oferece", _NOARGS),
                          ("get_prompt", "Pega um prompt pronto deste servidor (com seus argumentos)", {"type": "object", "properties": {"name": {"type": "string"}, "arguments": {"type": "object"}}, "required": ["name"]})]
            for kind, desc, schema in extra:
                full = _full(sname, kind)
                if full not in names: out.append({"full": full, "server": sname, "tool": kind, "kind": kind, "description": desc, "schema": schema})
    try:
        import lumebrowser; out += lumebrowser.defs()   # ferramentas do navegador (extensao do Lume), so quando conectada
    except Exception: pass
    return out

def resolve(name):
    """O modelo as vezes escreve o nome sem o prefixo (execute_luau) ou com outra caixa. Devolve o nome completo certo, ou o proprio nome se nao achar (ou se for ambiguo)."""
    n = str(name or ""); defs = tool_defs()
    if any(d["full"] == n for d in defs): return n
    low = n.lower(); hits = [d for d in defs if d["full"].lower() == low]
    if not hits: hits = [d for d in defs if d["tool"].lower() == low or _safe(d["tool"]).lower() == _safe(n).lower()]
    if not hits: hits = [d for d in defs if d["full"].lower().endswith("__" + _safe(n).lower())]
    return hits[0]["full"] if len(hits) == 1 else n

def find_tool(full):
    for d in tool_defs():
        if d["full"] == full: return d
    return None

def call_full(full, args):
    """Roda uma ferramenta MCP. Devolve (texto, [imagens base64])."""
    d = find_tool(full)
    if not d: return "Erro: ferramenta MCP desconhecida (ou o servidor nao esta rodando): " + str(full), []
    if d.get("kind") == "browser":
        import lumebrowser; return lumebrowser.call(d["tool"], args if isinstance(args, dict) else {})
    with _lock: s = _servers.get(d["server"])
    if not s or not s.ready: return f"Erro: o servidor MCP \"{d['server']}\" nao esta pronto.", []
    a = args if isinstance(args, dict) else {}
    try:
        k = d["kind"]
        if k == "list_resources": return s.list_resources()
        if k == "read_resource": return s.read_resource(a.get("uri", ""))
        if k == "list_prompts": return s.list_prompts()
        if k == "get_prompt": return s.get_prompt(a.get("name", ""), a.get("arguments"))
        return s.call(d["tool"], a)
    except McpError as e: return "Erro: " + str(e), []
    except Exception as e: return f"Erro: {type(e).__name__}: {e}", []

def signature(schema):
    """Resumo curto dos argumentos para o prompt de texto: {"a": "string", "b?": "number"}."""
    props = (schema or {}).get("properties") or {}; req = set((schema or {}).get("required") or [])
    return "{" + ", ".join(f'"{k}{"" if k in req else "?"}": "{(v.get("type") if isinstance(v, dict) else "") or "any"}"' for k, v in list(props.items())[:12]) + "}"

def prompt_lines(lang="pt"):
    d = tool_defs()
    if not d: return ""
    head = ("Ferramentas de servidores MCP (programas externos que o dono ligou; pedem permissao). Argumentos com ? sao opcionais:\n" if lang != "en" else "Tools from MCP servers (external programs the owner turned on; they ask permission). Arguments with ? are optional:\n")
    return head + "\n".join(f"- {x['full']} {signature(x['schema'])} : {x['description'].splitlines()[0][:200] if x['description'] else x['tool']}" for x in d[:128]) + "\n"

def native_tools():
    """Formato de ferramentas nativas (OpenAI) para os modelos que aceitam."""
    return [{"type": "function", "function": {"name": x["full"], "description": (x["description"] or x["tool"])[:400], "parameters": x["schema"]}} for x in tool_defs()[:128]]
