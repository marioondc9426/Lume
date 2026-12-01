"""D3 (segredos apagados antes de enviar) e o console do sandbox, sem internet."""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import lumedecide as d, lumesandbox as s


class Decide(unittest.TestCase):
    def test_segredos(self):
        for texto, segredo in (("curl -H 'Authorization: Bearer abc.def123' x", "abc.def123"), ("export API_KEY=supersegredo1", "supersegredo1"), ("git clone https://eu:minhasenha@host/r", "minhasenha"),
                               ("echo sk_ABCDEFGH12345678", "sk_ABCDEFGH12345678"), ("mysql --password hunter2000", "hunter2000"), ("x " + "A1" * 30, "A1" * 30)):
            self.assertNotIn(segredo, d.redact(texto), texto)
        self.assertEqual(d.redact("rm -rf /tmp/x && ls"), "rm -rf /tmp/x && ls")

    def test_respostas(self):
        antes = d.ask
        try:
            d.ask = lambda *a, **k: {"danger": {"noul": 0.91}}; self.assertEqual(d.danger("k", "rm -rf /"), 0.91)
            d.ask = lambda *a, **k: {}; self.assertIsNone(d.danger("k", "ls")); self.assertEqual(d.judge("k", "oi"), {})
            d.ask = lambda *a, **k: {"cat": {"choice": "codigo"}, "hard": {"noul": 0.2}}; self.assertEqual(d.judge("k", "x"), {"cat": "codigo", "hard": False})
        finally: d.ask = antes

    def test_console_lembra_a_pasta(self):
        antes = s.call_mcp; visto = []
        try:
            def falso(key, tool, args, timeout=180): visto.append(args["command"]); return "oi\n\n__LUME_CWD__/home/user/x"
            s.call_mcp = falso
            r = s.console("k", "abc123", "cd x", "/home/it's"); self.assertEqual(r["cwd"], "/home/user/x"); self.assertEqual(r["out"].strip(), "oi")
            self.assertTrue(visto[0].startswith("cd '/home/it'"))
        finally: s.call_mcp = antes


if __name__ == "__main__": unittest.main()
