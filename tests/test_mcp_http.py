"""MCP por endereco (Streamable HTTP) contra um servidor falso local: sessao, JSON e eventos (SSE)."""
import json, threading, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import lumemcp

vistos = []


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_POST(self):
        m = json.loads(self.rfile.read(int(self.headers["Content-Length"]))); vistos.append((m.get("method"), dict(self.headers)))
        if self.headers.get("X-Chave") != "segredo": self.send_response(401); self.end_headers(); return
        if "id" not in m: self.send_response(202); self.end_headers(); return
        if m["method"] != "initialize" and self.headers.get("Mcp-Session-Id") != "s1": self.send_response(400); self.end_headers(); return
        res = {"initialize": {"protocolVersion": "2025-06-18", "capabilities": {"tools": {}}},
               "tools/list": {"tools": [{"name": "buscar", "description": "busca", "inputSchema": {"type": "object"}}]},
               "tools/call": {"content": [{"type": "text", "text": "achei " + str(m.get("params", {}).get("arguments", {}).get("q"))}]}}[m["method"]]
        corpo = json.dumps({"jsonrpc": "2.0", "id": m["id"], "result": res})
        sse = m["method"] == "tools/call"
        if sse: corpo = 'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{}}\n\nevent: message\ndata: ' + corpo + "\n\n"
        b = corpo.encode(); self.send_response(200); self.send_header("Content-Type", "text/event-stream" if sse else "application/json"); self.send_header("Content-Length", str(len(b)))
        if m["method"] == "initialize": self.send_header("Mcp-Session-Id", "s1")
        self.end_headers(); self.wfile.write(b)


class McpHttp(unittest.TestCase):
    def test_http(self):
        srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); self.addCleanup(srv.shutdown)
        url = f"http://127.0.0.1:{srv.server_port}/mcp?chave=nao-mostrar"
        cfg = lumemcp.parse_config({"mcpServers": {"x": {"url": url, "headers": {"X-Chave": "segredo"}}}})
        s = lumemcp.Server("x", cfg["x"]); s.start()
        self.assertTrue(s.ready, s.error); self.assertEqual([t["name"] for t in s.tools], ["buscar"])
        self.assertEqual(s.call("buscar", {"q": "gato"})[0], "achei gato")
        self.assertEqual(vistos[-1][1].get("Mcp-Protocol-Version", vistos[-1][1].get("MCP-Protocol-Version")), "2025-06-18")
        self.assertNotIn("nao-mostrar", json.dumps(lumemcp.status(cfg)))
        ruim = lumemcp.Server("y", {"url": url, "headers": {}}); ruim.start(); self.assertFalse(ruim.ready); self.assertIn("login", ruim.error)
        for errado in ({"url": "ftp://x"},):
            with self.assertRaises(ValueError): lumemcp.parse_config({"z": errado})


if __name__ == "__main__": unittest.main()
