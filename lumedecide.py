"""Perguntas de sim/nao e de escolha para o D3 da Pollinations (modelo de decisao gratis): usado para avisar de comando perigoso
e para o Lume Auto entender o pedido. O servico avisa que o que e enviado pode ser guardado para treino, entao segredos sao apagados antes."""
import json
import re
import urllib.request

URL = "https://gen.pollinations.ai/alpha/decisions"
MODEL = "vllm-sr/d3"
SECRETS = [(re.compile(r"\b(?:sk|pk|ag|ghp|gho|hf|xoxb)[_-][A-Za-z0-9_\-]{8,}"), "[chave]"),
           (re.compile(r"(?i)\b(authorization:\s*(?:bearer|basic)\s+)\S+"), r"\1[chave]"),
           (re.compile(r"(?i)((?:password|passwd|senha|secret|token|api[_-]?key)[\"']?\s*[=:]\s*[\"']?)[^\s\"'&;]+"), r"\1[oculto]"),
           (re.compile(r"(?i)((?:--password|--token|-p)\s+)\S{6,}"), r"\1[oculto]"),
           (re.compile(r"(://[^/\s:@]+:)[^@\s/]+@"), r"\1[oculto]@"),
           (re.compile(r"\b[A-Za-z0-9+/_\-]{40,}={0,2}\b"), "[longo]")]
CATS = {"codigo": "Programming, scripts, bugs, commands", "raciocinio": "Math, logic, puzzles", "criativo": "Creative writing, ideas", "traducao": "Translation", "rapido": "Short greeting or simple question", "geral": "Anything else"}


def redact(text):
    for rx, to in SECRETS: text = rx.sub(to, text)
    return text


def ask(key, state, questions, timeout=8):
    body = json.dumps({"model": MODEL, "state": redact(str(state))[:6000], "questions": questions}).encode()
    req = urllib.request.Request(URL, data=body, headers={"Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": "lume-app"})
    with urllib.request.urlopen(req, timeout=timeout) as r: data = json.load(r)
    answers = data.get("answers") if isinstance(data, dict) else None
    return answers if isinstance(answers, dict) else {}


def danger(key, command):
    """Chance (0..1) de o comando causar estrago; None se nao deu para saber."""
    try:
        a = ask(key, command, {"danger": {"type": "noul", "instructions": "Could running this command delete or overwrite files, damage the system, leak private data, or run untrusted code from the internet?"}})
        v = a["danger"]["noul"]
        return max(0.0, min(1.0, float(v)))
    except (OSError, ValueError, KeyError, TypeError):
        return None


def judge(key, text):
    """{cat, hard} do pedido, ou {} se o D3 nao respondeu (o Lume Auto usa as proprias regras)."""
    try:
        a = ask(key, text, {"cat": {"type": "choice", "instructions": "What kind of request is this?", "criteria": CATS},
                            "hard": {"type": "noul", "instructions": "Does answering this well require a strong, expensive model with careful reasoning?"}}, timeout=5)
        out = {}
        if a.get("cat", {}).get("choice") in CATS: out["cat"] = a["cat"]["choice"]
        if isinstance(a.get("hard", {}).get("noul"), (int, float)): out["hard"] = float(a["hard"]["noul"]) >= 0.5
        return out
    except (OSError, ValueError, TypeError, AttributeError):
        return {}
