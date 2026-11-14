"""Janela do montador de app: preenche chaves e contas, escolhe apk / site / ipa e acompanha o log.
Uso: python builder/build_gui.py"""
import json, os, re, subprocess, sys, threading, webview
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
PRESET = os.path.join(HERE, "preset.json"); BUILDS = os.path.join(ROOT, "builds")
CORE = [("pollinations_api_key", "Pollinations"), ("pollinations_api_key_backup", "Pollinations (reserva)"), ("openrouter_api_key", "OpenRouter"), ("groq_api_key", "Groq"),
        ("exa_api_key", "Exa (busca)"), ("vercel_api_key", "Vercel"), ("llm7_api_key", "LLM7"), ("ollama_url", "Ollama no PC (http://IP:11434)"), ("feedback_url", "Servidor de erros (http://... ou tailscale)"), ("feedback_key", "Chave do servidor de erros")]


def provider_fields():
    out = list(CORE); seen = {f for f, _ in out}
    try:
        t = open(os.path.join(ROOT, "libs", "providers.js"), encoding="utf-8").read()
        for p in json.loads(t[t.index("["):t.rindex("]") + 1]):
            if p.get("field") and p["field"] not in seen: out.append((p["field"], p.get("name") or p["field"])); seen.add(p["field"])
    except Exception: pass
    return out


class Api:
    def __init__(self): self.log = []; self.running = False; self.result = ""
    def init(self):
        p = {}
        try: p = json.load(open(PRESET, encoding="utf-8"))
        except Exception: pass
        p.pop("_comentario", None)
        return {"fields": provider_fields(), "preset": p}
    def save(self, preset):
        json.dump(preset, open(PRESET, "w", encoding="utf-8"), ensure_ascii=False, indent=2); return True
    def build(self, preset, targets, name):
        if self.running: return False
        self.save(preset); self.log = []; self.running = True; self.result = ""
        name = re.sub(r"[^\w\-]+", "_", name or "Lume") or "Lume"
        args = [sys.executable, "-u", os.path.join(HERE, "build_app.py"), "--preset", PRESET, "--name", name] + ["--" + t for t in targets if t in ("apk", "web", "ipa")]
        def work():
            try:
                pr = subprocess.Popen(args, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
                for line in pr.stdout:
                    self.log.append(line.rstrip())
                    if line.startswith("pronto:"): self.result += line.strip() + "\n"
                self.log.append("== terminou" + (" com erro (codigo %d) ==" % pr.wait() if pr.wait() else " ==" ))
            except Exception as e: self.log.append("erro: %s" % e)
            self.running = False
        threading.Thread(target=work, daemon=True).start(); return True
    def poll(self, since): return {"lines": self.log[since:], "n": len(self.log), "running": self.running}
    def open_builds(self):
        os.makedirs(BUILDS, exist_ok=True); os.startfile(BUILDS) if os.name == "nt" else subprocess.Popen(["xdg-open", BUILDS])


HTML = r"""<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Montador do Lume</title>
<style>
:root{--bg:#16161a;--card:#1f1f25;--line:#2e2e38;--tx:#ececf1;--mut:#9a9aa8;--ac:#e8467c;--ok:#3fb97a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.45 "Segoe UI",system-ui,sans-serif}
header{padding:18px 24px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:12px}header h1{font-size:18px;margin:0}header span{color:var(--mut);font-size:13px}
main{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:20px 24px;max-width:1100px;margin:auto}@media(max-width:800px){main{grid-template-columns:1fr}}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}.card h2{margin:0 0 4px;font-size:15px}.card p{margin:0 0 12px;color:var(--mut);font-size:12.5px}
.full{grid-column:1/-1}label{display:block;font-size:12px;color:var(--mut);margin:10px 0 4px}
input[type=text],input[type=password],select{width:100%;background:#15151a;border:1px solid var(--line);color:var(--tx);border-radius:9px;padding:8px 10px;font:inherit}input:focus,select:focus{outline:none;border-color:var(--ac)}
.row{display:flex;gap:8px;align-items:center}.row>*{flex:1}.row .sm{flex:0 0 auto}
button{background:#2a2a33;color:var(--tx);border:1px solid var(--line);border-radius:9px;padding:8px 14px;font:inherit;cursor:pointer}button:hover{border-color:var(--ac)}
button.main{background:var(--ac);border-color:var(--ac);color:#fff;font-weight:600}button:disabled{opacity:.5;cursor:default}
.keys{max-height:340px;overflow:auto;padding-right:4px}.k{display:grid;grid-template-columns:150px 1fr;gap:8px;align-items:center;margin:6px 0}.k b{font-weight:500;font-size:12.5px;color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.acc{display:flex;gap:8px;margin:6px 0}.acc input{flex:1}.x{flex:0 0 auto;padding:6px 10px}
.chk{display:flex;gap:18px;flex-wrap:wrap}.chk label{display:flex;gap:6px;align-items:center;margin:0;color:var(--tx);font-size:13px}
pre{margin:0;background:#101014;border:1px solid var(--line);border-radius:10px;padding:10px;height:220px;overflow:auto;font:12px/1.4 Consolas,monospace;white-space:pre-wrap;color:#c9c9d3}
.warn{color:#e0b050;font-size:12px;margin-top:10px}.res{color:var(--ok);font-size:13px;margin-top:8px;white-space:pre-wrap}
</style>
<header><h1>Montador do Lume</h1><span>app com chaves e contas já dentro</span></header>
<main>
<div class="card"><h2>Chaves</h2><p>Só as preenchidas entram no app.</p><div class="keys" id="keys"></div></div>
<div class="card"><h2>Contas</h2><p>Separam conversas e memórias. A conta padrão abre sozinha na primeira vez.</p>
<div id="accs"></div><button onclick="addAcc()">+ conta</button>
<label>Conta padrão</label><select id="def"></select>
<label>Id do preset <span style="color:var(--mut)">(mude para reaplicar em quem já instalou)</span></label><input type="text" id="pid">
<div class="chk" style="margin-top:12px"><label><input type="checkbox" id="ow"> trocar chaves que já existem no aparelho</label><label><input type="checkbox" id="force"> forçar a conta padrão</label></div>
<div class="chk" style="margin-top:8px"><label><input type="checkbox" id="ls"> enviar erros do app ao servidor de erros (a pessoa vê e pode desligar nas Configurações)</label></div></div>
<div class="card full"><h2>Montar</h2><p>As chaves ficam dentro do arquivo e dá para extraí-las: use só em app seu.</p>
<div class="row"><div><label>Nome do arquivo</label><input type="text" id="name" value="Lume"></div>
<div class="chk sm" style="padding-top:22px"><label><input type="checkbox" id="t_apk" checked> Android (.apk)</label><label><input type="checkbox" id="t_web"> Site</label><label><input type="checkbox" id="t_ipa"> iPhone (.ipa, via GitHub)</label></div></div>
<div class="row" style="margin:14px 0"><button class="main sm" id="go" onclick="build()">Montar</button><button class="sm" onclick="pywebview.api.save(collect())">Salvar preset</button><button class="sm" onclick="pywebview.api.open_builds()">Abrir pasta builds</button><span></span></div>
<pre id="log">Pronto.</pre><div class="res" id="res"></div></div>
</main>
<script>
let FIELDS=[];const $=id=>document.getElementById(id);
function row(f,label,val){return `<div class="k"><b title="${f}">${label}</b><input type="${/url$/.test(f)?'text':'password'}" data-f="${f}" value="${(val||'').replace(/"/g,'&quot;')}" placeholder="vazio = não incluir"></div>`}
function addAcc(n,k){const d=document.createElement('div');d.className='acc';d.innerHTML='<input type="text" placeholder="nome da conta" class="an"><input type="password" placeholder="chave do Ollama (opcional)" class="ak"><button class="x" onclick="this.parentNode.remove();defs()">✕</button>';d.querySelector('.an').value=n||'';d.querySelector('.ak').value=k||'';d.querySelector('.an').oninput=defs;$('accs').appendChild(d);defs()}
function defs(cur){const s=$('def'),old=cur!==undefined?cur:s.value;s.innerHTML='<option value="">(nenhuma)</option>'+[...document.querySelectorAll('.an')].map(i=>i.value.trim()).filter(Boolean).map(n=>`<option>${n}</option>`).join('');s.value=old}
function collect(){const keys={};document.querySelectorAll('[data-f]').forEach(i=>{if(i.value.trim())keys[i.dataset.f]=i.value.trim()});
const accounts=[...document.querySelectorAll('.acc')].map(d=>({name:d.querySelector('.an').value.trim(),ollama_key:d.querySelector('.ak').value.trim()})).filter(a=>a.name).map(a=>a.ollama_key?a:{name:a.name});
return{id:$('pid').value.trim()||'v1',log_share:$('ls').checked,overwrite:$('ow').checked,forceAccount:$('force').checked,keys,accounts,account:$('def').value}}
async function build(){const t=['apk','web','ipa'].filter(x=>$('t_'+x).checked);if(!t.length)return alert('Escolha ao menos um destino.');$('go').disabled=true;$('log').textContent='';$('res').textContent='';
if(!await pywebview.api.build(collect(),t,$('name').value))return;let n=0;const iv=setInterval(async()=>{const r=await pywebview.api.poll(n);n=r.n;if(r.lines.length){const l=$('log');l.textContent+=r.lines.join('\n')+'\n';l.scrollTop=l.scrollHeight;
const ok=r.lines.filter(x=>x.startsWith('pronto:'));if(ok.length)$('res').textContent+=ok.join('\n')+'\n'}if(!r.running){clearInterval(iv);$('go').disabled=false}},700)}
window.addEventListener('pywebviewready',async()=>{const d=await pywebview.api.init();FIELDS=d.fields;const p=d.preset,k=p.keys||{};
$('keys').innerHTML=FIELDS.map(([f,l])=>row(f,l,k[f])).join('');(p.accounts||[]).forEach(a=>addAcc(a.name,a.ollama_key));if(!(p.accounts||[]).length)addAcc();
$('pid').value=p.id||'v1';$('ow').checked=!!p.overwrite;$('force').checked=!!p.forceAccount;$('ls').checked=!!p.log_share;defs(p.account||'')});
</script></html>"""

if __name__ == "__main__":
    webview.create_window("Montador do Lume", html=HTML, js_api=Api(), width=1000, height=820, min_size=(720, 600))
    webview.start()
