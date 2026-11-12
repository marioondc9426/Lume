// Backend do iPhone no Node, com a rede de mentira: registro de provedores, listagem generica e salvamento de chaves.
//   node tests/test_ios_backend.js
const fs = require('fs'), assert = require('assert'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
globalThis.window = globalThis; globalThis.document = { documentElement: { classList: { add() {} } }, addEventListener() {} }; globalThis.location = { href: 'file:///index.html', origin: 'file://' };
eval(fs.readFileSync(R + 'libs/providers.js', 'utf8'));
const reg0 = window.LUME_PROVIDERS.length;
window.LUME_PROVIDERS.push({ id: 'zz', key: 'zz', name: 'ZZ', field: 'zz_api_key', url: 'https://zz.example/v1', spacing: 1, showAll: true, kind: 'openai' });
globalThis.fetch = async (url, o) => String(url) === 'http://fb.example/api/feedback' ? new Response(JSON.stringify({ ok: true, id: 7, got: JSON.parse(o.body).message }), { status: 201 }) : String(url) === 'https://zz.example/v1/models'
  ? new Response(JSON.stringify({ data: [{ id: 'chat-a' }, { id: 'text-embed-3' }, { id: 'vendor/chat-b', context_window: 32000 }, { id: 'x-image' }] }), { status: 200 })
  : new Response('{}', { status: 404 });
const fetch0 = globalThis.fetch;   // Nexus (so marcas do Lume) e FreeTheAI (modelo que nao existe some da lista)
globalThis.fetch = async (url, o) => String(url) === 'https://nextrouter.me/v1/models' ? new Response(JSON.stringify({ data: [{ id: 'gpt-6-luna' }, { id: 'base' }, { id: 'glm-5.3' }, { id: 'claude-opus-4.6' }, { id: 'ltx-distilled' }] }), { status: 200 })
  : String(url) === 'https://api.freetheai.org/v1/models' ? new Response(JSON.stringify({ data: [{ id: 'fta/dog/gemini-4-argon' }, { id: 'fta/lion/claude-5-sonnet' }] }), { status: 200 }) : fetch0(url, o);
let imgUrl = '', imgAuth = '', editBody = null;   // a rede de mentira tambem responde o /image/ do Pollinations (o backend guarda este fetch na hora que carrega)
const fetch1 = globalThis.fetch;
globalThis.fetch = async (url, o) => String(url) === 'https://gen.pollinations.ai/image/models' ? new Response(JSON.stringify([
    { name: 'tongyi-mai/z-image-turbo', title: 'Z-Image Turbo', publisher: 'Alibaba', category: 'image', description: 'Instant images. More at https://x.example', input_modalities: ['text'], output_modalities: ['image'], pricing: { completionImageTokens: '0.004' }, flat_rate: true, paid_only: false, health: { status: 'healthy', success_rate: 99 } },
    { name: 'black-forest-labs/flux.1-kontext-pro', title: 'FLUX Kontext', category: 'image', description: 'Edits images', input_modalities: ['text', 'image'], output_modalities: ['image'], pricing: { completionImageTokens: '0.03' }, flat_rate: true, paid_only: false, health: { status: 'healthy', success_rate: 90 } },
    { name: 'openai/gpt-image-x', title: 'GPT Image', category: 'image', description: 'Token priced', input_modalities: ['text', 'image'], output_modalities: ['image'], pricing: { completionImageTokens: '0.00003' }, flat_rate: false, paid_only: true, health: { status: 'degraded', success_rate: 70 } },
    { name: 'some/video-model', title: 'Video', category: 'video', input_modalities: ['text'], output_modalities: ['video'], pricing: {} }]), { status: 200, headers: { 'Content-Type': 'application/json' } }) : String(url) === 'https://gen.pollinations.ai/v1/images/edits' ? (editBody = JSON.parse(o.body), new Response(JSON.stringify({ data: [{ b64_json: '/9j/4AAQSkZJRg==' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } })) : String(url).startsWith('https://gen.pollinations.ai/image/') ? (imgUrl = String(url), imgAuth = (o.headers || {}).Authorization, new Response(new Uint8Array([255, 216, 255, 217]), { status: 200, headers: { 'Content-Type': 'image/jpeg' } })) : fetch1(url, o);
eval(fs.readFileSync(R + 'ios/backend-data.js', 'utf8').replace('window.LUME_DATA', 'globalThis.LUME_DATA'));
eval(fs.readFileSync(R + 'ios/lume-backend.js', 'utf8'));
(async () => {
  const f = globalThis.fetch, post = (p, b) => f('/api/' + p, { method: 'POST', body: JSON.stringify(b) });
  await post('save_config', { zz_api_key: 'k' });
  const ex = await (await f('/api/extra_models?prov=zz&force=1')).json();
  assert.strictEqual(ex.zz.saved, true, 'chave do provedor novo nao foi salva');
  assert.deepStrictEqual(ex.zz.models.map(m => m.id), ['chat-a', 'vendor/chat-b']);
  assert.strictEqual(ex.zz.models[1].ctx, 32000);
  assert.strictEqual(Object.keys(ex).length, reg0 + 1, 'todos os provedores do registro devem aparecer');
  const ov = await (await f('/api/providers_overview')).json();
  assert.ok(ov.zz && ov.zz.key === true && ov.lr, 'painel de provedores incompleto');
  const tts = await post('tts', { text: '' }); assert.strictEqual(tts.status, 502);
  assert.strictEqual((await post('feedback_send', { message: 'oi' })).status, 502, 'sem servidor configurado deve falhar');
  await post('save_config', { feedback_url: 'http://fb.example/' });
  const fb = await (await post('feedback_send', { category: 'bug', message: 'do iPhone' })).json(); assert.strictEqual(fb.id, 7); assert.strictEqual(fb.got, 'do iPhone');
  await post('save_config', { nexus_api_key: 'k', freetheai_api_key: 'k' });
  const ex2 = await (await f('/api/extra_models')).json();
  assert.deepStrictEqual(ex2.nx.models.map(m => m.id), ['claude-opus-4.6', 'gpt-6-luna'], 'Nexus deve listar so as marcas do Lume (sem GLM, base, ltx)');
  assert.strictEqual(ex2.ft.models.length, 2);
  await assert.rejects(async () => window.__lumeOaiFail('O FreeTheAI', 404, '', 'model "gemini-4-argon" was not found', 'fta/dog/gemini-4-argon'), /nao existe/, 'o 404 do FreeTheAI deve virar mensagem em portugues');
  await new Promise(r => setTimeout(r, 20));
  assert.deepStrictEqual((await (await f('/api/extra_models')).json()).ft.models.map(m => m.id), ['fta/lion/claude-5-sonnet'], 'o modelo que respondeu 404 deve sumir da lista');
  await assert.rejects(async () => window.__lumeOaiFail('O FreeTheAI', 403, '', "You don't follow dog. Follow it at https://freetheai.org/providers/dog to use", 'fta/dog/x'), /nao segue o provedor dog/);
  await new Promise(r => setTimeout(r, 20));
  assert.strictEqual((await (await f('/api/extra_models')).json()).ft.models.length, 1, 'o outro modelo do provedor que nao segue some tambem (so sobra o do lion)');
  // /api/image: sem chave da erro claro; com chave pede GET /image/<prompt> com o modelo e devolve a imagem como data URL
  await post('save_config', { pollinations_api_key: '' });
  const noKey = await post('image', { prompt: 'um gato' });
  assert.strictEqual(noKey.status, 502); assert.match((await noKey.json()).error, /chave do Pollinations/);
  await post('save_config', { pollinations_api_key: 'sk_test' });
  const empty = await post('image', { prompt: '   ' }); assert.strictEqual(empty.status, 502);
  const ok = await (await post('image', { prompt: 'um gato astronauta', size: 'paisagem', model: 'openai/gpt-image-x' })).json();
  assert.ok(ok.image.startsWith('data:image/jpeg;base64,'), 'devia voltar um data URL jpeg');
  assert.ok(imgUrl.includes('/image/um%20gato%20astronauta?') && imgUrl.includes('model=openai%2Fgpt-image-x') && imgUrl.includes('width=1216') && imgUrl.includes('height=832'), 'url da imagem errada: ' + imgUrl);
  assert.strictEqual(imgAuth, 'Bearer sk_test');
  const bad = await (await post('image', { prompt: 'x', model: 'nao/existe' })).json(); assert.ok(bad.image); assert.ok(imgUrl.includes('model=tongyi-mai%2Fz-image-turbo'), 'modelo fora da lista deve cair no padrao');
  const gpt = await (await post('image', { prompt: 'x', model: 'openai/gpt-image-x' })).json(); assert.ok(gpt.image); assert.ok(imgUrl.includes('model=openai%2Fgpt-image-x'), 'qualquer modelo da lista de imagem deve ser aceito');
  // /api/image_models: so modelos de imagem, com preco e descricao prontos; ordem: funcionando, sem pollen pago, mais barato
  const ml = (await (await f('/api/image_models')).json()).models;
  assert.deepStrictEqual(ml.map(m => m.id), ['tongyi-mai/z-image-turbo', 'black-forest-labs/flux.1-kontext-pro', 'openai/gpt-image-x'], 'ordem ou filtro errado');
  assert.strictEqual(ml[0].priceTxt, '0.004 pollen por imagem'); assert.strictEqual(ml[0].desc, 'Instant images.'); assert.strictEqual(ml[0].edit, false); assert.strictEqual(ml[1].edit, true); assert.strictEqual(ml[2].paid, true); assert.match(ml[2].priceTxt, /cobra por token/);
  // /api/image_edit: valida a imagem, manda o JSON do OpenAI para /v1/images/edits e devolve o resultado como data URL
  const src = 'data:image/jpeg;base64,/9j/4AAQ';
  assert.strictEqual((await post('image_edit', { prompt: '', image: src })).status, 502);
  assert.strictEqual((await post('image_edit', { prompt: 'x', image: 'http://x/y.png' })).status, 502, 'so aceita data URL de imagem');
  const ed = await (await post('image_edit', { prompt: 'tire o fundo', image: src, model: 'tongyi-mai/z-image-turbo', size: '1536x1024' })).json();   // esse modelo nao edita imagens: cai no padrao
  assert.ok(ed.image.startsWith('data:image/jpeg;base64,'), 'devia identificar o jpeg: ' + ed.image.slice(0, 30));
  assert.strictEqual(editBody.model, 'black-forest-labs/flux.1-kontext-pro', 'modelo invalido cai no padrao'); assert.strictEqual(editBody.size, '1536x1024'); assert.strictEqual(editBody.image[0].image_url, src); assert.strictEqual(editBody.response_format, 'b64_json');
  await post('image_edit', { prompt: 'x', image: src, size: '99999x1' }); assert.strictEqual(editBody.size, undefined, 'tamanho fora do limite e ignorado');
  console.log('ios backend: ok'); process.exit(0);
})().catch(e => { console.error('FALHOU:', e.message); process.exit(1); });
