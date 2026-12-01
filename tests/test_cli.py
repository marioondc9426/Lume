"""CLI do Lume contra um servidor falso: enviar, receber aos pedacos, fila, comandos, temas e clique no seletor de modelos."""
import asyncio, json, os, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    import textual  # noqa: F401
    import lume_cli
except (ImportError, SystemExit):
    lume_cli = None

pedidos = []


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_POST(self):
        pedidos.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        self.send_response(200); self.end_headers()
        for p in ("oi ", "**tudo** ", "bem"):
            self.wfile.write((json.dumps({"message": {"role": "assistant", "content": p}}) + "\n").encode()); self.wfile.flush(); time.sleep(0.25)


@unittest.skipIf(lume_cli is None, "textual nao instalado")
class Cli(unittest.TestCase):
    def test_conversa(self):
        srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); self.addCleanup(srv.shutdown)
        pasta = tempfile.TemporaryDirectory(); self.addCleanup(pasta.cleanup)
        antes = (lume_cli.BASE, lume_cli.CHATS, lume_cli.model_list)
        lume_cli.BASE = f"http://127.0.0.1:{srv.server_port}"; lume_cli.CHATS = os.path.join(pasta.name, "c.json")
        lume_cli.model_list = lambda: [{"id": "m1", "name": "Modelo Um", "prov": "Ollama"}, {"id": "m2", "name": "Modelo [Dois]", "prov": "X"}]
        self.addCleanup(lambda: [setattr(lume_cli, n, v) for n, v in zip(("BASE", "CHATS", "model_list"), antes)])

        async def run():
            app = lume_cli.Lume()
            async with app.run_test(size=(130, 40)) as p:
                self.assertEqual(app.theme, "opencode")
                for tema in ("novo", "claro", "lume", "claude-full", "gemini"): self.assertIn(tema, app.available_themes)
                await p.press(*"oi", "enter"); await p.pause(0.1); await p.press(*"outra", "enter")
                self.assertEqual(app.queue, ["outra"])
                for _ in range(60):
                    await p.pause(0.1)
                    if not app.gerando and not app.queue and len(app.chat["messages"]) == 4: break
                self.assertEqual([m["content"] for m in app.chat["messages"]], ["oi", "oi **tudo** bem", "outra", "oi **tudo** bem"])
                await p.press("ctrl+o"); await p.pause(0.3); await p.click("#opcoes", offset=(3, 1)); await p.pause(0.3)
                self.assertEqual(app.cfg["model"], "m2")
                await p.press(*"/think", "enter"); await p.pause(0.2); self.assertTrue(app.cfg["think"])
                await p.press("ctrl+t"); await p.pause(0.3); await p.press(*"claro", "enter"); await p.pause(0.3); self.assertEqual(app.theme, "claro")
                await p.press("ctrl+p"); await p.pause(0.5); await p.press("escape"); await p.pause(0.2)
                await p.press("ctrl+n"); await p.pause(0.2); self.assertEqual(app.chat["messages"], [])
        asyncio.run(run())
        self.assertEqual(pedidos[0]["model"], "m1")
        with open(os.path.join(pasta.name, "c.json"), encoding="utf-8") as f: self.assertEqual(len(json.load(f)["chats"]), 1)


if __name__ == "__main__": unittest.main()
