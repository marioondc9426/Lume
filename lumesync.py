"""Sincronizacao de conversas entre o PC (servidor) e os celulares.

Modelo: cada conversa tem uma revisao (rev) no servidor. O celular manda so o que mudou, dizendo em qual rev da conversa ele se baseou;
o servidor devolve o que mudou desde a ultima rev que o celular viu. Se os dois lados mudaram a mesma conversa, nada se perde:
vale a do servidor e a do celular vira uma conversa nova ("conflito"). Apagar tambem sincroniza (lapide), mas nunca apaga uma conversa
que o outro lado mexeu depois.

Tudo aqui e puro (recebe e devolve dicionarios), sem rede nem arquivos, para dar para testar. O app.py cuida de ler/gravar os arquivos.
"""
import hashlib, json, time

MAX_CHATS_POR_PEDIDO = 500


def chat_hash(chat):
    return hashlib.sha1(json.dumps(chat, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()[:16]


def new_meta():
    return {"rev": 0, "chats": {}}


def refresh_meta(meta, history, now=None):
    """Poe em dia o registro de revisoes com o que esta no history.json (o PC pode ter mudado conversas sem passar pelo sync).
    Devolve True se algo mudou."""
    now = time.time() if now is None else now
    changed = False
    chats = meta.setdefault("chats", {})
    for cid, chat in history.items():
        h = chat_hash(chat)
        m = chats.get(cid)
        if m is None or m.get("del") or m.get("h") != h:
            meta["rev"] += 1
            chats[cid] = {"h": h, "rev": meta["rev"], "upd": now, "del": False}
            changed = True
    for cid, m in chats.items():
        if cid not in history and not m.get("del"):
            meta["rev"] += 1
            chats[cid] = {"h": "", "rev": meta["rev"], "upd": now, "del": True}
            changed = True
    return changed


def apply_sync(meta, history, req, now=None):
    """Aplica um pedido do celular. meta e history sao alterados no lugar.
    req: {"since": int, "client": str, "changes": {id: {"base": int, "chat": {...} | None}}}
    Devolve {"rev", "chats": {id: {"chat", "rev"}}, "deleted": [ids], "conflicts": [ids], "applied": n, "ack": {id: rev}}
    (ack: as conversas que o celular mandou e o servidor aceitou ou ja tinha, com a rev que ficou; fora do ack, o servidor nao aceitou)."""
    now = time.time() if now is None else now
    refresh_meta(meta, history, now)
    since = int(req.get("since") or 0)
    client = str(req.get("client") or "celular")[:30]
    changes = req.get("changes") if isinstance(req.get("changes"), dict) else {}
    conflicts, applied, ack = [], 0, {}
    for cid, ch in list(changes.items())[:MAX_CHATS_POR_PEDIDO]:
        if not isinstance(cid, str) or not cid or not isinstance(ch, dict):
            continue
        base = int(ch.get("base") or 0)
        chat = ch.get("chat")
        m = meta["chats"].get(cid)
        server_rev = m["rev"] if m else 0
        igual = bool(m) and not m.get("del") and isinstance(chat, dict) and m.get("h") == chat_hash(chat)
        if igual:
            ack[cid] = m["rev"]
            continue   # o servidor ja tem exatamente isso
        if chat is None:   # o celular apagou
            if m is None or m.get("del"):
                ack[cid] = server_rev
                continue
            if server_rev > base:
                conflicts.append(cid)   # o PC mexeu depois: a conversa fica (volta pro celular)
                continue
            history.pop(cid, None)
            meta["rev"] += 1
            meta["chats"][cid] = {"h": "", "rev": meta["rev"], "upd": now, "del": True}
            ack[cid] = meta["rev"]
            applied += 1
            continue
        if not isinstance(chat, dict):
            continue
        if m is None or server_rev <= base:
            history[cid] = chat   # nasceu no celular, ou so o celular mexeu desde a ultima vez
            meta["rev"] += 1
            meta["chats"][cid] = {"h": chat_hash(chat), "rev": meta["rev"], "upd": now, "del": False}
            ack[cid] = meta["rev"]
            applied += 1
        else:
            # os dois mexeram: fica a do servidor, a do celular vira uma conversa nova com outro id
            new_id = "%s~conflito-%s-%d" % (cid, client, int(now))
            copia = dict(chat)
            copia["title"] = (str(copia.get("title") or "Conversa") + " (conflito)")[:120]
            history[new_id] = copia
            meta["rev"] += 1
            meta["chats"][new_id] = {"h": chat_hash(copia), "rev": meta["rev"], "upd": now, "del": False}
            conflicts.append(cid)
            applied += 1
    out_chats, deleted = {}, []
    for cid, m in meta["chats"].items():
        if m["rev"] <= since and cid not in conflicts:   # num conflito o celular recebe de volta a versao do servidor, mesmo que ele ja a tenha visto
            continue
        if m.get("del"):
            deleted.append(cid)
        elif cid in history:
            out_chats[cid] = {"chat": history[cid], "rev": m["rev"]}
    return {"rev": meta["rev"], "chats": out_chats, "deleted": deleted, "conflicts": conflicts, "applied": applied, "ack": ack}


def prune_meta(meta, keep_days=60, now=None):
    """Esquece lapides antigas (o celular que ficou mais de keep_days sem sincronizar so perde o aviso de que a conversa foi apagada)."""
    now = time.time() if now is None else now
    for cid in [c for c, m in meta["chats"].items() if m.get("del") and now - m.get("upd", now) > keep_days * 86400]:
        del meta["chats"][cid]
