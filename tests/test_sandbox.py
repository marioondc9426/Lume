"""Sandboxes: a IA so mexe onde o dono deixou (sem internet: a rede e simulada)."""
import json, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import lumesandbox as s


class Sandbox(unittest.TestCase):
    def setUp(self):
        self.antes = (s._send, s.list_boxes); self.pedidos = []
        def send(url, key, method="GET", body=None, headers=None, timeout=60):
            self.pedidos.append((method, url, body))
            n = (body or {}).get("id")
            return ("data: " + json.dumps({"jsonrpc": "2.0", "id": n, "result": {"content": [{"type": "text", "text": "saida"}]}}) if n else ""), {}
        s._send = send; s.list_boxes = lambda k: [{"id": "abc123"}, {"id": "xyz789"}]

    def tearDown(self): s._send, s.list_boxes = self.antes

    def cfg(self, modo, ids=()): return {"pollinations_api_key": "k", "sandbox_ai": modo, "sandbox_ai_ids": list(ids)}

    def test_nenhum(self):
        for cfg in ({}, self.cfg("none", ["abc123"])):
            self.assertIn("Erro", s.ai_tool(cfg, "sandbox_run", {"sandbox_id": "abc123", "command": "ls"}))
        self.assertEqual(self.pedidos, [])

    def test_alguns(self):
        c = self.cfg("some", ["abc123"])
        self.assertIn("Erro", s.ai_tool(c, "sandbox_run", {"sandbox_id": "xyz789", "command": "ls"})); self.assertEqual(self.pedidos, [])
        self.assertEqual([b["id"] for b in json.loads(s.ai_tool(c, "sandbox_list", {}))], ["abc123"])
        self.assertEqual(s.ai_tool(c, "sandbox_run", {"sandbox_id": "abc123", "command": "ls"}), "saida")
        self.assertEqual(self.pedidos[-1][2]["params"], {"name": "run_command", "arguments": {"sandboxId": "abc123", "command": "ls", "timeoutMs": 120000}})

    def test_id_estranho(self):
        for ruim in ("a/../b", "a b", "", "x;rm"):
            self.assertIn("Erro", s.ai_tool(self.cfg("all"), "sandbox_run", {"sandbox_id": ruim, "command": "ls"}))
            with self.assertRaises(ValueError): s.console('k', ruim, 'ls')
        self.assertEqual(self.pedidos, [])


if __name__ == "__main__": unittest.main()
