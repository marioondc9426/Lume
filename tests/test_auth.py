"""Senhas das contas: regras (lumeauth) e a trava no servidor de verdade, numa pasta de dados temporaria."""
import json, os, shutil, subprocess, sys, tempfile, threading, time, unittest, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import lumeauth

RAPIDO = (2 ** 10, 8, 1)
SERVIDOR = """import functools, sys
sys.path.insert(0, sys.argv[1]); import lumeauth; lumeauth.SCRYPT = (2 ** 10, 8, 1); import app
srv = app.ThreadingServer(("127.0.0.1", 0), functools.partial(app.AppHandler, directory=app.RES_DIR)); app.httpd = srv
print("PORTA", srv.server_address[1], flush=True); srv.serve_forever()"""


class Regras(unittest.TestCase):
    def setUp(self):
        self.antes, lumeauth.SCRYPT = lumeauth.SCRYPT, RAPIDO
        self.dir = tempfile.mkdtemp(); self.path = os.path.join(self.dir, "a.json"); self.a = lumeauth.Auth(self.path)

    def tearDown(self):
        lumeauth.SCRYPT = self.antes; shutil.rmtree(self.dir, ignore_errors=True)

    def falha(self, codigo, f, *args):
        with self.assertRaises(lumeauth.AuthError) as c: f(*args)
        self.assertEqual(c.exception.code, codigo)

    def test_tamanho(self):
        self.falha("short", self.a.set_password, "k", "123456")
        self.a.set_password("k", "1234567"); self.a.set_password("g", "x" * 5000)
        self.a.verify("g", "x" * 5000); self.falha("wrong", self.a.verify, "g", "x" * 4999)
        self.falha("long", self.a.set_password, "h", "x" * 10001)

    def test_nada_em_texto(self):
        code = self.a.set_password("k", "minha senha secreta")
        with open(self.path, encoding="utf-8") as f: txt = f.read()
        for s in ("minha senha secreta", code, code.replace("-", "")): self.assertNotIn(s, txt)

    def test_trocar_exige_a_atual(self):
        self.a.set_password("k", "primeira1")
        self.falha("wrong", self.a.set_password, "k", "segunda22", "errada123")
        self.a.set_password("k", "segunda22", "primeira1"); self.a.verify("k", "segunda22")

    def test_recuperacao_vale_uma_vez(self):
        code = self.a.set_password("k", "primeira1"); tok = self.a.open("k")
        novo = self.a.recover("k", code.lower().replace("-", " "), "segunda22")
        self.assertNotEqual(code, novo); self.assertFalse(self.a.unlocked("k", [tok]))
        self.falha("wrong", self.a.recover, "k", code, "terceira3")
        self.a.verify("k", "segunda22"); self.falha("wrong", self.a.verify, "k", "primeira1")

    def test_trava_e_filas(self):
        self.a.set_password("k", "primeira1")
        for _ in range(5): self.falha("wrong", self.a.verify, "k", "nao e essa", "rede")
        self.falha("locked", self.a.verify, "k", "primeira1", "rede")
        self.a.verify("k", "primeira1", "pc")   # quem esta no PC nao e travado por quem erra de longe

    def test_codigo_tambem_trava(self):
        self.a.set_password("k", "primeira1")
        for _ in range(5): self.falha("wrong", self.a.recover, "k", "AAAAA-AAAAA-AAAAA-AAAAA", "segunda22")
        self.falha("locked", self.a.recover, "k", "AAAAA-AAAAA-AAAAA-AAAAA", "segunda22")

    def test_sessao_de_uma_conta_nao_abre_outra(self):
        self.a.set_password("a", "primeira1"); self.a.set_password("b", "segunda22"); t = self.a.open("a")
        self.assertTrue(self.a.unlocked("a", [t])); self.assertFalse(self.a.unlocked("b", [t])); self.assertFalse(self.a.unlocked("a", ["x"]))
        self.assertNotIn(t, json.dumps(self.a.sessions))

    def test_arquivo_estragado_tranca(self):
        with open(self.path, "w") as f: f.write("{lixo")
        b = lumeauth.Auth(self.path); self.assertFalse(b.unlocked("qualquer", []))
        self.falha("broken", b.set_password, "k", "primeira1")


class Servidor(unittest.TestCase):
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

    def tearDown(self):
        self.p.terminate(); self.p.wait(timeout=10); time.sleep(0.2); self.p.stdout.close(); shutil.rmtree(self.dir, ignore_errors=True)

    def pede(self, rota, corpo=None, cookie="", host=None):
        h = {"Content-Type": "application/json"}
        if cookie: h["Cookie"] = cookie
        if host: h["Host"] = host
        req = urllib.request.Request(self.base + rota, data=None if corpo is None else json.dumps(corpo).encode(), headers=h)
        try:
            with urllib.request.urlopen(req, timeout=30) as r: return r.status, json.load(r), (r.headers.get("Set-Cookie") or "").split(";")[0]
        except urllib.error.HTTPError as e:
            try: d = json.load(e)
            except ValueError: d = {}
            return e.code, d, ""

    def test_fluxo_da_conta_do_pc(self):
        self.assertEqual(self.pede("/api/history")[0], 200)
        st, d, ck = self.pede("/api/conta/senha", {"password": "senha do dono"}); self.assertEqual(st, 200, d); code = d["code"]
        self.assertIn("lume_conta=", ck)
        self.assertEqual(self.pede("/api/history", {"1": {"title": "segredo", "messages": []}}, ck)[0], 200)
        # sem a sessao: nada sai e nada entra
        for rota in ("/api/history", "/api/state", "/api/account_export?all=1", "/api/server_info", "/api/check_pending", "/api/admin/overview", "/api/usage"):
            self.assertEqual(self.pede(rota)[0], 423, rota)
        for rota in ("/api/history", "/api/state", "/api/chat", "/api/save_config", "/api/server_config", "/api/terminal", "/api/files", "/api/account_import", "/api/resolve_pending"):
            self.assertEqual(self.pede(rota, {})[0], 423, rota)
        st, d, _ = self.pede("/api/conta"); self.assertTrue(d["locked"]); self.assertNotIn("chats", d); self.assertNotIn("sessions", d)
        self.assertEqual(self.pede("/api/conta/senha", {"password": "invasor123"})[0], 423)
        self.assertEqual(self.pede("/api/conta/remover", {"current": "senha do dono"})[0], 423)
        # outra conta sem senha: abre, mas nao leva nem mexe nas conversas da do dono
        self.assertEqual(self.pede("/api/account/login", {"name": "visita"})[0], 200)
        st, d, _ = self.pede("/api/account_export?all=1"); self.assertEqual(st, 200); self.assertNotIn("segredo", json.dumps(d))
        self.pede("/api/account_import", {"data": {"format": "lume-accounts", "accounts": [{"owner": True, "history": {"1": {"title": "trocado", "messages": [1, 2]}}}]}})
        self.assertEqual(self.pede("/api/conta/zerar", {"name": "visita"})[0], 403)
        self.pede("/api/account/logout", {})
        self.assertEqual(self.pede("/api/history")[0], 423)
        self.assertEqual(self.pede("/api/conta/entrar", {"password": "errada000"})[0], 403)
        st, _, ck2 = self.pede("/api/conta/entrar", {"password": "senha do dono"}); self.assertEqual(st, 200)
        self.assertEqual(self.pede("/api/history", cookie=ck2)[1]["1"]["title"], "segredo")
        # esqueci a senha
        st, d, ck3 = self.pede("/api/conta/recuperar", {"code": code, "password": "senha nova 1"}); self.assertEqual(st, 200, d)
        self.assertEqual(self.pede("/api/history", cookie=ck2)[0], 423); self.assertEqual(self.pede("/api/history", cookie=ck3)[0], 200)
        self.assertEqual(self.pede("/api/conta/remover", {"current": "senha nova 1"}, ck3)[0], 200); self.assertEqual(self.pede("/api/history")[0], 200)

    def test_outra_grafia_nao_abre_conta_com_senha(self):
        self.pede("/api/account/login", {"name": "Segredo"})
        st, _, _ = self.pede("/api/conta/senha", {"password": "senha longa"}); self.assertEqual(st, 200)
        for nome in ("segredo", "SEGREDO", "Segredo. "):
            self.pede("/api/account/logout", {}); self.pede("/api/account/login", {"name": nome})
            if self.pede("/api/conta")[1]["name"].lower() == "segredo": self.assertEqual(self.pede("/api/history")[0], 423, nome)

    def test_amigo(self):
        self.assertEqual(self.pede("/api/guest/register", {"name": "curta", "password": "123456"})[0], 400)
        st, d, ck = self.pede("/api/guest/register", {"name": "amiga", "password": "senha da amiga"}); self.assertEqual(st, 200, d); code = d["code"]
        self.assertEqual(self.pede("/api/guest/entrar", {"name": "amiga", "password": "outra senha"})[0], 403)
        self.assertEqual(self.pede("/api/guest/entrar", {"name": "ninguem", "password": "outra senha"})[0], 403)
        self.assertEqual(self.pede("/api/guest/entrar", {"name": "AMIGA", "password": "senha da amiga"})[0], 200)
        st, d, ck3 = self.pede("/api/guest/recuperar", {"name": "amiga", "code": code, "password": "mudei a senha"}); self.assertEqual(st, 200, d)
        fora = "exemplo.test"   # de fora (como por um tunel): nao vira dono
        self.assertEqual(self.pede("/api/history", cookie=ck, host=fora)[0], 401); self.assertEqual(self.pede("/api/history", cookie=ck3, host=fora)[0], 200)


if __name__ == "__main__": unittest.main()
