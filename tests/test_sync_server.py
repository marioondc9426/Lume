"""Sincronizacao no servidor de verdade (pasta de dados temporaria): token, conversas, protecao do historico do PC e CORS."""
import json, os, shutil, subprocess, sys, tempfile, threading, time, unittest, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SERVIDOR = """import functools, sys
sys.path.insert(0, sys.argv[1]); import app
srv = app.ThreadingServer(("127.0.0.1", 0), functools.partial(app.AppHandler, directory=app.RES_DIR)); app.httpd = srv
print("PORTA", srv.server_address[1], flush=True); srv.serve_forever()"""


class SyncServidor(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(); code = os.path.join(self.dir, "code"); data = os.path.join(self.dir, "data"); os.makedirs(code); os.makedirs(data)
        for f in os.listdir(ROOT):
            if f.endswith(".py"): shutil.copy(os.path.join(ROOT, f), code)
        env = dict(os.environ, LUME_DATA_DIR=data, PYTHONIOENCODING="utf-8")
        self.p = subprocess.Popen([sys.executable, "-u", "-c", SERVIDOR, code], env=env, cwd=code, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", errors="replace")
        self.base = ""
        for line in self.p.stdout:
            if line.startswith("PORTA"): self.base = "http://127.0.0.1:" + line.split()[1]; break
        threading.Thread(target=lambda out=self.p.stdout: [None for _ in out], daemon=True).start()
        self.assertTrue(self.base, "o servidor nao ligou")
        self.token = self.pede("/api/sync/token", {})[1]["token"]

    def tearDown(self):
        self.p.terminate(); self.p.wait(timeout=10); time.sleep(0.2); self.p.stdout.close(); shutil.rmtree(self.dir, ignore_errors=True)

    def pede(self, rota, corpo=None, token=None, extra=None, metodo=None):
        h = {"Content-Type": "application/json"}
        if token: h["Authorization"] = "Bearer " + token
        h.update(extra or {})
        req = urllib.request.Request(self.base + rota, data=None if corpo is None else json.dumps(corpo).encode(), headers=h, method=metodo)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read()
                try: d = json.loads(raw)
                except ValueError: d = {}
                return r.status, d, r.headers
        except urllib.error.HTTPError as e:
            try: d = json.load(e)
            except ValueError: d = {}
            return e.code, d, e.headers

    def sync(self, since=0, changes=None, account="", token=None, client="teste"):
        return self.pede("/api/sync", {"since": since, "client": client, "account": account, "changes": changes or {}}, token or self.token, {"Origin": "null"})

    def test_sem_token_ou_com_token_errado_nao_entra(self):
        self.assertEqual(self.pede("/api/sync", {"changes": {}})[0], 401)
        self.assertEqual(self.pede("/api/sync", {"changes": {}}, "token-errado")[0], 401)
        self.assertEqual(self.pede("/api/sync/rev")[0], 200)   # a janela do PC (local) pode perguntar a revisao
        self.assertEqual(self.pede("/api/sync/rev", extra={"Host": "192.168.0.9:8000"})[0], 401)   # de fora, so com token

    def test_token_so_o_pc_pede(self):
        self.assertIn(self.pede("/api/sync/token", {}, extra={"Host": "192.168.0.9:8000"})[0], (401, 403))

    def test_celular_manda_conversa_e_o_pc_ve(self):
        st, d, _ = self.sync(changes={"c1": {"base": 0, "chat": {"title": "do celular", "messages": [{"role": "user", "content": "oi"}]}}})
        self.assertEqual(st, 200, d); self.assertEqual(d["applied"], 1)
        self.assertEqual(self.pede("/api/history")[1]["c1"]["title"], "do celular")

    def test_pc_cria_conversa_e_o_celular_recebe(self):
        self.pede("/api/history", {"p1": {"title": "do pc", "messages": []}})
        st, d, _ = self.sync()
        self.assertEqual(d["chats"]["p1"]["chat"]["title"], "do pc")
        d2 = self.sync(since=d["rev"])[1]
        self.assertEqual((d2["chats"], d2["deleted"]), ({}, []))

    def test_pc_salvando_historico_velho_nao_apaga_conversa_nova_do_celular(self):
        rev_pagina = self.pede("/api/history")[2]["X-Lume-Rev"]
        self.sync(changes={"c9": {"base": 0, "chat": {"title": "chegou depois", "messages": []}}})
        self.pede("/api/history", {"p1": {"title": "salvo pelo pc", "messages": []}}, extra={"X-Lume-Rev": rev_pagina})   # a pagina do PC ainda nao viu o c9
        hist = self.pede("/api/history")[1]
        self.assertIn("c9", hist); self.assertIn("p1", hist)

    def test_pc_apagando_conversa_propria_apaga_de_verdade(self):
        self.pede("/api/history", {"p1": {"title": "x", "messages": []}})
        self.sync()   # o servidor passa a conhecer p1
        rev = self.pede("/api/history")[2]["X-Lume-Rev"]
        self.pede("/api/history", {}, extra={"X-Lume-Rev": rev})
        self.assertNotIn("p1", self.pede("/api/history")[1])
        self.assertIn("p1", self.sync()[1]["deleted"])

    def test_nome_de_conta_proibido_e_conta_nova_separada_da_do_dono(self):
        self.assertEqual(self.sync(account="CON")[0], 403)
        st, d, _ = self.sync(account="minha conta", changes={"a": {"base": 0, "chat": {"title": "t", "messages": []}}})
        self.assertEqual(st, 200, d)
        self.assertNotIn("a", self.pede("/api/history")[1])   # a conta nova nao mistura com a do dono

    def test_cors_para_a_pagina_do_celular(self):
        st, _, h = self.pede("/api/sync", metodo="OPTIONS")
        self.assertEqual(st, 204); self.assertEqual(h["Access-Control-Allow-Origin"], "*"); self.assertIn("Authorization", h["Access-Control-Allow-Headers"])

    def test_atualizacao_do_iphone_sem_pagina_montada_da_404(self):
        self.assertEqual(self.pede("/ios-live/manifest.json")[0], 404)
        self.assertEqual(self.pede("/ios-live/../app.py")[0], 404)


if __name__ == "__main__":
    unittest.main()
