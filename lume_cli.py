"""Lume no terminal (comando lume-cli). Usa o mesmo servidor do app: se o Lume ja estiver aberto, fala com ele; senao liga um sem janela
e desliga ao sair. Mouse funciona (clicar nos modelos, conversas, botoes), Ctrl+P abre os comandos e os temas sao os do app (so as cores).
As conversas daqui ficam em cli_chats.json, separadas das da janela."""
import atexit, getpass, json, os, re, subprocess, sys, time, urllib.error, urllib.request

try:
    from textual import on, work
    from textual.app import App, SystemCommand
    from textual.binding import Binding
    from textual.containers import Horizontal, Vertical, VerticalScroll
    from textual.screen import ModalScreen
    from textual.theme import Theme
    from textual.widgets import Button, Input, Markdown, OptionList, Static
    from textual.widgets.option_list import Option
    from textual.worker import get_current_worker
except ImportError:
    sys.exit("Falta a biblioteca do terminal. Rode: pip install textual")

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lumeopencode
from lume_cli_tools import Resposta
os.environ.setdefault("LUME_SERVER", "1")   # o terminal nao precisa da biblioteca de janela
import app as lume   # pastas de dados e porta do Lume (nao liga nada sozinho)

PORT = int(os.environ.get("LUME_PORT") or lume.PORT)
BASE = f"http://127.0.0.1:{PORT}"
CHATS = os.path.join(lume.BASE_DIR, "cli_chats.json")
SPIN = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
CLAUDE_SPIN = ("  •  ", " ••• ", "• • •", " ••• ")


def animacao(tema, agora):
    """Um quadro da animacao de "trabalhando" (cada tema tem a sua)."""
    k = int(agora * 12)
    if tema == "opencode":   # um brilho que vai e volta numa fila de quadradinhos
        n = 9; vai = n + 3; pausa = 18; p = k % (2 * vai + pausa); ida = p < vai; cabeca = p if ida else n - 1 - (p - vai)   # vai, volta e descansa 1,5 s
        return "".join("█▓▒░"[a] if p < 2 * vai and 0 <= (a := (cabeca - i if ida else i - cabeca)) < 4 else "·" for i in range(n))
    if tema.startswith("claude"): return CLAUDE_SPIN[(k // 3) % len(CLAUDE_SPIN)]
    return SPIN[k % len(SPIN)]
LOGO = """
 █    █ █ █▄ ▄█ █▀▀
 █    █ █ █ ▀ █ █▀▀
 ▀▀▀  ▀▀▀ ▀   ▀ ▀▀▀
"""
NOMES = {"opencode": "OpenCode", "novo": "Padrão", "claro": "Claro", "lume": "Lume", "claude-full": "Claude", "claude": "Claude clássico", "deepseek": "DeepSeek", "kimi": "Kimi", "ollama": "Ollama", "gemini": "Gemini", "perplexity": "Perplexity"}


def themes():
    """As cores dos temas, lidas da propria interface (assim a CLI acompanha o app)."""
    css = ""
    for f in ("index.html", os.path.join("libs", "lume-claude.js")):
        try:
            with open(os.path.join(HERE, f), encoding="utf-8") as h: css += h.read()
        except OSError: pass
    out = {}
    for nome in NOMES:
        v = {}
        for bloco in re.findall(r'(?:body\[data-ui="modern"\])?\[data-theme="%s"\]\s*\{([^{}]*)\}' % re.escape(nome), css):
            v.update({k: c for k, c in re.findall(r"--([a-z-]+):\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b", bloco)})
        if "bg-main" not in v: continue
        v = {k: (c if len(c) == 7 else "#" + "".join(x * 2 for x in c[1:])) for k, c in v.items()}
        claro = sum(int(v["bg-main"][i:i + 2], 16) for i in (1, 3, 5)) > 384
        out[nome] = Theme(name=nome, primary=v.get("accent", "#ff7a59"), accent=v.get("accent", "#ff7a59"), foreground=v.get("text-main", "#222222" if claro else "#eeeeee"),
                          background=v["bg-main"], surface=v.get("bg-sidebar", v["bg-main"]), panel=v.get("bg-input", v.get("bg-sidebar", v["bg-main"])), dark=not claro)
    return out


def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f: return json.load(f)
    except (OSError, ValueError): return default


def alive():
    try:
        with urllib.request.urlopen(BASE + "/api/ui_rev", timeout=1.5) as r: return r.status == 200
    except (OSError, ValueError): return False


def start_server():
    """Liga o servidor do Lume sem janela, se ainda nao houver um. Devolve o processo criado (ou None)."""
    if alive(): return None
    env = dict(os.environ, LUME_PORT=str(PORT))
    p = subprocess.Popen([sys.executable, os.path.join(HERE, "app.py"), "--server"], cwd=HERE, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=0x08000000 if sys.platform == "win32" else 0)
    atexit.register(lambda: p.poll() is None and p.terminate())
    fim = time.time() + 20
    while time.time() < fim and p.poll() is None:
        if alive(): return p
        time.sleep(0.2)
    sys.exit(f"Nao consegui ligar o servidor do Lume na porta {PORT}. Abra o Lume e tente de novo.")


def etiqueta(m):
    """Gratis ou pago, pelo que a janela do Lume gravou na lista (listas antigas so dizem o tipo)."""
    if m.get("kind") == "local": return "grátis (local)"
    preco = m.get("price") or ("pago" if m.get("kind") == "paid" else "gratis")
    if preco == "gratis": return "grátis"
    nome = "pollen" if preco == "pollen" else "SÓ PAGO" if m.get("price") else "PAGO"
    return nome + (f" {m['cost']} por 1k" if m.get("cost") else "")


def conferir_pollinations(lista):
    """A lista gravada pela janela envelhece: tira o que a Pollinations nao oferece mais e usa o preco de agora."""
    try: atuais = {"pol:" + x["id"]: x for x in api("/api/pollinations_models", timeout=15).get("models", [])}
    except (OSError, ValueError, TypeError, KeyError): return lista
    if not atuais: return lista
    out = []
    for m in lista:
        if m["id"].startswith("pol:"):
            x = atuais.get(m["id"])
            if not x: continue
            if x.get("free"): m["preco"] = "grátis"
            else: m["preco"] = f"{'SÓ PAGO' if x.get('paid_only') else 'pollen'} {(x.get('pin') or 0) / 1000:.5f} / {(x.get('pout') or 0) / 1000:.5f} por 1k"
        out.append(m)
    return out


def model_list():
    """Os mesmos modelos que a janela mostra (ela grava a lista) mais os instalados no Ollama."""
    out = [{"id": m["id"], "name": m.get("name") or m["id"], "prov": m.get("prov", ""), "preco": etiqueta(m)} for m in read_json(lume.PANEL_MODELS_FILE, {}).get("models", []) if m.get("kind") in (None, "", "chat", "text") or m.get("id")]
    try:
        with urllib.request.urlopen(f"{lume.OLLAMA if hasattr(lume, 'OLLAMA') else 'http://127.0.0.1:11434'}/api/tags", timeout=1.5) as r:
            tem = {m["id"] for m in out}
            out += [{"id": m["name"], "name": m["name"], "prov": "Ollama", "preco": "nuvem" if m["name"].endswith("cloud") else "grátis (local)"} for m in json.load(r).get("models", []) if m["name"] not in tem]
    except (OSError, ValueError, TypeError): pass
    return conferir_pollinations(out)


class Picker(ModalScreen):
    """Lista com busca (modelos, temas, conversas): clique ou setas + Enter."""
    BINDINGS = [("escape", "dismiss(None)", "Fechar")]

    def __init__(self, titulo, itens):
        super().__init__(); self.titulo, self.itens = titulo, itens

    def compose(self):
        with Vertical(id="caixa"):
            yield Static(self.titulo, id="titulo")
            yield Input(placeholder="Pesquisar", id="busca")
            yield OptionList(id="opcoes")

    def on_mount(self): self.fill(""); self.query_one("#busca").focus()

    def fill(self, q):
        lista = self.query_one(OptionList); lista.clear_options()
        achados = [i for i in self.itens if all(p in (i[1] + " " + i[2]).lower() for p in q.lower().split())]
        lista.add_options([Option(f"{n}  [dim]{d}[/]" if d else n, id=k) for k, n, d in ((k, n.replace("[", r"\["), d.replace("[", r"\[")) for k, n, d in achados[:300])])
        if achados: lista.highlighted = 0

    @on(Input.Changed, "#busca")
    def typed(self, e): self.fill(e.value)

    @on(Input.Submitted, "#busca")
    def enter(self):
        lista = self.query_one(OptionList)
        if lista.highlighted is not None: self.dismiss(lista.get_option_at_index(lista.highlighted).id)

    def on_key(self, e):
        if e.key in ("up", "down"):
            lista = self.query_one(OptionList); (lista.action_cursor_up if e.key == "up" else lista.action_cursor_down)(); e.stop()

    @on(OptionList.OptionSelected)
    def picked(self, e): self.dismiss(e.option.id)


SESSAO = {}   # cabecalho da sessao da conta (quando ela tem senha)


def destrancar(perguntar=getpass.getpass):
    """Se a conta aberta tem senha, pede no terminal antes de abrir a tela."""
    s = api("/api/conta")
    while s.get("locked"):
        senha = perguntar(f"Senha da conta {s.get('name')} (vazio para sair): ")
        if not senha: sys.exit(1)
        req = urllib.request.Request(BASE + "/api/conta/entrar", data=json.dumps({"password": senha}).encode(), headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                m = re.search(r"lume_conta=([\w-]+)", r.headers.get("Set-Cookie") or "")
                if m: SESSAO["X-Account-Token"] = m.group(1)
        except urllib.error.HTTPError as e:
            try: d = json.load(e)
            except ValueError: d = {}
            print(d.get("message") or "Senha incorreta.", f"({d['wait']} s)" if d.get("wait") else "")
        s = api("/api/conta")


def api(caminho, corpo=None, timeout=10):
    req = urllib.request.Request(BASE + caminho, data=None if corpo is None else json.dumps(corpo).encode(), headers={"Content-Type": "application/json", **SESSAO})
    with urllib.request.urlopen(req, timeout=timeout) as r: return json.load(r)


def formatar(texto):
    """As ferramentas do modo Code chegam como marcas no texto: viram linhas e blocos legiveis."""
    def chamada(m):
        try: a = json.loads(m.group(2))
        except ValueError: a = {}
        if m.group(1) == "update_plan":
            return "\n\n" + "\n".join(f"- {'[x]' if 'done' in str(s.get('status')) else '[~]' if 'progress' in str(s.get('status')) else '[ ]'} {s.get('title', '')}" for s in a.get("steps", []) if isinstance(s, dict)) + "\n\n"
        arg = a.get("command") or a.get("path") or a.get("query") or a.get("url") or ""
        return f"\n\n**⚙ {m.group(1)}** `{str(arg)[:200]}`\n\n"
    texto = re.sub(r"\$\$\[TOOL: ([\w.-]+)\] (\{.*?\})\$\$", chamada, texto, flags=re.S)
    texto = re.sub(r"\[(?:resultado de|result of) update_plan\].*?\[/(?:resultado|result)\]", "", texto, flags=re.S)
    return re.sub(r"\[(?:resultado de|result of) [\w.-]+\]\n(.*?)\n\[/(?:resultado|result)\]", lambda m: "\n```\n" + m.group(1)[:3000].replace("```", "~~~") + "\n```\n", texto, flags=re.S)


class Permissao(ModalScreen):
    """A IA quer fazer algo que precisa da sua permissao."""
    BINDINGS = [("y", "dismiss(True)", "Permitir"), ("n", "dismiss(False)", "Negar"), ("escape", "dismiss(False)", "Negar")]

    def __init__(self, texto, perigo): super().__init__(); self.texto, self.perigo = texto, perigo

    def compose(self):
        with Vertical(id="caixa"):
            yield Static("A IA pede permissão", id="titulo")
            if self.perigo: yield Static("Atenção: " + self.perigo, classes="erro", markup=False)
            with VerticalScroll(): yield Static(self.texto, markup=False)
            with Horizontal(id="botoes"):
                yield Button("Negar (n)", id="nao"); yield Button("Permitir (y)", id="sim", variant="primary")

    def on_mount(self): self.query_one("#nao").focus()

    @on(Button.Pressed)
    def escolheu(self, e): self.dismiss(e.button.id == "sim")


class Lume(App):
    TITLE = "Lume"
    CSS = """
    Screen { background: $background; }
    #meio { height: 1fr; }
    #lado { width: 38; height: 100%; background: $surface; padding: 1 2; display: none; }
    #lado.aberto { display: block; }
    #centro { width: 1fr; }
    #conversa { height: 1fr; padding: 1 2; scrollbar-size-vertical: 1; }
    #centro.inicio { align: center middle; }
    #centro.inicio #conversa { height: auto; max-height: 8; padding: 0; }
    #centro.inicio #entrada, #centro.inicio #sugestoes, #centro.inicio #trabalhando, #centro.inicio #atalhos { width: 76; max-width: 100%; }
    #atalhos { height: 1; margin: 0 2; text-align: right; }
    #centro.inicio #atalhos { margin: 1 2 0 2; }
    #pasta { width: 1fr; color: $text-muted; } #versao { width: auto; color: $text-muted; }
    #logo { width: 100%; height: 6; content-align: center middle; text-style: bold; color: $accent; }
    .eu { background: $surface; border-left: thick $accent; padding: 1 2; margin: 1 0 0 0; }
    .ia { height: auto; margin: 1 0 0 0; padding: 0 1; background: transparent; }
    .ia Markdown { margin: 0; padding: 0; background: transparent; }
    .linha { color: $text-muted; padding: 0 2; margin: 0; }
    .bloco { background: $surface; border-left: thick $background; padding: 1 2; margin: 1 0; }
    .bloco:hover { background: $panel; }
    .pensou, .meta { color: $text-muted; padding: 0 1; }
    .erro { color: $error; padding: 0 1; }
    #fila { height: auto; display: none; padding: 0 2; }
    #fila.aberto { display: block; }
    #fila Static { width: 1fr; color: $text-muted; }
    #fila Button { min-width: 16; height: 1; border: none; }
    #sugestoes { display: none; height: auto; max-height: 9; margin: 0 2; border: none; background: $surface; padding: 0 1; }
    #sugestoes.aberto { display: block; }
    #trabalhando { display: none; height: 1; margin: 0 2; padding: 0 1; color: $accent; }
    #trabalhando.aberto { display: block; }
    #entrada { margin: 0 2; height: auto; background: $panel; border-left: thick $accent; padding: 1 1; }
    #texto { border: none; background: $panel; height: 1; padding: 0 1; }
    #modelo { color: $text-muted; padding: 1 1 0 1; width: 1fr; }
    #rodape { height: 1; padding: 0 2; margin: 0 0 1 0; }
    Picker, Permissao { align: center middle; background: $background 70%; }
    #botoes { height: auto; align-horizontal: right; } #botoes Button { margin: 1 0 0 2; }
    #caixa { width: 72; max-width: 95%; height: 70%; background: $surface; padding: 1 2; }
    #titulo { text-style: bold; padding: 0 0 1 0; }
    #busca { border: none; background: $panel; height: 1; padding: 0 1; margin: 0 0 1 0; }
    #opcoes { border: none; background: $surface; height: 1fr; }
    """
    BINDINGS = [Binding("escape", "stop", "Parar", show=False), Binding("ctrl+n", "new", "Novo chat"), Binding("ctrl+o", "models", "Modelos"),
                Binding("ctrl+t", "themes", "Temas"), Binding("ctrl+s", "sessions", "Conversas"), Binding("ctrl+b", "side", "Painel"), Binding("ctrl+q", "quit", "Sair")]
    COMANDOS = [("/new", "Novo chat", "new"), ("/models", "Trocar de modelo", "models"), ("/themes", "Trocar de tema", "themes"), ("/sessions", "Conversas", "sessions"),
                ("/panel", "Painel lateral", "side"), ("/think", "Pensar antes de responder (liga/desliga)", "think"), ("/web", "Pesquisa na web (liga/desliga)", "web"),
                ("/delete", "Apagar esta conversa", "delete"), ("/copy", "Copiar a ultima resposta", "copy_last"), ("/stop", "Parar a resposta", "stop"), ("/code", "Modo Code: a IA mexe nos arquivos da pasta atual (liga/desliga)", "code"),
                ("/retry", "Pedir a ultima resposta de novo", "retry"), ("/export", "Salvar a conversa num arquivo .md", "export"), ("/rename", "Renomear a conversa: /rename novo nome", "rename"),
                ("/help", "Mostrar os comandos", "help"), ("/import", "Continuar uma sessao do OpenCode", "import"), ("/exit", "Sair", "quit")]

    def __init__(self, importada=None):
        super().__init__()
        self.importada = importada
        d = read_json(CHATS, {})
        self.chats = d.get("chats") or []; self.cfg = d.get("cfg") or {}
        self.vendo_saldo = False; self.inicial = {}; self.painel_escolhido = False; self.saldo = ""; self.chat = None; self.models = []; self.queue = []; self.gerando = False; self.parar = False; self.resp = None; self.pedindo = False

    def compose(self):
        with Horizontal(id="meio"):
            with Vertical(id="centro"):
                yield VerticalScroll(id="conversa")
                with Horizontal(id="fila"):
                    yield Static(id="fila-texto"); yield Button("Enviar agora", id="agora")
                yield Static(id="trabalhando")
                yield OptionList(id="sugestoes")
                with Vertical(id="entrada"):
                    yield Input(placeholder='Pergunte qualquer coisa… "corrija um TODO no código"', id="texto")
                    yield Static(id="modelo")
                yield Static("[b]ctrl+o[/] [dim]modelos[/]   [b]ctrl+p[/] [dim]comandos[/]", id="atalhos")
            yield Static(id="lado")
        with Horizontal(id="rodape"):
            yield Static(os.getcwd().replace(os.path.expanduser("~"), "~"), id="pasta", markup=False); yield Static(f"Lume {lume.VERSION}", id="versao")

    def on_mount(self):
        for t in themes().values(): self.register_theme(t)
        tema = self.cfg.get("theme", "opencode")
        if tema in self.available_themes: self.theme = tema
        self.models = model_list()
        if not any(m["id"] == self.cfg.get("model") for m in self.models):
            local = next((m for m in self.models if m["prov"] == "Ollama"), self.models[0] if self.models else None)
            if self.cfg.get("model"): self.notify("O modelo que você usava não existe mais; troquei por outro (ctrl+o muda).", timeout=10)
            self.cfg["model"] = local["id"] if local else "qwen3.5:4b"
        self.new_chat(); self.query_one("#texto").focus()
        if self.importada: self.abrir_importada()
        self.set_interval(0.7, self.check_pending)
        self.ver_saldo(); self.set_interval(5, self.ver_saldo)

    def abrir_importada(self):
        c = self.importada; self.chats = [x for x in self.chats if x["messages"] and x.get("origem") != c["origem"]] + [c]; self.chat = c; self.save(); self.show_chat()
        self.notify(f"Sessão do OpenCode importada ({len(c['messages'])} mensagens). Modelo atual: {self.model()['name']} (ctrl+o troca). /code liga a edição de arquivos.", timeout=12)

    # ---- sugestoes de comandos ao digitar "/"
    @on(Input.Changed, "#texto")
    def sugerir(self, e):
        lista = self.query_one("#sugestoes", OptionList); lista.clear_options(); v = e.value.lower()
        achados = [c for c in self.COMANDOS if c[0].startswith(v)] if v.startswith("/") and " " not in v else []
        lista.add_options([Option(f"{c[0]:<11} [dim]{c[1]}[/]", id=c[2]) for c in achados])
        lista.set_class(bool(achados), "aberto")
        if achados: lista.highlighted = 0

    def comando_marcado(self):
        lista = self.query_one("#sugestoes", OptionList)
        return lista.get_option_at_index(lista.highlighted).id if lista.has_class("aberto") and lista.highlighted is not None else None

    def rodar(self, acao):
        self.query_one("#texto", Input).value = ""; self.query_one("#sugestoes").remove_class("aberto"); self.query_one("#texto").focus()
        if acao == "rename": self.query_one("#texto", Input).value = "/rename "; return
        getattr(self, "action_" + acao)()

    @on(OptionList.OptionSelected, "#sugestoes")
    def clicou(self, e): self.rodar(e.option.id)

    def on_key(self, e):
        if len(self.screen_stack) > 1 or not self.query_one("#sugestoes").has_class("aberto"): return
        lista = self.query_one("#sugestoes", OptionList)
        if e.key in ("up", "down"): (lista.action_cursor_up if e.key == "up" else lista.action_cursor_down)()
        elif e.key == "tab":
            c = next((c for c in self.COMANDOS if c[2] == self.comando_marcado()), None)
            if c: campo = self.query_one("#texto", Input); campo.value = c[0]; campo.cursor_position = len(c[0])
        else: return
        e.stop(); e.prevent_default()

    def action_import(self):
        if self.ocupado(): return
        try: sessoes = lumeopencode.list_sessions()["sessions"]
        except ValueError as erro: self.notify(str(erro), severity="error", timeout=10); return
        def pronto(k):
            if not k: return
            try: self.importada = importar(["-import", "opencode", "-s", k])
            except SystemExit as erro: self.notify(str(erro), severity="error"); return
            self.abrir_importada()
        self.push_screen(Picker("Sessões do OpenCode", [(x["id"], x["title"], x["directory"]) for x in sessoes]), pronto)

    # ---- saldo de pollen
    @work(thread=True, group="saldo")
    def ver_saldo(self):
        if self.vendo_saldo: return
        self.vendo_saldo = True
        try:
            u = api("/api/pollinations_usage", timeout=20)
            def linha(nome, chave):   # o saldo e quanto saiu dele desde que o terminal abriu
                v = float(u[chave]); gasto = self.inicial.setdefault(chave, v) - v
                return f"{nome:<7}{v:.4f}" + (f"  -{gasto:.4f}" if gasto >= 0.00005 else "")
            if u.get("quest") is not None and u.get("paid") is not None: txt = linha("grátis", "quest") + "\n" + linha("pago", "paid")
            elif u.get("balance") is not None: txt = linha("saldo", "balance")
            else: txt = ""
        except (OSError, ValueError, TypeError): self.vendo_saldo = False; return   # falhou agora: fica o ultimo valor
        self.call_from_thread(self.mostrar_saldo, txt)

    def mostrar_saldo(self, txt):
        self.vendo_saldo = False
        if txt != self.saldo: self.saldo = txt; self.status()

    # ---- tela
    def save(self):
        cheias = [c for c in self.chats if c["messages"]][-200:]
        tmp = CHATS + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f: json.dump({"chats": cheias, "cfg": self.cfg}, f, ensure_ascii=False)
        os.replace(tmp, CHATS)

    def model(self): return next((m for m in self.models if m["id"] == self.cfg.get("model")), {"id": self.cfg.get("model", ""), "name": self.cfg.get("model", ""), "prov": ""})

    def status(self):
        m = self.model(); extra = "".join(f" · {n}" for n, k in (("pensar", "think"), ("web", "web"), ("code", "code")) if self.cfg.get(k))
        self.query_one("#modelo", Static).update(f"[b $accent]Chat[/] · {m['name']} [dim]{m['prov']} · {m.get('preco', '?')}{extra}{' · pollen: ' + self.saldo.replace(chr(10), ' / ') if self.saldo else ''}[/]".replace("[b $accent]", "[b]"))
        toks = sum(len(x.get("content", "")) for x in (self.chat or {}).get("messages", [])) // 4
        recentes = "\n".join(("▸ " if c is self.chat else "  ") + c["title"][:30].replace("[", r"\[") for c in [c for c in self.chats if c["messages"]][-8:][::-1])
        titulo = (self.chat or {}).get("title", "Novo chat")[:60].replace("[", r"\[")
        self.query_one("#lado", Static).update(f"[b]{titulo}[/]\n\n[b]Contexto[/]\n[dim]{toks:,} tokens[/]\n\n" + (f"[b]Pollen[/]\n[dim]{self.saldo}[/]\n\n" if self.saldo else "") + f"[b]Modelo[/]\n[dim]{m['name']}\n{m.get('preco', '?')}[/]\n\n[b]Conversas[/]\n[dim]{recentes or '  nenhuma'}[/]")
        vazio = not (self.chat or {}).get("messages")
        self.query_one("#centro").set_class(vazio, "inicio")
        if not self.painel_escolhido: self.query_one("#lado").set_class(not vazio and self.size.width >= 110, "aberto")

    def on_resize(self):
        if self.chat is not None and self.query("#lado"): self.status()

    def add(self, widget):
        box = self.query_one("#conversa"); box.mount(widget); box.scroll_end(animate=False); return widget

    def show_chat(self):
        box = self.query_one("#conversa"); box.remove_children()
        if not self.chat["messages"]: box.mount(Static(LOGO, id="logo", markup=False))
        for m in self.chat["messages"]:
            box.mount(Static(m["content"], classes="eu", markup=False) if m["role"] == "user" else Resposta(m["content"]))
        self.call_after_refresh(box.scroll_end, animate=False); self.status()

    def new_chat(self):
        self.chat = {"title": "Novo chat", "messages": []}; self.chats = [c for c in self.chats if c["messages"]] + [self.chat]; self.show_chat()

    def ocupado(self):
        if self.gerando: self.notify("Espere a resposta terminar (esc para parar).")
        return self.gerando

    # ---- comandos (teclado, mouse, / e ctrl+p)
    def get_system_commands(self, screen):
        for barra, nome, acao in self.COMANDOS:
            yield SystemCommand(nome, barra, getattr(self, "action_" + acao))

    def action_new(self):
        if not self.ocupado(): self.new_chat()

    def action_models(self):
        self.models = model_list()
        def pronto(k):
            if k: self.cfg["model"] = k; self.save(); self.status()
        self.push_screen(Picker("Modelos", [(m["id"], m["name"], f"{m.get('preco', '?')} · {m['prov']}") for m in self.models]), pronto)

    def action_themes(self):
        def pronto(k):
            if k: self.theme = k; self.cfg["theme"] = k; self.save(); self.status()
        self.push_screen(Picker("Temas", [(k, NOMES[k], "") for k in NOMES if k in self.available_themes]), pronto)

    def action_sessions(self):
        if self.ocupado(): return
        cheias = [c for c in self.chats if c["messages"]]
        def pronto(k):
            if k is not None: self.chat = cheias[int(k)]; self.show_chat()
        self.push_screen(Picker("Conversas", [(str(i), c["title"], f"{len(c['messages'])} mensagens") for i, c in reversed(list(enumerate(cheias)))]), pronto)

    def action_side(self): self.painel_escolhido = True; self.query_one("#lado").toggle_class("aberto")
    def action_think(self): self.toggle("think", "Pensar")
    def action_web(self): self.toggle("web", "Pesquisa na web")

    def toggle(self, k, nome):
        self.cfg[k] = not self.cfg.get(k); self.save(); self.status(); self.notify(f"{nome}: {'ligado' if self.cfg[k] else 'desligado'}")

    def action_delete(self):
        if self.ocupado(): return
        self.chats.remove(self.chat); self.new_chat(); self.save()

    def action_copy_last(self):
        ult = next((m["content"] for m in reversed(self.chat["messages"]) if m["role"] == "assistant"), "")
        if ult: self.copy_to_clipboard(ult); self.notify("Resposta copiada.")

    def action_code(self): self.toggle("code", "Modo Code (pasta: " + os.getcwd() + ")")

    def action_help(self): self.notify("\n".join(f"{c[0]}  {c[1]}" for c in self.COMANDOS), timeout=14)

    def action_retry(self):
        if self.ocupado(): return
        m = self.chat["messages"]
        while m and m[-1]["role"] != "user": m.pop()
        if m: texto = m.pop()["content"]; self.show_chat(); self.start(texto)

    def action_export(self):
        if not self.chat["messages"]: self.notify("Nada para salvar."); return
        nome = re.sub(r"[^\w -]+", "", self.chat["title"]).strip()[:40] or "conversa"; caminho = os.path.join(os.getcwd(), nome + ".md"); n = 2
        while os.path.exists(caminho): caminho = os.path.join(os.getcwd(), f"{nome} {n}.md"); n += 1
        with open(caminho, "w", encoding="utf-8") as f: f.write("\n\n".join(("**Voce:** " if m["role"] == "user" else "**IA:** ") + m["content"] for m in self.chat["messages"]) + "\n")
        self.notify("Salvo em " + caminho)

    def action_rename(self, nome=""):
        if not nome: self.notify("Use: /rename novo nome"); return
        self.chat["title"] = nome[:48]; self.save(); self.status()

    def check_pending(self):
        if not self.gerando or self.pedindo: return
        self.ask_pending()

    @work(thread=True, exclusive=True, group="pendente")
    def ask_pending(self):
        try: d = api("/api/check_pending", timeout=3)
        except (OSError, ValueError): return
        if d.get("cmd") and not self.pedindo: self.pedindo = True; self.call_from_thread(self.show_permission, d)
        elif d.get("question") and not self.pedindo: self.pedindo = True; self.call_from_thread(self.show_question, d["question"], [])

    def show_question(self, p, feitas):
        """Uma lista por pergunta (esc pula tudo)."""
        q = p["questions"][len(feitas)]
        def pronto(k):
            if k is not None:
                feitas.append({"question": q["question"], "answer": q["options"][int(k)]["label"]})
                if len(feitas) < len(p["questions"]): self.show_question(p, feitas); return
            try: api("/api/answer_question", {"id": p["id"], "answers": feitas if k is not None else None})
            except (OSError, ValueError): self.notify("Nao consegui responder ao servidor.")
            self.pedindo = False
        self.push_screen(Picker(q["question"], [(str(i), o["label"], o.get("description", "")) for i, o in enumerate(q["options"])]), pronto)

    def show_permission(self, d):
        def pronto(ok):
            try: api("/api/resolve_pending", {"approved": bool(ok)})
            except (OSError, ValueError): self.notify("Nao consegui responder ao servidor.")
            self.pedindo = False
        self.push_screen(Permissao(d["cmd"] + ("\n\n" + d["detail"][:3000] if d.get("detail") else ""), d.get("rule", "")), pronto)

    def action_stop(self):
        if self.gerando:
            self.parar = True
            if self.resp:
                try: self.resp.fp.raw._sock.shutdown(2)
                except Exception: pass

    # ---- conversa
    @on(Input.Submitted, "#texto")
    def send(self, e):
        texto = e.value.strip()
        if not texto: return
        marcado = self.comando_marcado()
        if marcado and not any(c[0] == texto.lower() for c in self.COMANDOS): self.rodar(marcado); return
        e.input.value = ""
        if texto.startswith("/"):
            nome = texto.split()[0].lower()
            cmd = next((c for c in self.COMANDOS if c[0] == nome), None)
            if cmd and cmd[2] == "rename": self.action_rename(texto[len(nome):].strip())
            elif cmd: getattr(self, "action_" + cmd[2])()
            else: self.notify("Comandos: " + " ".join(c[0] for c in self.COMANDOS), timeout=8)
            return
        if self.gerando: self.queue.append(texto); self.show_queue(); return
        self.start(texto)

    def show_queue(self):
        self.query_one("#fila").set_class(bool(self.queue), "aberto")
        if self.queue: self.query_one("#fila-texto", Static).update(f"na fila ({len(self.queue)}): " + self.queue[0][:60].replace("[", r"\["))

    @on(Button.Pressed, "#agora")
    def now(self): self.action_stop()   # para a resposta atual; a proxima da fila entra em seguida

    def start(self, texto):
        if not self.chat["messages"]: self.query_one("#conversa").remove_children(); self.chat["title"] = texto.splitlines()[0][:48]
        self.chat["messages"].append({"role": "user", "content": texto})
        self.add(Static(texto, classes="eu", markup=False))
        saida = self.add(Resposta()); meta = self.add(Static("▣ 0 s", classes="meta"))
        self.gerando, self.parar = True, False; self.status()
        self.generate(self.chat, saida, meta)

    @work(thread=True)
    def generate(self, chat, saida, meta):
        corpo = {"model": self.cfg["model"], "messages": [{"role": m["role"], "content": m["content"]} for m in chat["messages"]], "stream": True,
                 "think": bool(self.cfg.get("think")), "search_web": bool(self.cfg.get("web")), "agent": bool(self.cfg.get("code")), "no_tools": not (self.cfg.get("web") or self.cfg.get("code")), "workdir": os.getcwd(), "lang": "pt"}
        texto, pensou, erro, estado, t0, ult = "", 0, "", "", time.time(), 0.0
        feito = {"v": False}

        def linha():
            modo = "Code" if self.cfg.get("code") else "Chat"
            quanto = f"▣ {modo} · {self.model()['name']} · {time.time() - t0:.0f} s · ~{len(texto) // 4} tokens"
            return quanto if feito["v"] else f"{animacao(self.theme, time.time())} {quanto}" + (f" · {estado}" if estado else " · pensando" if pensou and not texto else "")
        def quadro():
            meta.update(linha().replace("[", r"\["))
            aviso = self.query_one("#trabalhando", Static); aviso.set_class(not feito["v"], "aberto")
            if not feito["v"]: aviso.update(f"{animacao(self.theme, time.time())}  {'Escrevendo' if texto else 'Pensando' if pensou else 'Carregando'}... {time.time() - t0:.0f} s   (esc para parar)".replace("[", r"\["))
        relogio = self.call_from_thread(self.set_interval, 0.08, quadro)
        worker = get_current_worker()
        try:
            req = urllib.request.Request(BASE + "/api/chat", data=json.dumps(corpo).encode(), headers={"Content-Type": "application/json", **SESSAO})
            with urllib.request.urlopen(req, timeout=300) as r:
                self.resp = r
                for raw in r:
                    if self.parar or worker.is_cancelled: break
                    try: d = json.loads(raw)
                    except ValueError: continue
                    if d.get("error"): erro = str(d["error"])
                    if d.get("status"): estado = str(d["status"])[:60]
                    m = d.get("message") or {}
                    pensou += len(m.get("thinking") or ""); texto += m.get("content") or ""
                    if m.get("content") and time.time() - ult > 0.12:
                        ult = time.time(); self.call_from_thread(self.paint, saida, texto)
        except urllib.error.HTTPError as e: erro = e.read(400).decode("utf-8", "replace") or str(e)
        except Exception as e:
            if not self.parar: erro = str(e)
        feito["v"] = True; self.resp = None
        self.call_from_thread(self.finish, chat, saida, meta, relogio, texto, erro, linha())

    def paint(self, saida, texto):
        box = self.query_one("#conversa"); fim = box.scroll_y >= box.max_scroll_y - 2
        saida.mostrar(texto)
        if fim: self.call_after_refresh(box.scroll_end, animate=False)

    def finish(self, chat, saida, meta, relogio, texto, erro, resumo):
        relogio.stop(); meta.update(resumo + (" · parado" if self.parar else "")); self.query_one("#trabalhando").remove_class("aberto"); self.ver_saldo()
        if "Invalid model" in texto + erro: texto, erro = "", "Esse modelo não existe mais no provedor. Aperte ctrl+o e escolha outro."
        if texto: self.paint(saida, texto); chat["messages"].append({"role": "assistant", "content": texto})
        if erro: self.add(Static("Erro: " + erro[:600], classes="erro", markup=False))
        elif not texto and not self.parar: self.add(Static("O modelo nao respondeu. Troque com ctrl+o.", classes="erro"))
        if not texto and chat["messages"] and chat["messages"][-1]["role"] == "user" and erro: chat["messages"].pop()
        self.gerando = False; self.save(); self.status()
        if self.queue and chat is self.chat: proximo = self.queue.pop(0); self.show_queue(); self.start(proximo)


def argumento(args, *nomes):
    """O valor depois de uma das opcoes (ex.: -s ID), ou None."""
    for i, a in enumerate(args):
        if a in nomes: return args[i + 1] if i + 1 < len(args) else ""
    return None


def importar(args):
    """lume-cli -import opencode -s ses_...: devolve a conversa pronta para abrir (ou None se nao pediram)."""
    fonte = argumento(args, "-import", "--import")
    if fonte is None: return None
    if fonte != "opencode": sys.exit("So sei importar do OpenCode: lume-cli -import opencode -s ID")
    sid, banco = argumento(args, "-s", "--session"), argumento(args, "--db")
    try:
        if not sid:
            lista = lumeopencode.list_sessions(banco)["sessions"]
            sys.exit("Escolha a sessao com -s ID:\n" + ("\n".join(f"  {s['id']}  {s['title']}  ({s['directory']})" for s in lista[:30]) or "  nenhuma sessao encontrada"))
        d = lumeopencode.load_session(sid, banco, full="--full" in args)
    except ValueError as e: sys.exit(str(e))
    if not d["messages"]: sys.exit("Essa sessao nao tem mensagens.")
    msgs = [{"role": "system", "content": "Resumo da conversa anterior:\n" + m["content"]} if m["role"] == "summary" else {"role": "assistant" if m["role"] == "ai" else "user", "content": m["content"]} for m in d["messages"]]
    if os.path.isdir(d["directory"]): os.chdir(d["directory"])   # o modo Code trabalha na mesma pasta da sessao
    return {"title": d["title"][:48], "messages": msgs, "origem": sid}


def main():
    if "--help" in sys.argv or "-h" in sys.argv:
        print("lume-cli: o Lume no terminal. Dentro dele: ctrl+p comandos, ctrl+o modelos, ctrl+t temas, ctrl+q sair.\nContinuar do OpenCode: lume-cli -import opencode -s ID   (sem -s lista as sessoes; --db caminho; --full traz tudo)"); return
    conversa = importar(sys.argv[1:])
    print("Abrindo o Lume no terminal...", flush=True)
    start_server()
    destrancar()
    Lume(conversa).run()


if __name__ == "__main__": main()
