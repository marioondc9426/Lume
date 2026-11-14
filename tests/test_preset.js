// Pre-configuracao do app (window.__LUME_PRESET): chaves e contas entram uma vez, sem apagar nada do usuario.
//   node tests/test_preset.js
const fs = require('fs'), assert = require('assert'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const store = { 'lume.config': JSON.stringify({ groq_api_key: 'minha' }) };
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
globalThis.window = globalThis; globalThis.document = { documentElement: { classList: { add() {} } }, addEventListener() {} }; globalThis.location = { href: 'file:///index.html', origin: 'file://' };
globalThis.fetch = async () => new Response('{}', { status: 404 });
window.__LUME_PRESET = { id: 'v1', keys: { pollinations_api_key: 'pk', groq_api_key: 'do-preset', ollama_url: 'http://pc:11434', lixo: 'x' }, accounts: [{ name: 'Eu', ollama_key: 'ok' }, { name: 'Amigo' }], account: 'Eu' };
eval(fs.readFileSync(R + 'libs/providers.js', 'utf8'));
eval(fs.readFileSync(R + 'ios/backend-data.js', 'utf8').replace('window.LUME_DATA', 'globalThis.LUME_DATA'));
eval(fs.readFileSync(R + 'ios/lume-backend.js', 'utf8'));
(async () => {
  const f = globalThis.fetch, get = async p => (await f('/api/' + p)).json();
  const acc = await get('account'); assert.strictEqual(acc.name, 'Eu'); assert.deepStrictEqual(acc.accounts, ['Eu', 'Amigo']);
  await new Promise(r => setTimeout(r, 50));
  const cfg = JSON.parse(store['lume.config']);
  assert.strictEqual(cfg.pollinations_api_key, 'pk'); assert.strictEqual(cfg.ollama_url, 'http://pc:11434');
  assert.strictEqual(cfg.groq_api_key, 'minha', 'sem overwrite, a chave que ja existe fica'); assert.strictEqual(cfg.lixo, undefined, 'campo fora da lista nao entra');
  assert.strictEqual(JSON.parse(store['lume.a:Eu:ollama_key']), 'ok'); assert.strictEqual(store['lume.preset_done'], '"v1"');
  console.log('preset: ok'); process.exit(0);
})().catch(e => { console.error('FALHOU:', e.message); process.exit(1); });
