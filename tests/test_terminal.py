"""Terminal do painel: roda, muda de pasta e devolve o erro; e a CLI formata as ferramentas."""
import os, tempfile, unittest
try: import app
except ImportError: app = None
try: import lume_cli
except (ImportError, SystemExit): lume_cli = None


@unittest.skipIf(app is None, "dependencias do app ausentes")
class Terminal(unittest.TestCase):
    def test_roda(self):
        with tempfile.TemporaryDirectory() as t:
            os.mkdir(os.path.join(t, "sub"))
            r, c = app.run_terminal("echo ola", t); self.assertEqual((c, r["code"], r["out"].strip()), (200, 0, "ola"))
            r, _ = app.run_terminal("cd sub", t); self.assertTrue(r["cwd"].replace("\\", "/").endswith("/sub"), r)
            r, _ = app.run_terminal("comando_que_nao_existe_xyz", t); self.assertNotEqual(r["code"], 0); self.assertTrue(r["out"].strip()); self.assertNotIn(chr(27), r["out"])
            self.assertEqual(app.run_terminal("  ", t)[1], 400)

    def test_arquivos(self):
        antes = app.get_workdir
        with tempfile.TemporaryDirectory() as t:
            app.get_workdir = lambda *a: t; self.addCleanup(setattr, app, "get_workdir", antes)
            os.mkdir(os.path.join(t, "sub"))
            with open(os.path.join(t, "a.txt"), "w") as f: f.write("oi")
            self.assertEqual(app.browse_files("")[0]["items"], [["sub", True], ["a.txt", False]])
            self.assertEqual(app.browse_files("a.txt")[0]["text"], "oi")
            for fora in ("..", "../x", os.path.expanduser("~"), "sub/../.."): self.assertEqual(app.browse_files(fora)[1], 403, fora)

    def test_pergunta(self):
        import threading, time
        saida = []
        t = threading.Thread(target=lambda: saida.append(app.ask_user_questions([{"question": "qual?", "options": [{"label": "a"}, "b"]}])), daemon=True); t.start()
        for _ in range(50):
            if app.pending_question["q"]: break
            time.sleep(0.05)
        q = app.pending_question["q"]; self.assertEqual([o["label"] for o in q["questions"][0]["options"]], ["a", "b"])
        app.pending_question["resolve"]("errado", []); self.assertTrue(t.is_alive())
        app.pending_question["resolve"](q["id"], [{"question": "qual?", "answer": "b"}]); t.join(5)
        self.assertIn("qual? => b", saida[0]); self.assertIsNone(app.pending_question["q"])
        self.assertTrue(app.ask_user_questions("lixo").startswith("Erro"))

    @unittest.skipIf(lume_cli is None, "textual nao instalado")
    def test_formatar(self):
        s = lume_cli.formatar('oi $$[TOOL: cmd] {"command":"ls"}$$\n[resultado de cmd]\na.txt\n[/resultado]')
        self.assertIn("cmd", s); self.assertIn("```\na.txt\n```", s); self.assertNotIn("$$", s)


if __name__ == "__main__": unittest.main()
