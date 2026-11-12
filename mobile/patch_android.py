"""Ajusta o projeto Android gerado pelo Capacitor (mobile/android): permissoes, assinatura, icone, splash escuro.
Pode rodar de novo a qualquer momento (idempotente). Uso: python mobile/patch_android.py"""
import os, re, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
A = os.path.join(HERE, "android", "app"); RES = os.path.join(A, "src", "main", "res")
def rw(p, f):
    t = open(p, encoding="utf-8").read(); n = f(t)
    if n != t: open(p, "w", encoding="utf-8", newline="\n").write(n)

# manifesto: microfone, sem backup, nome
def man(t):
    if "RECORD_AUDIO" not in t:
        t = t.replace('<uses-permission android:name="android.permission.INTERNET" />',
                      '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.RECORD_AUDIO" />\n    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />\n    <uses-feature android:name="android.hardware.microphone" android:required="false" />')
    return t.replace('android:allowBackup="true"', 'android:allowBackup="false"')
rw(os.path.join(A, "src", "main", "AndroidManifest.xml"), man)

# build.gradle: o .apk sai assinado com a chave de depuracao (instala direto) e com a versao do Lume
def gr(t):
    if "signingConfig signingConfigs.debug" not in t:
        t = t.replace("minifyEnabled false\n", "minifyEnabled false\n            signingConfig signingConfigs.debug\n", 1)
    t = re.sub(r'versionName "[^"]*"', 'versionName "4.0"', t)
    return t
rw(os.path.join(A, "build.gradle"), gr)

# splash: fundo escuro liso (sem a logo padrao do Capacitor)
def sty(t): return t.replace('<item name="android:background">@drawable/splash</item>', '<item name="android:background">#1B1B1F</item>\n        <item name="windowSplashScreenBackground">#1B1B1F</item>')
rw(os.path.join(RES, "values", "styles.xml"), sty)

# icone: o mesmo do app (icons/lume-mobile.png), sem o adaptativo (usa o PNG)
try:
    from PIL import Image
    src = Image.open(os.path.join(ROOT, "icons", "lume-mobile.png")).convert("RGBA")
    for name, px in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        d = os.path.join(RES, "mipmap-" + name)
        for f in ("ic_launcher.png", "ic_launcher_round.png"): src.resize((px, px), Image.LANCZOS).save(os.path.join(d, f))
        fg = os.path.join(d, "ic_launcher_foreground.png")
        if os.path.exists(fg): os.remove(fg)
    shutil.rmtree(os.path.join(RES, "mipmap-anydpi-v26"), ignore_errors=True)
    shutil.rmtree(os.path.join(RES, "drawable-v24"), ignore_errors=True)
except Exception as e:
    print("sem icone:", e)
print("ok: projeto Android ajustado")
