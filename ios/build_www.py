"""Monta ios/www (a pagina do app) e o icone a partir do index.html, icons/ e fonts/ da raiz.
Uso: python ios/build_www.py [--out PASTA] [--no-icon]   (depois: cd ios && xcodegen generate)
Escreve tambem version.json (quando foi montado) e manifest.json (lista de arquivos): o app compara e se atualiza sozinho."""
import json, os, re, shutil, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
ARGS = sys.argv[1:]
ANDROID = "--android" in ARGS   # mesma pagina e mesmo backend, so troca as palavras "iPhone" e marca o ambiente
DEF = os.path.join(ROOT, "mobile", "www") if ANDROID else os.path.join(HERE, "www")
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
mark = '<script>window.__LUME_ANDROID=1;window.__LUME_NATIVE=2;</script>' if ANDROID else ''
native = '<script src="android-native.js"></script>' if ANDROID else ''   # botao voltar, salvar arquivo (Capacitor)
inject = mark + '<script src="libs/providers.js"></script><script src="backend-data.js"></script><script src="lume-backend.js"></script>' + native   # o registro de provedores vem antes do backend
assert html.count("<head>") == 1, "esperava uma tag <head>"
html = html.replace("<head>", "<head>" + inject, 1)                  # antes de qualquer script da pagina: o fetch ja nasce trocado
open(os.path.join(WWW, "index.html"), "w", encoding="utf-8").write(html)
for f in ("backend-data.js", "lume-backend.js") + (("android-native.js",) if ANDROID else ()): shutil.copy2(os.path.join(HERE, f), WWW)
for d in ("icons", "fonts", "libs", "sounds"):
    src = os.path.join(ROOT, d); dst = os.path.join(WWW, d)
    if not os.path.isdir(src): continue   # sounds/ so existe se voce colocou os sons la
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns("originals", "*.ico"))

# versao e lista de arquivos (o app compara "built" com a que ele tem)
built = int(time.time()); version = (os.environ.get("GITHUB_SHA") or "local")[:7]
json.dump({"built": built, "version": version}, open(os.path.join(WWW, "version.json"), "w"))
files = sorted(os.path.relpath(os.path.join(r, f), WWW).replace(os.sep, "/") for r, _, fs in os.walk(WWW) for f in fs if f != "manifest.json")
json.dump({"built": built, "version": version, "min_native": 1, "files": [{"p": p, "s": os.path.getsize(os.path.join(WWW, p))} for p in files]}, open(os.path.join(WWW, "manifest.json"), "w"))

# icone do app (1024x1024, sem transparencia)
try:
    if "--no-icon" in ARGS or ANDROID: raise RuntimeError("--no-icon")
    from PIL import Image
    png = os.path.join(ROOT, "icons", "lume-mobile.png")   # ja e quadrada e opaca (o iOS arredonda os cantos sozinho)
    cat = os.path.join(HERE, "Lume", "Assets.xcassets"); app = os.path.join(cat, "AppIcon.appiconset"); os.makedirs(app, exist_ok=True)
    Image.open(png).convert("RGB").resize((1024, 1024), Image.LANCZOS).save(os.path.join(app, "icon-1024.png"))
    json.dump({"images": [{"filename": "icon-1024.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}], "info": {"author": "xcode", "version": 1}}, open(os.path.join(app, "Contents.json"), "w"), indent=1)
    json.dump({"info": {"author": "xcode", "version": 1}}, open(os.path.join(cat, "Contents.json"), "w"), indent=1)
except Exception as e:
    print("sem icone:", e, file=sys.stderr)
print("ok: ios/www pronto,", sum(len(f) for _, _, f in os.walk(WWW)), "arquivos")
