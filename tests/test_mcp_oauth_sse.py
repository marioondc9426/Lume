"""MCP com o transporte antigo SSE e com login OAuth, contra servidores falsos locais."""
import json, os, queue, tempfile, threading, unittest, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import lumemcp, lumemcp_oauth

fila = queue.Queue()


def resposta(m):
    res = {"initialize": {"protocolVersion": "2024-11-05", "capabilities": {"tools": {}}},
           "tools/list": {"tools": [{"name": "oi", "inputSchema": {"type": "object"}}]},
           "tools/call": {"content": [{"type": "text", "text": "ola"}]}}[m["method"]]
    return json.dumps({"jsonrpc": "2.0", "id": m["id"], "result": res})


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def manda(self, code, corpo=""):
        b = corpo.encode(); self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        base = f"http://127.0.0.1:{self.server.server_port}"
        if self.path == "/sse":
            self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.end_headers()
            self.wfile.write(b"event: endpoint\ndata: /mensagens\n\n"); self.wfile.flush()
            while True:
                item = fila.get()
                if item is None: return
                try: self.wfile.write(f"event: message\ndata: {item}\n\n".encode()); self.wfile.flush()
                except OSError: return
        if self.path.startswith("/.well-known/oauth-authorization-server"):
            return self.manda(200, json.dumps({"authorization_endpoint": base + "/entrar", "token_endpoint": base + "/token", "registration_endpoint": base + "/registrar"}))
        self.manda(404)

    def do_POST(self):
        raw = self.rfile.read(int(self.headers["Content-Length"])).decode()
        if self.path == "/registrar": return self.manda(201, json.dumps({"client_id": "lume"}))
        if self.path == "/token":
            f = dict(urllib.parse.parse_qsl(raw))
            ok = f.get("code") == "codigo" and f.get("code_verifier") or f.get("refresh_token") == "r1"
            return self.manda(200 if ok else 400, json.dumps({"access_token": "t1", "refresh_token": "r1", "expires_in": 3600}))
        m = json.loads(raw)
        if self.path == "/mensagens":
            if "id" in m: fila.put(resposta(m))
            return self.manda(202)
        if self.headers.get("Authorization") != "Bearer t1": return self.manda(401)
        if "id" not in m: return self.manda(202)
        self.manda(200, resposta(m))


def navegador(url):
    q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
    volta = q["redirect_uri"] + "?" + urllib.parse.urlencode({"code": "codigo", "state": q["state"]})
    threading.Thread(target=lambda: urllib.request.urlopen(volta, timeout=10).read(), daemon=True).start()


class McpExtra(unittest.TestCase):
    def setUp(self):
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H); self.srv.daemon_threads = True
        threading.Thread(target=self.srv.serve_forever, daemon=True).start(); self.addCleanup(self.srv.shutdown)
        self.base = f"http://127.0.0.1:{self.srv.server_port}"
        pasta = tempfile.TemporaryDirectory(); self.addCleanup(pasta.cleanup)
        antes = (lumemcp_oauth.TOKENS_FILE, lumemcp_oauth.login)
        lumemcp_oauth.TOKENS_FILE = os.path.join(pasta.name, "t.json")
        self.addCleanup(lambda: (setattr(lumemcp_oauth, "TOKENS_FILE", antes[0]), setattr(lumemcp_oauth, "login", antes[1])))

    def test_sse(self):
        cfg = lumemcp.parse_config({"v": {"url": self.base + "/sse", "type": "sse"}})
        s = lumemcp.Server("v", cfg["v"]); s.start(); self.addCleanup(lambda: (s.stop(), fila.put(None)))
        self.assertTrue(s.ready, s.error); self.assertEqual(s.call("oi", {})[0], "ola")

    def test_oauth(self):
        cfg = {"url": self.base + "/mcp", "headers": {}}
        s = lumemcp.Server("a", cfg); s.start()
        self.assertFalse(s.ready); self.assertIn("login", s.error)   # sem clique do dono, nao abre navegador
        original = lumemcp_oauth.login; lumemcp_oauth.login = lambda url: original(url, navegador)
        s = lumemcp.Server("a", cfg, True); s.start(); self.assertTrue(s.ready, s.error)
        s = lumemcp.Server("a", cfg); s.start(); self.assertTrue(s.ready, s.error)   # o token ficou guardado
        d = lumemcp_oauth._load(); d[cfg["url"]]["expires"] = 1; lumemcp_oauth._store(cfg["url"], d[cfg["url"]])
        self.assertEqual(lumemcp_oauth.token(cfg["url"]), "t1")      # venceu: renovou


if __name__ == "__main__": unittest.main()
