// Sincronizacao: o cliente do celular (ios/lume-backend.js, no Node) falando com o servidor Python de verdade (pasta de dados temporaria).
//   node tests/test_ios_sync.js
const fs = require('fs'), os = require('os'), assert = require('assert'), path = require('path'), { spawn } = require('child_process');
const R = path.join(__dirname, '..') + '/';
const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
globalThis.window = globalThis; globalThis.document = { documentElement: { classList: { add() {} } }, addEventListener() {}, visibilityState: 'hidden' }; globalThis.location = { href: 'file:///index.html', origin: 'file://' };
globalThis.window.addEventListener = () => {}; globalThis.window.dispatchEvent = () => {}; globalThis.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
const nativeFetch = globalThis.fetch;   // o backend guarda este fetch e usa so ele para falar com o servidor
eval(fs.readFileSync(R + 'libs/providers.js', 'utf8'));
eval(fs.readFileSync(R + 'ios/backend-data.js', 'utf8').replace('window.LUME_DATA', 'globalThis.LUME_DATA'));
eval(fs.readFileSync(R + 'ios/lume-backend.js', 'utf8'));
const phone = globalThis.fetch;   // agora e o fetch do backend (rotas /api/ do celular)

const SERVIDOR = `import functools, sys
sys.path.insert(0, sys.argv[1]); import app
srv = app.ThreadingServer(("127.0.0.1", 0), functools.partial(app.AppHandler, directory=app.RES_DIR)); app.httpd = srv
print("PORTA", srv.server_address[1], flush=True); srv.serve_forever()`;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-sync-')), code = path.join(dir, 'code'), data = path.join(dir, 'data'); fs.mkdirSync(code); fs.mkdirSync(data);
  for (const f of fs.readdirSync(R)) if (f.endsWith('.py')) fs.copyFileSync(R + f, path.join(code, f));
  const py = spawn(process.env.PYTHON || 'python', ['-u', '-c', SERVIDOR, code], { env: Object.assign({}, process.env, { LUME_DATA_DIR: data, PYTHONIOENCODING: 'utf-8' }), cwd: code });
  const base = await new Promise((res, rej) => { let buf = ''; py.stdout.on('data', d => { buf += d; const m = buf.match(/PORTA (\d+)/); if (m) res('http://127.0.0.1:' + m[1]); }); py.on('exit', c => rej(new Error('servidor saiu ' + c))); setTimeout(() => rej(new Error('servidor nao ligou')), 20000); });
  const done = code2 => { py.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* windows segura o arquivo um instante */ } process.exit(code2); };
  try {
    const srv = (p, body, headers) => nativeFetch(base + p, { method: body === undefined ? 'GET' : 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: body === undefined ? undefined : JSON.stringify(body) });
    const srvHist = async () => (await srv('/api/history')).json();
    const phoneHist = async () => (await phone('/api/history')).json();
    const sync = async mode => (await phone('/api/sync_now', { method: 'POST', body: JSON.stringify({ mode }) })).json();
    const chat = (t, ...m) => ({ title: t, messages: m.map((c, i) => ({ role: i % 2 ? 'assistant' : 'user', content: c })), tab: 'chat' });

    // sem configurar: avisa e nao quebra
    let s = await sync(); assert.strictEqual(s.state, 'off');
    // senha errada
    await phone('/api/sync_config', { method: 'POST', body: JSON.stringify({ url: base, token: 'errada' }) });
    s = await sync(); assert.strictEqual(s.state, 'error'); assert.ok(/errada/.test(s.msg), s.msg);
    // senha certa (so o PC pede)
    const token = (await (await srv('/api/sync/token', {})).json()).token; assert.ok(token && token.length > 20);
    await phone('/api/sync_config', { method: 'POST', body: JSON.stringify({ token }) });

    // celular -> servidor
    await phone('/api/history', { method: 'POST', body: JSON.stringify({ c1: chat('do celular', 'oi', 'ola') }) });
    s = await sync(); assert.strictEqual(s.state, 'ok', s.msg);
    assert.strictEqual((await srvHist()).c1.title, 'do celular');

    // servidor -> celular
    await srv('/api/history', { p1: chat('do pc', 'x'), c1: (await srvHist()).c1 });
    s = await sync(); assert.strictEqual(s.state, 'ok', s.msg);
    let h = await phoneHist(); assert.strictEqual(h.p1.title, 'do pc'); assert.ok(h.c1);

    // segunda rodada sem mudanca: nada novo
    s = await sync(); assert.strictEqual(s.state, 'ok'); assert.strictEqual(s.msg, '');

    // a pagina do celular com historico velho nao apaga o que o sync trouxe
    const epocaVelha = (await phone('/api/history')).headers.get('X-Lume-Rev');
    await srv('/api/history', Object.assign(await srvHist(), { p2: chat('chegou depois', 'y') }));
    await sync();
    await phone('/api/history', { method: 'POST', headers: { 'X-Lume-Rev': epocaVelha }, body: JSON.stringify({ c1: chat('do celular', 'oi', 'ola'), p1: chat('do pc', 'x') }) });
    h = await phoneHist(); assert.ok(h.p2, 'p2 (do servidor) sumiu quando a pagina salvou um historico velho');
    s = await sync(); assert.ok((await srvHist()).p2, 'p2 foi apagado no servidor por causa do salvamento velho');

    // apagar no celular apaga no servidor
    const sem = Object.assign({}, await phoneHist()); delete sem.c1;
    await phone('/api/history', { method: 'POST', headers: { 'X-Lume-Rev': String((await phone('/api/history')).headers.get('X-Lume-Rev')) }, body: JSON.stringify(sem) });
    await sync(); assert.ok(!('c1' in await srvHist()), 'c1 nao foi apagada no servidor');

    // conflito: os dois mexem na mesma conversa; nada se perde
    await srv('/api/history', Object.assign(await srvHist(), { p1: chat('do pc', 'x', 'editada no pc') }));
    const local = await phoneHist(); local.p1 = chat('do pc', 'x', 'editada no celular');
    await phone('/api/history', { method: 'POST', headers: { 'X-Lume-Rev': String((await phone('/api/history')).headers.get('X-Lume-Rev')) }, body: JSON.stringify(local) });
    s = await sync(); assert.strictEqual(s.state, 'ok', s.msg); assert.ok(/conflito/.test(s.msg), s.msg);
    h = await phoneHist(); const sv = await srvHist();
    assert.strictEqual(h.p1.messages[1].content, 'editada no pc'); assert.strictEqual(sv.p1.messages[1].content, 'editada no pc');
    const copia = Object.keys(sv).find(k => k.startsWith('p1~conflito')); assert.ok(copia, 'faltou a copia do conflito');
    assert.strictEqual(sv[copia].messages[1].content, 'editada no celular'); assert.ok(h[copia], 'a copia do conflito nao chegou no celular');

    // protecao: se o armazenamento do celular falhar e o historico vier vazio, nao apaga tudo no servidor
    for (let i = 0; i < 8; i++) { const hh = await phoneHist(); hh['m' + i] = chat('m' + i, 'a'); await phone('/api/history', { method: 'POST', body: JSON.stringify(hh) }); }
    await sync(); const antes = Object.keys(await srvHist()).length;
    await phone('/api/history', { method: 'POST', body: JSON.stringify({}) });
    s = await sync(); assert.ok(/não apaguei/.test(s.msg), 'devia avisar que nao apagou: ' + s.msg);
    assert.strictEqual(Object.keys(await srvHist()).length, antes, 'o servidor perdeu conversas');
    // e o "baixar tudo" traz de volta
    s = await sync('pull'); h = await phoneHist(); assert.strictEqual(Object.keys(h).length, antes, 'baixar tudo nao trouxe as conversas');

    console.log('sync celular <-> servidor: ok'); done(0);
  } catch (e) { console.error('FALHOU:', e && e.stack || e); done(1); }
})().catch(e => { console.error('FALHOU:', e.message); process.exit(1); });
