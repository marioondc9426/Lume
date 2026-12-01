"""Reinicio do app: varios pedidos seguidos abrem UMA copia so (ja houve um loop que abriu dezenas de janelas)."""
import unittest
try:
    import app
except ImportError:
    app = None


class Falso:
    abertos = []

    def __init__(self, args, **kw): self.args, self.kw, self.morto = args, kw, False; Falso.abertos.append(self)
    def poll(self): return 0 if self.morto else None
    def terminate(self): self.morto = True


@unittest.skipIf(app is None, "dependencias do app ausentes")
class Reinicio(unittest.TestCase):
    def test_um_so(self):
        antes = (app.subprocess.Popen, app.threading.Thread, app.window_geometry, app.window_api, dict(app._restarting), dict(app._HANDOFF_ID))

        class Parado:
            def __init__(self, *a, **k): pass
            def start(self): pass
        app.subprocess.Popen, app.threading.Thread, app.window_geometry, app.window_api = Falso, Parado, lambda: None, None

        def voltar():
            app.subprocess.Popen, app.threading.Thread, app.window_geometry, app.window_api = antes[:4]
            app._restarting.update(antes[4]); app._HANDOFF_ID.update(antes[5])
        self.addCleanup(voltar)
        app._restarting.update(since=0.0, child=None)
        for _ in range(5): app.restart_app(notify=True)
        self.assertEqual(len(Falso.abertos), 1)
        filho = Falso.abertos[0]
        self.assertIn("--handoff", filho.args); self.assertEqual(filho.kw["env"]["LUME_HANDOFF_ID"], app._HANDOFF_ID["id"])
        self.assertIn(app._HANDOFF_ID["id"], app._hf("ready"))
        app.DEV_PENDING["on"] = True; app._handoff_cancel()   # o novo falhou: ele e fechado e nao ha nova tentativa sozinha
        self.assertTrue(filho.morto); self.assertFalse(app.DEV_PENDING["on"])
        app.restart_app(); self.assertEqual(len(Falso.abertos), 1)


if __name__ == "__main__": unittest.main()
