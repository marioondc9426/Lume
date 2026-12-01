"""Rodar "lume" por SSH: nao da para abrir a janela, entao segue direto no lume-cli. Nunca abre janela nem mexe na tela."""
import json
import os
import sys
import time

TEXTOS = {
    "pt": ("Não deu para abrir a janela do Lume: você está conectado por SSH.", "Continuando com o lume-cli em 3 segundos", "Rode lume-cli num terminal para usar o Lume daqui.", "Cancelado."),
    "en": ("Could not open the Lume window: you are connected over SSH.", "Continuing with lume-cli in 3 seconds", "Run lume-cli in a terminal to use Lume from here.", "Cancelled."),
}


def por_ssh(env=None):
    env = os.environ if env is None else env
    return bool(env.get("SSH_CONNECTION") or env.get("SSH_TTY") or env.get("SSH_CLIENT"))


def idioma():
    """O idioma escolhido no Lume (so o campo ui_lang do config.json); sem ele, o do sistema."""
    base = os.environ.get("LUME_DATA_DIR") or os.path.dirname(os.path.abspath(sys.executable if getattr(sys, "frozen", False) else __file__))
    try:
        with open(os.path.join(base, "config.json"), encoding="utf-8-sig") as f: lang = str(json.load(f).get("ui_lang") or "")
    except (OSError, ValueError, AttributeError):
        lang = ""
    lang = lang or os.environ.get("LC_ALL") or os.environ.get("LANG") or "pt"
    return "pt" if lang.lower().startswith("pt") else "en"


def continuar():
    titulo, seguindo, manual, cancelado = TEXTOS[idioma()]
    try: sys.stdout.reconfigure(errors="replace")
    except (AttributeError, ValueError): pass
    if not (sys.stdin and sys.stdin.isatty() and sys.stdout.isatty()):
        print(titulo); print(manual); sys.exit(1)
    try:
        for i in range(20):   # 3 segundos na mesma linha: os pontinhos giram rapido (. .. ...)
            print("\r" + seguindo + ("." * (i % 3 + 1)).ljust(3), end="", flush=True); time.sleep(0.15)
        print()
    except KeyboardInterrupt:
        print("\n" + cancelado); sys.exit(130)
    import lume_cli
    lume_cli.main()
    sys.exit(0)


if __name__ == "__main__": continuar()
