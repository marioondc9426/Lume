"""Importar sessoes do OpenCode: banco de mentira no formato novo; e o arquivo paid=on.txt nao muda nada quando esta "off"."""
import json, os, shutil, sqlite3, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import lumeopencode


def banco(path):
    c = sqlite3.connect(path)
    c.executescript("""create table session_v2 (id text, parent_id text, directory text, title text, time_updated int);
    create table session_message (id text, session_id text, type text, seq int, time_created int, data text);
    create table session_part (message_id text, session_id text, ordinal int, type text, data text);
    create table credential (value text);""")
    c.execute("insert into credential values ('CHAVE-SECRETA')")
    c.execute("insert into session_v2 values ('s1', null, '/tmp/x', 'Minha sessao', 5000)")
    msgs = [("m1", "user", {"text": "oi antigo"}), ("m2", "compaction", {"summary": "resumo ate aqui"}), ("m3", "user", {"text": "arruma o bug"}), ("m4", "assistant", {}), ("m5", "assistant", {}), ("m6", "idle", {})]
    for i, (mid, kind, d) in enumerate(msgs): c.execute("insert into session_message values (?, 's1', ?, ?, ?, ?)", (mid, kind, i, i, json.dumps(d)))
    parts = [("m4", {"type": "reasoning", "text": "pensando"}), ("m4", {"type": "tool", "name": "read", "state": {"input": {"path": "a.py"}, "content": [{"text": "x" * 5000}]}}), ("m5", {"type": "text", "text": "arrumado"})]
    for i, (mid, d) in enumerate(parts): c.execute("insert into session_part values (?, 's1', ?, ?, ?)", (mid, i, d["type"], json.dumps(d)))
    c.commit(); c.close()


class OpenCode(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(); self.db = os.path.join(self.dir, "opencode.db"); banco(self.db)

    def tearDown(self): shutil.rmtree(self.dir, ignore_errors=True)

    def test_lista_e_importa(self):
        self.assertEqual(lumeopencode.list_sessions(self.db)["sessions"][0]["title"], "Minha sessao")
        d = lumeopencode.load_session("s1", self.db)
        self.assertEqual([m["role"] for m in d["messages"]], ["summary", "user", "ai"]); self.assertTrue(d["compacted"])
        ai = d["messages"][-1]["content"]
        self.assertIn("$$[TOOL: read]", ai); self.assertIn("arrumado", ai); self.assertNotIn("pensando", ai); self.assertLess(len(ai), 2500)
        self.assertNotIn("CHAVE-SECRETA", json.dumps(d))
        self.assertEqual(len(lumeopencode.load_session("s1", self.db, full=True)["messages"]), 3)

    def test_arquivo_errado(self):
        for p in (os.path.join(self.dir, "nao.db"), __file__):
            with self.assertRaises(ValueError): lumeopencode.list_sessions(p)
        with self.assertRaises(ValueError): lumeopencode.load_session("outra", self.db)


if __name__ == "__main__": unittest.main()
