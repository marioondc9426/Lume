import os, sys, unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import lumesync as S


def chat(titulo, *msgs):
    return {"title": titulo, "messages": [{"role": "user" if i % 2 == 0 else "assistant", "content": m} for i, m in enumerate(msgs)], "tab": "chat"}


class Celular:
    """Imita o lado do celular: guarda as conversas, a ultima rev vista e a rev base de cada conversa."""
    def __init__(self, nome):
        self.nome, self.hist, self.since, self.base, self.hash = nome, {}, 0, {}, {}

    def pedido(self):
        ch = {}
        for cid, c in self.hist.items():
            if self.hash.get(cid) != S.chat_hash(c):
                ch[cid] = {"base": self.base.get(cid, 0), "chat": c}
        for cid in list(self.hash):
            if cid not in self.hist:
                ch[cid] = {"base": self.base.get(cid, 0), "chat": None}
        return {"since": self.since, "client": self.nome, "changes": ch}

    def sincroniza(self, meta, hist_servidor):
        ped = self.pedido()
        r = S.apply_sync(meta, hist_servidor, ped)
        for cid, rev in r["ack"].items():   # o servidor aceitou (ou ja tinha) o que o celular mandou
            if ped["changes"][cid]["chat"] is None:
                self.hash.pop(cid, None); self.base.pop(cid, None)
            else:
                self.base[cid] = rev; self.hash[cid] = S.chat_hash(ped["changes"][cid]["chat"])
        for cid, x in r["chats"].items():
            self.hist[cid] = x["chat"]; self.base[cid] = x["rev"]; self.hash[cid] = S.chat_hash(x["chat"])
        for cid in r["deleted"]:
            self.hist.pop(cid, None); self.base.pop(cid, None); self.hash.pop(cid, None)
        self.since = r["rev"]
        return r


class Sync(unittest.TestCase):
    def setUp(self):
        self.meta, self.srv = S.new_meta(), {}

    def test_conversa_nova_do_celular_chega_no_servidor_e_no_outro_celular(self):
        a, b = Celular("a"), Celular("b")
        a.hist["c1"] = chat("oi", "oi", "ola")
        a.sincroniza(self.meta, self.srv)
        self.assertEqual(self.srv["c1"]["title"], "oi")
        b.sincroniza(self.meta, self.srv)
        self.assertEqual(b.hist["c1"]["messages"][1]["content"], "ola")

    def test_conversa_nova_do_pc_chega_no_celular(self):
        a = Celular("a")
        self.srv["pc1"] = chat("feita no pc", "x")
        a.sincroniza(self.meta, self.srv)
        self.assertIn("pc1", a.hist)

    def test_edicao_do_celular_substitui_a_do_servidor_quando_so_ele_mexeu(self):
        a = Celular("a"); a.hist["c1"] = chat("t", "1"); a.sincroniza(self.meta, self.srv)
        a.hist["c1"] = chat("t", "1", "2", "3"); a.sincroniza(self.meta, self.srv)
        self.assertEqual(len(self.srv["c1"]["messages"]), 3)

    def test_encurtar_conversa_tambem_sincroniza(self):
        a = Celular("a"); a.hist["c1"] = chat("t", "1", "2", "3"); a.sincroniza(self.meta, self.srv)
        a.hist["c1"] = chat("t", "1"); a.sincroniza(self.meta, self.srv)
        self.assertEqual(len(self.srv["c1"]["messages"]), 1)

    def test_apagar_no_celular_apaga_no_servidor_e_no_outro(self):
        a, b = Celular("a"), Celular("b")
        a.hist["c1"] = chat("t", "1"); a.sincroniza(self.meta, self.srv); b.sincroniza(self.meta, self.srv)
        del a.hist["c1"]; a.sincroniza(self.meta, self.srv)
        self.assertNotIn("c1", self.srv)
        b.sincroniza(self.meta, self.srv)
        self.assertNotIn("c1", b.hist)

    def test_apagar_no_pc_apaga_no_celular(self):
        a = Celular("a"); a.hist["c1"] = chat("t", "1"); a.sincroniza(self.meta, self.srv)
        del self.srv["c1"]
        a.sincroniza(self.meta, self.srv)
        self.assertNotIn("c1", a.hist)

    def test_conflito_nao_perde_nada(self):
        a, b = Celular("a"), Celular("b")
        a.hist["c1"] = chat("t", "1"); a.sincroniza(self.meta, self.srv); b.sincroniza(self.meta, self.srv)
        a.hist["c1"] = chat("t", "1", "do a"); a.sincroniza(self.meta, self.srv)
        b.hist["c1"] = chat("t", "1", "do b"); r = b.sincroniza(self.meta, self.srv)
        self.assertIn("c1", r["conflicts"])
        self.assertEqual(self.srv["c1"]["messages"][1]["content"], "do a")   # vale a do servidor
        copias = [c for c in self.srv if c.startswith("c1~conflito")]
        self.assertEqual(len(copias), 1)
        self.assertEqual(self.srv[copias[0]]["messages"][1]["content"], "do b")   # a do b virou conversa nova
        self.assertEqual(b.hist["c1"]["messages"][1]["content"], "do a")
        self.assertIn(copias[0], b.hist)

    def test_apagar_nao_apaga_o_que_o_outro_lado_mexeu(self):
        a, b = Celular("a"), Celular("b")
        a.hist["c1"] = chat("t", "1"); a.sincroniza(self.meta, self.srv); b.sincroniza(self.meta, self.srv)
        a.hist["c1"] = chat("t", "1", "novo"); a.sincroniza(self.meta, self.srv)
        del b.hist["c1"]; r = b.sincroniza(self.meta, self.srv)
        self.assertIn("c1", self.srv)
        self.assertIn("c1", r["conflicts"])
        self.assertIn("c1", b.hist)   # voltou pro b

    def test_segunda_sincronizacao_sem_mudanca_nao_manda_nada(self):
        a = Celular("a"); a.hist["c1"] = chat("t", "1"); a.sincroniza(self.meta, self.srv)
        r = a.sincroniza(self.meta, self.srv)
        self.assertEqual((r["applied"], r["chats"], r["deleted"], r["conflicts"]), (0, {}, [], []))
        self.assertEqual(a.pedido()["changes"], {})

    def test_pc_mexe_enquanto_celular_tambem_mexe_em_outra_conversa(self):
        a = Celular("a")
        a.hist["c1"] = chat("um", "1"); a.hist["c2"] = chat("dois", "1"); a.sincroniza(self.meta, self.srv)
        self.srv["c1"] = chat("um", "1", "pc")
        a.hist["c2"] = chat("dois", "1", "cel")
        a.sincroniza(self.meta, self.srv)
        self.assertEqual(self.srv["c2"]["messages"][-1]["content"], "cel")
        self.assertEqual(a.hist["c1"]["messages"][-1]["content"], "pc")

    def test_pedido_estranho_nao_quebra(self):
        r = S.apply_sync(self.meta, self.srv, {"changes": {"": {}, "x": 5, "y": {"base": 0, "chat": 3}}})
        self.assertEqual(r["applied"], 0)

    def test_lapides_antigas_somem(self):
        a = Celular("a"); a.hist["c1"] = chat("t", "1"); a.sincroniza(self.meta, self.srv)
        del self.srv["c1"]; S.refresh_meta(self.meta, self.srv, now=1000)
        S.prune_meta(self.meta, keep_days=60, now=1000 + 61 * 86400)
        self.assertNotIn("c1", self.meta["chats"])


if __name__ == "__main__":
    unittest.main()
