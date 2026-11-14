// Relatorio de erros do app (config.log_share + feedback_url): CRASH sai quase na hora, com chaves trocadas por ***; desligado nao manda nada.
//   node tests/test_reporter.js
const fs = require('fs'), assert = require('assert'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const store = { 'lume.config': JSON.stringify({ log_share: true, feedback_url: 'http://fb.example/', feedback_key: 'K' }) };
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
const handlers = {}; globalThis.window = globalThis; globalThis.addEventListener = (n, f) => { handlers[n] = f; };
globalThis.document = { documentElement: { classList: { add() {} } }, addEventListener() {}, visibilityState: 'visible' }; globalThis.location = { href: 'file:///index.html', origin: 'file://' };
const posts = []; globalThis.fetch = async (url, o) => { if (String(url) === 'http://fb.example/api/logs') { posts.push({ body: JSON.parse(o.body), key: o.headers['X-Feedback-Key'] }); return new Response('{"ok":true}', { status: 201 }); } return new Response('{}', { status: 404 }); };
eval(fs.readFileSync(R + 'libs/providers.js', 'utf8'));
eval(fs.readFileSync(R + 'ios/backend-data.js', 'utf8').replace('window.LUME_DATA', 'globalThis.LUME_DATA'));
eval(fs.readFileSync(R + 'ios/lume-backend.js', 'utf8'));
(async () => {
  handlers.error({ message: 'x is not defined with sk-abcdefghijkl1234', filename: 'http://a/index.html', lineno: 5, colno: 2, error: { stack: 'Error\n at f (index.html:5:2)' } });
  await new Promise(r => setTimeout(r, 700));
  assert.strictEqual(posts.length, 1, 'o CRASH devia sair logo'); assert.strictEqual(posts[0].key, 'K');
  const l = posts[0].body.lines[0]; assert.strictEqual(l.tag, 'CRASH'); assert.ok(l.msg.includes('x is not defined') && !l.msg.includes('sk-abc') && l.msg.includes('at f'), l.msg);
  assert.ok(posts[0].body.install && posts[0].body.version, 'install e versao');
  console.log('reporter: ok'); process.exit(0);
})().catch(e => { console.error('FALHOU:', e.message); process.exit(1); });
