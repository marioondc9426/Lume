"""Sandboxes da Pollinations (computadores Linux na nuvem, cobrados por segundo ligado).
Gerenciar usa a API deles (compativel com a E2B); a IA roda comandos e mexe em arquivos pelo servidor MCP "machines".
Quem a IA pode usar: nenhuma, algumas (marcadas) ou todas."""
import base64
import json
import os
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime

BASE = "https://gen.pollinations.ai/alpha/e2b"
MCP = "https://gen.pollinations.ai/mcp/machines"
ID_RE = re.compile(r"^[A-Za-z0-9_\-]{3,80}$")
MORE_SECONDS = 1800
AI_TOOLS = ("sandbox_list", "sandbox_run", "sandbox_read", "sandbox_write")
ERRORS = {401: "Chave do Pollinations invalida.", 402: "Saldo insuficiente para o sandbox.", 403: "A chave precisa da permissao account:machines (enter.pollinations.ai/keys).", 404: "Sandbox nao encontrado.", 429: "Limite atingido. Espere um pouco."}


def _send(url, key, method="GET", body=None, headers=None, timeout=60):
    if not key: raise ValueError("Coloque a chave do Pollinations nas configuracoes.")
    h = {"Authorization": "Bearer " + key, "User-Agent": "lume-app", **(headers or {})}
    if body is not None: h["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r: return r.read(2_000_000).decode("utf-8", "replace"), r.headers
    except urllib.error.HTTPError as e:
        text = e.read(600).decode("utf-8", "replace")
        raise ValueError(ERRORS.get(e.code) or f"Pollinations respondeu {e.code}: {text[:200]}")
    except OSError as e:
        raise ValueError("Sem resposta do Pollinations: " + str(e)[:120])


def _json(url, key, method="GET", body=None):
    text, _ = _send(url, key, method, body)
    try: return json.loads(text) if text.strip() else {}
    except ValueError: raise ValueError("Resposta estranha do Pollinations.")


def _id(sid):
    if not ID_RE.match(str(sid or "")): raise ValueError("ID de sandbox invalido.")
    return str(sid)


def list_boxes(key):
    data = _json(BASE + "/v2/sandboxes?" + urllib.parse.urlencode({"state": "running,paused", "limit": 100}), key)
    rows = data if isinstance(data, list) else data.get("sandboxes") or []
    return [{"id": x["sandboxID"], "name": str((x.get("metadata") or {}).get("name") or x.get("alias") or x.get("templateID") or "")[:60], "state": x.get("state") or "running", "cpu": x.get("cpuCount"), "memory": x.get("memoryMB"), "disk": x.get("diskSizeMB"), "template": x.get("templateID") or "", "ends": x.get("endAt") or ""} for x in rows if isinstance(x, dict) and x.get("sandboxID")]


def templates(key):
    """Modelos de sandbox com o preco por hora ligado."""
    data = _json(BASE + "/pricing", key)
    return [{"id": k, "name": v.get("name", k), "provider": v.get("provider", ""), "cpu": v.get("cpuCount"), "memory": v.get("memoryMB"), "disk": v.get("diskSizeMB"),
             "hour": round(3600 * (v.get("cpuCount", 0) * v.get("vcpuSecond", 0) + v.get("memoryMB", 0) / 1024 * v.get("gibSecond", 0)), 4)} for k, v in (data.get("templates") or {}).items()]


def create(key, template, name=""):
    if not re.fullmatch(r"[a-z0-9\-]{1,40}", str(template or "")): raise ValueError("Modelo invalido.")
    body = {"templateID": template, "timeout": 600, "autoPause": True}   # 10 minutos; depois pausa (pausado nao cobra)
    if str(name).strip(): body["metadata"] = {"name": str(name).strip()[:60]}
    return _json(BASE + "/v2/sandboxes", key, "POST", body)


def action(key, sid, what):
    sid = _id(sid)
    if what == "pause": _json(f"{BASE}/sandboxes/{sid}/pause", key, "POST", {})
    elif what == "resume": _json(f"{BASE}/sandboxes/{sid}/connect", key, "POST", {"timeout": 600})
    elif what == "more":   # mais 30 minutos alem do fim atual (o mesmo pedido do "Add time" do site; connect nunca encurta)
        box = next((x for x in list_boxes(key) if x["id"] == sid), None)
        if not box or box["state"] != "running": raise ValueError("O sandbox precisa estar ligado para ganhar tempo.")
        try: left = max(0, int(datetime.fromisoformat(box["ends"].replace("Z", "+00:00")).timestamp() - time.time()) + 1)
        except ValueError: left = 0
        _json(f"{BASE}/sandboxes/{sid}/connect", key, "POST", {"timeout": left + MORE_SECONDS})
    elif what == "kill": _json(f"{BASE}/sandboxes/{sid}", key, "DELETE")
    else: raise ValueError("Acao desconhecida.")
    return {"ok": True}


def plain_output(text):
    """O servidor de comandos devolve {"exitCode", "stdout", "stderr"}: vira o texto que um terminal mostraria."""
    try: data = json.loads(text)
    except ValueError: return text
    if not isinstance(data, dict) or "stdout" not in data: return text
    out = str(data.get("stdout") or ""); err = str(data.get("stderr") or "")
    if err: out += ("" if not out or out.endswith("\n") else "\n") + err
    code = data.get("exitCode")
    if code: out += ("" if not out or out.endswith("\n") else "\n") + f"[saiu com código {code}]"
    return out


def console(key, sid, command, cwd=""):
    """Um comando no sandbox, lembrando a pasta (o cd vale para o proximo). Devolve {out, cwd}."""
    sid = _id(sid); command = str(command or "").strip()[:8000]
    if not command: return {"out": "", "cwd": str(cwd or "")}
    here = "cd '" + str(cwd).replace("'", "'\\''") + "' 2>/dev/null; " if cwd else ""
    out = plain_output(call_mcp(key, "run_command", {"sandboxId": sid, "command": here + command + "\nprintf '\\n__LUME_CWD__%s' \"$PWD\"", "timeoutMs": 120000}))
    found = re.search(r"__LUME_CWD__([^\n]*)", out)
    if found: cwd = found.group(1).strip()
    return {"out": re.sub(r"\n?__LUME_CWD__[^\n]*", "", out), "cwd": str(cwd or "")}


_last_ssh = {}


def open_ssh(sid):
    """Abre o terminal padrao do Windows (Windows Terminal, se tiver) conectado ao sandbox por SSH. So por clique do dono."""
    sid = _id(sid)
    if sid.startswith("-"): raise ValueError("ID de sandbox invalido.")
    if os.name != "nt": raise ValueError("Rode no seu terminal: ssh " + sid + ".polli")
    setup = "npm i -g @pollinations/cli; polli auth login; polli sandbox ssh-config"
    script = ("$host.UI.RawUI.WindowTitle = 'Sandbox " + sid + "'; "
              "if (-not (Get-Command polli -ErrorAction SilentlyContinue)) { Write-Host 'Falta preparar o SSH (uma vez so). Rode:' -ForegroundColor Yellow; Write-Host '" + setup + "'; Write-Host 'Depois: ssh " + sid + ".polli' } "
              "else { ssh " + sid + ".polli; if ($LASTEXITCODE -eq 255) { Write-Host 'Nao conectou. Se for a primeira vez, rode: polli auth login; polli sandbox ssh-config' -ForegroundColor Yellow } }")
    shell = "pwsh" if shutil.which("pwsh") else "powershell"   # so o NOME: pwsh da Microsoft Store e um "alias" que o Windows Terminal nao consegue abrir pelo caminho (erro 0x80070002); o cmd resolve o nome direito
    coded = base64.b64encode(script.encode("utf-16-le")).decode()   # o Windows Terminal trata ";" como separador de abas: o script vai codificado, sem nenhum ";"
    wt = shutil.which("wt")   # Windows Terminal, se tiver; senao o terminal padrao do Windows (CREATE_NEW_CONSOLE segue o padrao escolhido)
    now = time.time()
    if now - _last_ssh.get(sid, 0) < 4: return {"ok": True}   # clique duplo: uma janela so
    _last_ssh[sid] = now
    run = ["cmd", "/d", "/c", shell, "-NoLogo", "-NoExit", "-EncodedCommand", coded]
    if wt: subprocess.Popen([wt, "-w", "new", "new-tab", "--title", "Sandbox " + sid] + run)
    else: subprocess.Popen(run, creationflags=subprocess.CREATE_NEW_CONSOLE)
    return {"ok": True}


# ---------- a IA ----------
def allowed(cfg, sid):
    mode = cfg.get("sandbox_ai") or "none"
    return mode == "all" or (mode == "some" and sid in (cfg.get("sandbox_ai_ids") or []))


def _rpc_result(text, want):
    """A resposta do MCP vem como JSON ou como eventos (data: {...})."""
    for chunk in [text] + [l[5:] for l in text.splitlines() if l.startswith("data:")]:
        try: j = json.loads(chunk.strip())
        except ValueError: continue
        if isinstance(j, dict) and j.get("id") == want:
            if j.get("error"): raise ValueError("Sandbox: " + str(j["error"].get("message"))[:300])
            return j.get("result") or {}
    raise ValueError("O servidor de sandboxes nao respondeu direito.")


def call_mcp(key, tool, args, timeout=180):
    accept = {"Accept": "application/json, text/event-stream"}
    text, headers = _send(MCP, key, "POST", {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "lume", "version": "1"}}}, accept)
    _rpc_result(text, 1)
    session = headers.get("Mcp-Session-Id")
    if session: accept["Mcp-Session-Id"] = session
    _send(MCP, key, "POST", {"jsonrpc": "2.0", "method": "notifications/initialized"}, accept)
    text, _ = _send(MCP, key, "POST", {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": tool, "arguments": args}}, accept, timeout)
    result = _rpc_result(text, 2)
    out = "\n".join(str(c.get("text") or "") for c in result.get("content") or [] if isinstance(c, dict))
    return ("Erro: " if result.get("isError") else "") + (out or "(sem saida)")[:20000]


def ai_tool(cfg, name, args):
    """Executa uma ferramenta da IA, sempre conferindo se ela pode usar aquele sandbox."""
    key = (cfg.get("pollinations_api_key") or "").strip()
    if (cfg.get("sandbox_ai") or "none") == "none": return "Erro: o dono nao deu acesso a nenhum sandbox (Configuracoes > Sandbox)."
    try:
        if name == "sandbox_list": return json.dumps([b for b in list_boxes(key) if allowed(cfg, b["id"])], ensure_ascii=False) or "[]"
        sid = _id(args.get("sandbox_id"))
        if not allowed(cfg, sid): return "Erro: voce nao tem acesso a esse sandbox."
        if name == "sandbox_run": return call_mcp(key, "run_command", {"sandboxId": sid, "command": str(args.get("command") or "")[:8000], "timeoutMs": 120000})
        if name == "sandbox_read": return call_mcp(key, "read_file", {"sandboxId": sid, "path": str(args.get("path") or "")})
        if name == "sandbox_write": return call_mcp(key, "write_file", {"sandboxId": sid, "path": str(args.get("path") or ""), "content": str(args.get("content") or "")})
        return "Erro: ferramenta desconhecida."
    except ValueError as e:
        return "Erro: " + str(e)
