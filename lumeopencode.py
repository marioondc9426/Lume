"""Continuar no Lume uma conversa do OpenCode. So LE o banco dele (opencode.db), e so as tabelas de conversa: nunca contas, chaves ou logins."""
import json
import os
import pathlib
import sqlite3

MAX_TEXT, MAX_OUT, MAX_MESSAGES = 60000, 1500, 600


def default_path():
    base = os.environ.get("XDG_DATA_HOME") or os.path.join(os.path.expanduser("~"), ".local", "share")
    return os.path.join(base, "opencode", "opencode.db")


def _open(path):
    path = os.path.abspath(os.path.expanduser(str(path or "").strip().strip('"') or default_path()))
    if not path.lower().endswith(".db") or not os.path.isfile(path): raise ValueError("Nao achei o banco do OpenCode (opencode.db) em " + path)
    con = sqlite3.connect(pathlib.Path(path).as_uri() + "?mode=ro", uri=True, timeout=5)
    return con, path


def _tables(con):
    return {r[0] for r in con.execute("select name from sqlite_master where type='table'")}


def _json(text):
    try:
        v = json.loads(text)
        return v if isinstance(v, dict) else {}
    except (TypeError, ValueError):
        return {}


def _layouts(con):
    """(tabela das sessoes, tabela das mensagens, tabela das partes, formato novo?) para cada formato presente."""
    t = _tables(con); out = []
    if {"session_v2", "session_message"} <= t: out.append(("session_v2", "session_message", "session_part" if "session_part" in t else None, True))
    if {"session", "message", "part"} <= t: out.append(("session", "message", "part", False))
    return out


def list_sessions(path=None):
    con, path = _open(path)
    try:
        out, seen = [], set()
        for sess, msg, _part, new in _layouts(con):
            q = f"select s.id, s.title, s.directory, s.time_updated, (select count(*) from {msg} m where m.session_id = s.id) from {sess} s where s.parent_id is null order by s.time_updated desc limit 200"
            for sid, title, directory, updated, n in con.execute(q):
                if sid in seen or not n: continue
                seen.add(sid); out.append({"id": sid, "title": str(title or sid)[:200], "directory": str(directory or ""), "updated": (updated or 0) / 1000, "count": n})
        out.sort(key=lambda s: -s["updated"])
        return {"path": path, "sessions": out}
    except sqlite3.Error as e:
        raise ValueError("Nao consegui ler o banco do OpenCode: " + str(e)[:120])
    finally:
        con.close()


def _tool(part):
    """Uma chamada de ferramenta do OpenCode, escrita do jeito que o Lume mostra (com o resultado encurtado)."""
    state = part.get("state") or {}; name = "".join(c for c in str(part.get("name") or part.get("tool") or "tool") if c.isalnum() or c in "_.-")[:60] or "tool"
    args = state.get("input") if isinstance(state.get("input"), dict) else {}
    out = state.get("output")
    if out is None: out = "\n".join(str(c.get("text") or "") for c in state.get("content") or [] if isinstance(c, dict))
    if not out and state.get("error"): out = json.dumps(state["error"], ensure_ascii=False)
    call = "$$[TOOL: %s] %s$$" % (name, json.dumps({k: (v[:400] if isinstance(v, str) else v) for k, v in args.items()}, ensure_ascii=False).replace("$$", "$ $"))
    out = str(out or "")[:MAX_OUT].replace("[/resultado]", "[/ resultado]").replace("$$", "$ $")
    return call + (f"\n\n[resultado de {name}]\n{out}\n[/resultado]" if out.strip() else "")


def load_session(session_id, path=None, full=False):
    """{title, directory, messages, compacted}. Sem full, comeca no ultimo resumo (compactacao) do OpenCode: gasta bem menos para continuar."""
    con, _ = _open(path)
    try:
        for sess, msg, part_table, new in _layouts(con):
            row = con.execute(f"select title, directory from {sess} where id = ?", (session_id,)).fetchone()
            if not row: continue
            order = "seq" if new else "time_created, id"
            rows = con.execute(f"select id, {'type' if new else chr(39) + chr(39)}, data from {msg} where session_id = ? order by {order}", (session_id,)).fetchall()
            if not rows: continue
            parts = {}
            if part_table:
                porder = "ordinal" if new else "time_created, id"
                for mid, data in con.execute(f"select message_id, data from {part_table} where session_id = ? order by {porder}", (session_id,)):
                    parts.setdefault(mid, []).append(_json(data))
            messages, compacted = [], False
            for index, (mid, kind, data) in enumerate(rows):
                d = _json(data); kind = kind or d.get("role")
                if kind == "compaction":
                    if not full and str(d.get("summary") or "").strip(): messages = [{"role": "summary", "content": str(d["summary"])[:MAX_TEXT], "count": index}]; compacted = True
                    continue
                if kind not in ("user", "assistant"): continue
                mine = parts.get(mid) or [c for c in d.get("content") or [] if isinstance(c, dict)]
                bits = []
                if kind == "user" and d.get("text"): bits.append(str(d["text"]))
                for p in mine:
                    if p.get("type") == "text" and p.get("text") and not p.get("synthetic"): bits.append(str(p["text"]))
                    elif p.get("type") == "tool": bits.append(_tool(p))
                files = [str(f.get("name") or "arquivo") for f in d.get("files") or [] if isinstance(f, dict)]
                if files: bits.append("(anexos no OpenCode: " + ", ".join(files)[:300] + ")")
                text = "\n\n".join(bits).strip()[:MAX_TEXT]
                if not text: continue
                role = "user" if kind == "user" else "ai"
                if role == "ai" and messages and messages[-1]["role"] == "ai": messages[-1]["content"] = (messages[-1]["content"] + "\n\n" + text)[:MAX_TEXT * 2]   # passos seguidos viram uma resposta
                else: messages.append({"role": role, "content": text})
            return {"title": str(row[0] or "OpenCode")[:80], "directory": str(row[1] or ""), "messages": messages[-MAX_MESSAGES:], "compacted": compacted}
        raise ValueError("Essa sessao nao existe nesse banco.")
    except sqlite3.Error as e:
        raise ValueError("Nao consegui ler o banco do OpenCode: " + str(e)[:120])
    finally:
        con.close()
