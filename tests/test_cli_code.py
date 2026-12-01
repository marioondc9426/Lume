"""CLI no modo Code contra um servidor falso: pede permissao, a resposta do dono volta e as ferramentas aparecem."""
import asyncio, json, os, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    import textual  # noqa: F401
    import lume_cli
except (ImportError, SystemExit):
    lume_cli = None

estado = {"pendente": False, "resposta": None, "pedido": None}
liberado = threading.Event()


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def manda(self, obj):
        b = json.dumps(obj).encode(); self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_GET(self): self.manda({"cmd": "cmd: dir" if estado["pendente"] else "", "rule": "", "detail": ""})

    def do_POST(self):
        corpo = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path == "/api/resolve_pending": estado.update(pendente=False, resposta=corpo["approved"]); liberado.set(); return self.manda({"ok": True})
        estado["pedido"] = corpo; self.send_response(200); self.end_headers()

        def linha(t): self.wfile.write((json.dumps({"message": {"content": t}}) + "\n").encode()); self.wfile.flush()
        linha('vou listar $$[TOOL: cmd] {"command":"dir"}$$'); estado["pendente"] = True; liberado.wait(10); linha("\n[resultado de cmd]\na.txt\n[/resultado]\nfeito")


@unittest.skipIf(lume_cli is None, "textual nao instalado")
class CliCode(unittest.TestCase):
    def test_permissao(self):
        srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); self.addCleanup(srv.shutdown)
        pasta = tempfile.TemporaryDirectory(); self.addCleanup(pasta.cleanup)
        antes = (lume_cli.BASE, lume_cli.CHATS, lume_cli.model_list)
        lume_cli.BASE = f"http://127.0.0.1:{srv.server_port}"; lume_cli.CHATS = os.path.join(pasta.name, "c.json")
        lume_cli.model_list = lambda: [{"id": "m1", "name": "Modelo", "prov": "Ollama"}]
        self.addCleanup(lambda: [setattr(lume_cli, n, v) for n, v in zip(("BASE", "CHATS", "model_list"), antes)])

        async def run():
            app = lume_cli.Lume()
            async with app.run_test(size=(120, 40)) as p:
                await p.press(*"/code", "enter"); await p.pause(0.2); self.assertTrue(app.cfg["code"])
                await p.press(*"lista", "enter")
                for _ in range(60):
                    await p.pause(0.1)
                    if isinstance(app.screen, lume_cli.Permissao): break
                self.assertIsInstance(app.screen, lume_cli.Permissao)
                await p.press("y")
                for _ in range(60):
                    await p.pause(0.1)
                    if not app.gerando: break
                self.assertIs(estado["resposta"], True); self.assertIn("feito", app.chat["messages"][-1]["content"])
                await p.press(*"/rename Meu chat", "enter"); await p.pause(0.2); self.assertEqual(app.chat["title"], "Meu chat")
        asyncio.run(run())
        self.assertTrue(estado["pedido"]["agent"]); self.assertEqual(estado["pedido"]["workdir"], os.getcwd())


if __name__ == "__main__": unittest.main()
