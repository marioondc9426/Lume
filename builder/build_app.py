"""Montador de app do Lume com chaves e contas ja dentro (.apk, .ipa ou site).
Uso:  python builder/build_app.py --preset builder/preset.json --apk [--web] [--ipa] [--name MeuLume]
      python builder/build_app.py --init          (cria builder/preset.json de exemplo)
O preset.json NUNCA entra no git (veja .gitignore) e o que sai em builds/ tem segredos: nao publique."""
import argparse, glob, json, os, shutil, subprocess, sys, secrets, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
BUILDS = os.path.join(ROOT, "builds")
WIN = os.name == "nt"


def run(cmd, cwd=None, env=None, check=True):
    print(">", " ".join(cmd) if isinstance(cmd, list) else cmd, flush=True)
    r = subprocess.run(cmd, cwd=cwd, env=env)
    if check and r.returncode: sys.exit(f"falhou ({r.returncode}): {cmd}")
    return r


def tailscale_url(port=8787):
    """Endereco do servidor de feedback deste PC pela rede Tailscale (http://100.x.y.z:8799). O trafego ja vai cifrado pelo Tailscale."""
    exe = shutil.which("tailscale") or next((p for p in (r"C:\Program Files\Tailscale\tailscale.exe",) if os.path.isfile(p)), None)
    if not exe: sys.exit("nao achei o tailscale instalado")
    r = subprocess.run([exe, "ip", "-4"], capture_output=True, text=True); ip = (r.stdout or "").strip().splitlines()[:1]
    if r.returncode or not ip: sys.exit("o Tailscale nao esta conectado neste PC (abra o Tailscale e entre na sua conta): " + (r.stderr or r.stdout).strip()[:120])
    return f"http://{ip[0]}:{port}"


def load_preset(path):
    if not os.path.isfile(path): sys.exit(f"nao achei {path}. Rode: python builder/build_app.py --init")
    p = json.load(open(path, encoding="utf-8"))
    if not isinstance(p, dict): sys.exit("o preset precisa ser um objeto JSON")
    p.pop("_comentario", None)
    p["keys"] = {k: v.strip() for k, v in (p.get("keys") or {}).items() if isinstance(v, str) and v.strip()}
    if p["keys"].get("feedback_url", "").lower() == "tailscale": p["keys"]["feedback_url"] = tailscale_url(); print("servidor de erros:", p["keys"]["feedback_url"])
    return p


def android_env():
    home = os.environ.get("LUME_ANDROID_HOME") or os.path.join(os.path.expanduser("~"), "lume-android")
    env = dict(os.environ)
    jdk = glob.glob(os.path.join(home, "jdk17", "jdk-*"))
    if jdk: env["JAVA_HOME"] = jdk[0]
    if os.path.isdir(os.path.join(home, "sdk")): env["ANDROID_HOME"] = env["ANDROID_SDK_ROOT"] = os.path.join(home, "sdk")
    gr = glob.glob(os.path.join(home, "gradle", "gradle-*", "bin", "gradle" + (".bat" if WIN else "")))
    if not env.get("JAVA_HOME") or not env.get("ANDROID_HOME"):
        sys.exit("faltam JDK 17 e Android SDK. Instale-os ou aponte LUME_ANDROID_HOME para uma pasta com jdk17/, sdk/ e gradle/ (veja mobile/README.md)")
    return env, (gr[0] if gr else "gradle")


def build_apk(preset_path, name):
    env, gradle = android_env(); mob = os.path.join(ROOT, "mobile"); npx = "npx.cmd" if WIN else "npx"
    run([sys.executable, os.path.join(ROOT, "ios", "build_www.py"), "--android", "--preset", preset_path], cwd=ROOT)
    if not os.path.isdir(os.path.join(mob, "node_modules")): run(["npm.cmd" if WIN else "npm", "install", "--no-audit", "--no-fund"], cwd=mob, env=env)
    run([npx, "cap", "sync", "android"], cwd=mob, env=env)
    run([sys.executable, "patch_android.py"], cwd=mob, env=env)
    run([gradle, "--no-daemon", "-q", "assembleRelease"], cwd=os.path.join(mob, "android"), env=env)
    apk = os.path.join(mob, "android", "app", "build", "outputs", "apk", "release", "app-release.apk")
    if not os.path.isfile(apk): sys.exit("o gradle terminou mas nao achei o .apk")
    os.makedirs(BUILDS, exist_ok=True); dst = os.path.join(BUILDS, name + ".apk"); shutil.copy2(apk, dst)
    for d in (os.path.join(mob, "www"), os.path.join(mob, "android", "app", "src", "main", "assets", "public")):
        shutil.rmtree(d, ignore_errors=True)   # nao deixa as chaves soltas nas pastas de trabalho
    return dst


def build_web(preset_path, name):
    out = os.path.join(BUILDS, name + "-site"); os.makedirs(BUILDS, exist_ok=True)
    run([sys.executable, os.path.join(ROOT, "ios", "build_www.py"), "--web", "--preset", preset_path, "--out", out], cwd=ROOT)
    return out


def build_ipa(preset_path, name):
    """O .ipa so compila no macOS: manda o preset (como secret) para o GitHub Actions, espera, baixa o resultado CIFRADO e decifra aqui.
    Precisa do 'gh' logado e do workflow 'build-custom.yml' ja enviado ao GitHub."""
    gh = shutil.which("gh") or sys.exit("precisa do GitHub CLI (gh) logado: https://cli.github.com")
    ssl = shutil.which("openssl") or next((p for p in (r"C:\Program Files\Git\usr\bin\openssl.exe", r"C:\Program Files (x86)\Git\usr\bin\openssl.exe") if os.path.isfile(p)), None) \
        or sys.exit("precisa do openssl (vem com o Git for Windows)")
    if run([gh, "workflow", "view", "build-custom.yml"], check=False).returncode: sys.exit("o workflow build-custom.yml ainda nao esta no GitHub: faca o push dele primeiro")
    pw = secrets.token_urlsafe(32)
    print("aviso: o preset vai para os 'secrets' do repositorio (LUME_PRESET) e o resultado volta cifrado; os secrets sao apagados no fim.")
    subprocess.run([gh, "secret", "set", "LUME_PRESET"], input=open(preset_path, "rb").read(), check=True)
    subprocess.run([gh, "secret", "set", "LUME_PASS"], input=pw.encode(), check=True)
    try:
        run([gh, "workflow", "run", "build-custom.yml", "-f", "platform=ios"]); time.sleep(8); rid = ""
        for _ in range(10):
            out = subprocess.run([gh, "run", "list", "--workflow", "build-custom.yml", "--limit", "1", "--json", "databaseId"], capture_output=True, text=True).stdout
            try: rid = str(json.loads(out)[0]["databaseId"])
            except Exception: rid = ""
            if rid: break
            time.sleep(4)
        if not rid: sys.exit("nao achei a execucao no GitHub (aba Actions)")
        run([gh, "run", "watch", rid, "--exit-status"])
        tmp = os.path.join(BUILDS, "_dl"); shutil.rmtree(tmp, ignore_errors=True); run([gh, "run", "download", rid, "-n", "lume-ipa", "-D", tmp])
        os.makedirs(BUILDS, exist_ok=True); dst = os.path.join(BUILDS, name + "-unsigned.ipa")
        run([ssl, "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-in", os.path.join(tmp, "app.enc"), "-out", dst, "-pass", "pass:" + pw]); shutil.rmtree(tmp, ignore_errors=True)
        return dst
    finally:
        for sec in ("LUME_PRESET", "LUME_PASS"): subprocess.run([gh, "secret", "delete", sec], capture_output=True)   # nao deixa chave parada no repositorio


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--preset", default=os.path.join(HERE, "preset.json")); ap.add_argument("--name", default="Lume")
    ap.add_argument("--apk", action="store_true"); ap.add_argument("--web", action="store_true"); ap.add_argument("--ipa", action="store_true")
    ap.add_argument("--init", action="store_true")
    a = ap.parse_args()
    if a.init:
        dst = os.path.join(HERE, "preset.json")
        if os.path.exists(dst): sys.exit("builder/preset.json ja existe (nao sobrescrevi)")
        shutil.copy2(os.path.join(HERE, "preset.example.json"), dst); return print("criei", dst, "- preencha e rode de novo com --apk / --web / --ipa")
    if not (a.apk or a.web or a.ipa): ap.error("escolha --apk, --web e/ou --ipa")
    p = load_preset(a.preset); print(f"preset: {len(p['keys'])} chaves, {len(p.get('accounts') or [])} contas, conta padrao: {p.get('account') or '(nenhuma)'}")
    tmp = os.path.join(HERE, "_preset.clean.json"); json.dump(p, open(tmp, "w", encoding="utf-8"), ensure_ascii=False)   # sem campos vazios nem _comentario
    try:
        for flag, fn in ((a.apk, build_apk), (a.web, build_web), (a.ipa, build_ipa)):
            if flag: print("pronto:", fn(tmp, a.name))
    finally:
        try: os.remove(tmp)
        except OSError: pass
    print("\nLEMBRETE: o que saiu em builds/ tem suas chaves dentro. Nao publique nem mande a estranhos.")


if __name__ == "__main__": main()
