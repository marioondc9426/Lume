"""Monta ios/www (a pagina do app) e o icone a partir do index.html, icons/ e fonts/ da raiz.
Uso: python ios/build_www.py [--android | --web] [--out PASTA] [--no-icon] [--preset arquivo.json]   (depois: cd ios && xcodegen generate)
Escreve tambem version.json (quando foi montado) e manifest.json (lista de arquivos): o app compara e se atualiza sozinho."""
import json, os, re, shutil, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
ARGS = sys.argv[1:]
ANDROID = "--android" in ARGS   # mesma pagina e mesmo backend, so troca as palavras "iPhone" e marca o ambiente
WEB = "--web" in ARGS   # versao 100% web (site estatico + PWA): a mesma pagina com o backend dentro dela, sem app e sem servidor
DEF = os.path.join(ROOT, "mobile", "www") if ANDROID else os.path.join(ROOT, "web") if WEB else os.path.join(HERE, "www")
WWW = os.path.abspath(ARGS[ARGS.index("--out") + 1]) if "--out" in ARGS else DEF
shutil.rmtree(WWW, ignore_errors=True); os.makedirs(WWW)

html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
html = html.replace("url(/fonts/", "url(fonts/")                      # arquivo local: sem "/" na frente
assert "url(/fonts/" not in html
for a, b in (("<b>Modelos locais e na nuvem</b><span>Rode no seu PC com o Ollama ou use modelos da nuvem quando precisar.</span>", "<b>Modelos na nuvem</b><span>Converse com modelos da nuvem direto no iPhone, sem PC ligado. Se quiser, conecte ao Ollama do seu PC.</span>"),
             ("<span>A IA pesquisa na web, lê PDFs e textos e entende imagens.</span>", "<span>A IA pesquisa na web, lê arquivos de texto e entende imagens.</span>")):
    assert a in html, a[:40]; html = html.replace(a, b, 1)
html = html.replace("Digite... (Shift+Enter quebra a linha, / para comandos)", "Digite sua mensagem...").replace("Type... (Shift+Enter for a new line, / for commands)", "Type a message...")   # no iPhone nao ha Shift+Enter
if ANDROID:
    for a, b in (("Converse com modelos da nuvem direto no iPhone", "Converse com modelos da nuvem direto no celular"),):
        html = html.replace(a, b, 1)
    html = html.replace("Para salvar arquivos no iPhone, instale o .ipa mais recente do Lume.", "Para salvar arquivos, atualize o app do Lume.")
    html = html.replace("Chat with cloud models right on your iPhone", "Chat with cloud models right on your phone")
if WEB:
    html = html.replace("Converse com modelos da nuvem direto no iPhone, sem PC ligado. Se quiser, conecte ao Ollama do seu PC.", "Converse com modelos da nuvem direto no navegador, sem instalar nada. Suas conversas e chaves ficam só neste navegador.")
    html = html.replace("Para salvar arquivos no iPhone, instale o .ipa mais recente do Lume.", "Não consegui salvar o arquivo neste navegador.")
    html = html.replace("Chat with cloud models right on your iPhone, no PC needed. Optionally connect to the Ollama on your PC.", "Chat with cloud models right in your browser, nothing to install. Your chats and keys stay in this browser only.")
    html = html.replace("<head>", '<head><link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="#1b1b1f"><link rel="apple-touch-icon" href="pwa-192.png"><script>if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });</script>', 1)
built = int(time.time())
mark = '<script>window.__LUME_ANDROID=1;window.__LUME_NATIVE=2;</script>' if ANDROID else ''
if WEB: mark += '<script>window.__LUME_WEB=1;window.__LUME_BUILT=%d;</script>' % built   # o atualizador compara com o version.json publicado
PRESET = ARGS[ARGS.index("--preset") + 1] if "--preset" in ARGS else ""   # chaves e contas ja dentro do app (veja tools/build_app.py): o resultado tem SEGREDOS, nao publique
if PRESET:
    _p = json.load(open(PRESET, encoding="utf-8")); assert isinstance(_p, dict), "o preset precisa ser um objeto JSON"
    mark += '<script>window.__LUME_PRESET=' + json.dumps(_p, ensure_ascii=False).replace("</", "<\\/") + ';</script>'
    print("preset aplicado:", len(_p.get("keys") or {}), "chaves,", len(_p.get("accounts") or []), "contas  (este build tem segredos: nao publique)", file=sys.stderr)
native = '<script src="android-native.js"></script>' if ANDROID else ''
if WEB: native = '<script>(function () { var h = document.documentElement; h.classList.add("lume-web"); window.__LUME_WEB = 1; function f() { h.classList.toggle("is-ios", innerWidth <= 760); } f(); addEventListener("resize", f); })();</script>'   # site: no celular vale o layout do app (is-ios); em tela larga, o do PC   # botao voltar, salvar arquivo (Capacitor)
inject = mark + '<script src="libs/providers.js"></script><script src="backend-data.js"></script><script src="lume-backend.js"></script>' + native   # o registro de provedores vem antes do backend
assert html.count("<head>") == 1, "esperava uma tag <head>"
html = html.replace("<head>", "<head>" + inject, 1)                  # antes de qualquer script da pagina: o fetch ja nasce trocado
open(os.path.join(WWW, "index.html"), "w", encoding="utf-8").write(html)
for f in ("backend-data.js", "lume-backend.js") + (("android-native.js",) if ANDROID else ()): shutil.copy2(os.path.join(HERE, f), WWW)
for d in ("icons", "fonts", "libs", "sounds"):
    src = os.path.join(ROOT, d); dst = os.path.join(WWW, d)
    if not os.path.isdir(src): continue   # sounds/ so existe se voce colocou os sons la
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns("originals", "*.ico"))

if WEB:   # PWA: instalavel, abre offline (a rede ganha; o cache so cobre a falta dela)
    json.dump({"name": "Lume", "short_name": "Lume", "description": "Chat de IA, voz e imagens direto no navegador", "start_url": ".", "scope": ".", "display": "standalone", "background_color": "#1b1b1f", "theme_color": "#1b1b1f", "lang": "pt-BR",
               "icons": [{"src": "pwa-192.png", "sizes": "192x192", "type": "image/png"}, {"src": "pwa-512.png", "sizes": "512x512", "type": "image/png"}, {"src": "pwa-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}, open(os.path.join(WWW, "manifest.webmanifest"), "w"))
    open(os.path.join(WWW, "sw.js"), "w", encoding="utf-8").write("""const C = 'lume-web-%d';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
    const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;   // so os arquivos do proprio site; as APIs dos provedores nunca passam por aqui
    e.respondWith(fetch(r.url, { cache: 'no-cache' }).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; }).catch(() => caches.match(r)));
});
""" % built)
    try:
        from PIL import Image
        for n in (192, 512): Image.open(os.path.join(ROOT, "icons", "lume-mobile.png")).convert("RGB").resize((n, n), Image.LANCZOS).save(os.path.join(WWW, "pwa-%d.png" % n))
    except Exception as e: print("sem icones do PWA:", e, file=sys.stderr)

# versao e lista de arquivos (o app compara "built" com a que ele tem)
version = (os.environ.get("GITHUB_SHA") or "local")[:7]
json.dump({"built": built, "version": version}, open(os.path.join(WWW, "version.json"), "w"))
files = sorted(os.path.relpath(os.path.join(r, f), WWW).replace(os.sep, "/") for r, _, fs in os.walk(WWW) for f in fs if f != "manifest.json")
json.dump({"built": built, "version": version, "min_native": 1, "files": [{"p": p, "s": os.path.getsize(os.path.join(WWW, p))} for p in files]}, open(os.path.join(WWW, "manifest.json"), "w"))

# icone do app (1024x1024, sem transparencia)
try:
    if "--no-icon" in ARGS or ANDROID or WEB: raise RuntimeError("--no-icon")
    from PIL import Image
    png = os.path.join(ROOT, "icons", "lume-mobile.png")   # ja e quadrada e opaca (o iOS arredonda os cantos sozinho)
    cat = os.path.join(HERE, "Lume", "Assets.xcassets"); app = os.path.join(cat, "AppIcon.appiconset"); os.makedirs(app, exist_ok=True)
    Image.open(png).convert("RGB").resize((1024, 1024), Image.LANCZOS).save(os.path.join(app, "icon-1024.png"))
    json.dump({"images": [{"filename": "icon-1024.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}], "info": {"author": "xcode", "version": 1}}, open(os.path.join(app, "Contents.json"), "w"), indent=1)
    json.dump({"info": {"author": "xcode", "version": 1}}, open(os.path.join(cat, "Contents.json"), "w"), indent=1)
except Exception as e:
    print("sem icone:", e, file=sys.stderr)
print("ok: ios/www pronto,", sum(len(f) for _, _, f in os.walk(WWW)), "arquivos")
