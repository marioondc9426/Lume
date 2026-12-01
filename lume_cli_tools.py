"""Ferramentas na conversa do lume-cli, no jeito do OpenCode (a organizacao segue o TUI dele, licenca MIT, reescrita para o textual):
ferramentas simples numa linha com icone (→ ler, ✱ procurar, ← escrever, % pagina, ◈ web, ⚙ outras) e comandos/planos num bloco
com barra a esquerda, saida cortada em 10 linhas (clique para abrir)."""
import json
import re

from textual.containers import Vertical
from textual.widgets import Markdown, Static

LINHAS = 10
CHAMADA = re.compile(r"\$\$\[TOOL: ([\w.-]+)\] (\{.*?\})\$\$", re.S)
RESULTADO = re.compile(r"\[(?:resultado de|result of) ([\w.-]+)\]\n?(.*?)\n?\[/(?:resultado|result)\]", re.S)


def partes(texto):
    """[("texto", str) | ("tool", {name, args, out})] na ordem em que aparecem."""
    marcas = sorted([(m.start(), m.end(), "c", m) for m in CHAMADA.finditer(texto)] + [(m.start(), m.end(), "r", m) for m in RESULTADO.finditer(texto)], key=lambda x: x[0])
    out, fim, abertas = [], 0, []
    for ini, f, tipo, m in marcas:
        if ini < fim: continue   # uma marca dentro da saida de outra
        antes = texto[fim:ini].strip(); fim = f
        if antes: out.append(("texto", antes))
        if tipo == "c":
            try: args = json.loads(m.group(2))
            except ValueError: args = {}
            t = {"name": m.group(1), "args": args if isinstance(args, dict) else {}, "out": None}; out.append(("tool", t)); abertas.append(t)
        else:
            t = next((x for x in abertas if x["name"] == m.group(1)), None)
            if t: t["out"] = m.group(2); abertas.remove(t)
            else: out.append(("tool", {"name": m.group(1), "args": {}, "out": m.group(2)}))
    resto = re.sub(r"\$\$\[TOOL:.*$", "", texto[fim:], flags=re.S).strip()   # chamada ainda chegando
    if resto: out.append(("texto", resto))
    return out


def desenho(t):
    """(e bloco?, titulo, corpo) de uma ferramenta."""
    n, a = t["name"].lower(), t["args"]
    v = lambda *k: next((str(a[x]) for x in k if a.get(x) not in (None, "")), "")
    out = (t["out"] or "").strip()
    if n == "update_plan":
        marca = lambda s: "✓" if "done" in s or "complete" in s else "•" if "progress" in s else " "
        return True, "# Todos", "\n".join(f"[{marca(str(s.get('status')))}] {s.get('title') or s.get('content') or ''}" for s in a.get("steps") or a.get("todos") or [] if isinstance(s, dict))
    if n in ("cmd", "powershell", "shell", "bash", "run_command", "terminal"):
        return True, "# " + (v("description") or "Shell"), "$ " + v("command", "cmd") + ("\n\n" + out if out else "")
    if "plan" not in n and any(k in n for k in ("write", "edit", "patch")):
        return False, f"← {'Edit' if 'edit' in n or 'patch' in n else 'Write'} {v('path', 'filePath', 'file')}", ""
    if "read" in n: return False, f"→ Read {v('path', 'filePath', 'file', 'url')}", ""
    if "web" in n and "search" in n or n == "search_web": return False, f"◈ Web Search \"{v('query')}\"", ""
    if any(k in n for k in ("glob", "list", "grep", "search", "find")): return False, f"✱ {t['name']} \"{v('pattern', 'query', 'path')}\"", ""
    if "fetch" in n or "url" in a: return False, f"% WebFetch {v('url')}", ""
    return False, f"⚙ {t['name']} {v('command', 'path', 'query', 'name')}", ""


class Ferramenta(Static):
    def __init__(self):
        super().__init__("", markup=False); self.aberta = False; self.t = None

    def mostrar(self, t):
        self.t = t; bloco, titulo, corpo = desenho(t)
        self.set_class(bloco, "bloco"); self.set_class(not bloco, "linha")
        if not bloco:
            extra = "\n   " + (t["out"] or "").strip().split("\n")[0][:160] if (t["out"] or "").lstrip().startswith(("Erro", "Error")) else ""
            self.update(titulo[:200] + extra); return
        linhas = corpo.split("\n"); corta = len(linhas) > LINHAS and not self.aberta
        texto = "\n".join(linhas[:LINHAS] if corta else linhas[:400])
        self.update(titulo + "\n\n" + texto + ("\n…\nClique para abrir" if corta else "\nClique para fechar" if self.aberta and len(linhas) > LINHAS else ""))

    def on_click(self):
        if self.t: self.aberta = not self.aberta; self.mostrar(self.t)


class Resposta(Vertical):
    """Uma resposta da IA: texto em Markdown e ferramentas, atualizada aos poucos enquanto chega."""
    def __init__(self, texto=""):
        super().__init__(classes="ia"); self.inicial, self.itens = texto, []

    def on_mount(self):
        if self.inicial: self.mostrar(self.inicial)

    def mostrar(self, texto):
        novas = partes(texto)
        for i, (tipo, dado) in enumerate(novas):
            if i < len(self.itens) and self.itens[i][0] != tipo:
                for _, w, _d in self.itens[i:]: w.remove()
                del self.itens[i:]
            if i >= len(self.itens):
                w = Markdown("") if tipo == "texto" else Ferramenta(); self.mount(w); self.itens.append([tipo, w, None])
            item = self.itens[i]
            if item[2] != dado:
                item[2] = dict(dado) if tipo == "tool" else dado
                if tipo == "texto": item[1].update(dado)
                else: item[1].mostrar(dado)
        for _, w, _d in self.itens[len(novas):]: w.remove()
        del self.itens[len(novas):]
