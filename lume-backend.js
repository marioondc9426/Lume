/* Lume no iPhone: porte em JavaScript do servidor (app.py).
   A interface (index.html) continua a mesma e chama fetch('/api/...'); este arquivo responde a essas chamadas dentro do proprio app,
   sem PC ligado: modelos da nuvem (Pollinations, OpenRouter, Groq, Vercel, LLM7, tomdacat) e, se voce quiser, o Ollama de um PC (configuracoes > Ollama no PC).
   Fica de fora (depende do PC): aba Code com ferramentas, rodar codigo, Cloudflare Workers AI, tunel/compartilhar, atualizador, leitura de PDF/Word.
   Os dados (modelos, precos) vem de backend-data.js, gerado a partir do app.py por ios/gen_data.py. */
(() => {
'use strict';
if (window.__lumeBackend) return;
window.__lumeBackend = true;
window.__LUME_IOS = true;
document.documentElement.classList.add('is-ios');
const D = window.LUME_DATA || { POL_MODELS: [], VERCEL_MODELS: [], TDC_MODELS: [], POL_MAX_PRICE: 4.5, TDC_MAX_CR: 100, MODEL_EXCLUDE: '^$', GROQ_EXCLUDE: '^$' };
const VERSION = '5.0';
const realFetch = window.fetch.bind(window);
const enc = new TextEncoder();
const POL_API = 'https://gen.pollinations.ai', OR_URL = 'https://openrouter.ai/api/v1', GROQ_URL = 'https://api.groq.com/openai/v1';
const VERCEL_URL = 'https://ai-gateway.vercel.sh/v1', LLM7_URL = 'https://api.llm7.io/v1', TDC_URL = 'https://ai.tomdacat.com';
const AC_URL = 'https://www.aichixia.xyz/api/v1', AH_URL = 'https://aihubmix.com/v1', LR_URL = 'https://api.literouter.com/v1', PX_URL = 'https://api.paxsenix.org/v1', TK_URL = 'https://api.tokenreply.com/v1', VD_URL = 'https://api.voidai.app/v1';
const REG = window.LUME_PROVIDERS || [];   // libs/providers.js: o registro dos provedores extras (o mesmo que o PC e a interface leem)
const XPROV = Object.fromEntries(REG.map(p => [p.id, [p.field, p.url, p.name, (p.spacing || 1.5) * 1000]])), XKIND = Object.fromEntries(REG.map(p => [p.id, p.kind || 'openai']));   // um lugar so para colocar outro provedor
const CLOUD_PREFIX = new RegExp('^(groq|or:|cf:|pol:|tdc:|vc:|l7:|' + Object.keys(XPROV).map(p => p + ':').join('|') + ')');
const now = () => Date.now() / 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const re = (src, flags) => { try { return new RegExp(src.replace(/\(\?i\)/g, ''), flags || 'i'); } catch (e) { return /^$/; } };

// ---------------------------------------------------------------- armazenamento (IndexedDB; se faltar, localStorage)
const LS = {
    get(k, d) { try { const v = localStorage.getItem('lume.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('lume.' + k, JSON.stringify(v)); } catch (e) { /* cheio */ } },
};
// contas: sem senha, so separam as conversas, memorias, temas e estatisticas de quem usa o aparelho (as chaves de API sao do aparelho)
const ACCT_KEYS = ['history', 'state', 'stats', 'themes', 'ollama_key'];
let ACCT = String(LS.get('account', '') || '');
// pre-configuracao (app montado por tools/build_app.py --preset): chaves e contas ja vem dentro do app. Vale UMA vez por "id" (mude o id para reaplicar); nunca apaga conversas
const PRESET = (typeof window !== 'undefined' && window.__LUME_PRESET && typeof window.__LUME_PRESET === 'object') ? window.__LUME_PRESET : null;
const PRESET_ID = PRESET ? String(PRESET.id || 'p1') : '';
const PRESET_NEW = !!PRESET && LS.get('preset_done', '') !== PRESET_ID;
const acctName = v => String(v || '').trim().replace(/\s+/g, ' ').slice(0, 40);
if (PRESET_NEW) {
    const names = LS.get('accounts', []);
    for (const a of PRESET.accounts || []) { const n = acctName(a && a.name); if (n && !names.includes(n)) names.push(n); }
    LS.set('accounts', names);
    const want = acctName(PRESET.account);
    if (want && names.includes(want) && (PRESET.forceAccount || !ACCT)) { ACCT = want; LS.set('account', want); }
}
const scoped = k => (ACCT && ACCT_KEYS.includes(k)) ? 'a:' + ACCT + ':' + k : k;
const kv = (() => {
    // guarda em DOIS lugares (IndexedDB e localStorage) e le de onde houver dado; se o IndexedDB travar ou falhar, o localStorage segura
    let dbp = null, idbState = 'nao testado';
    const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('lume', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('bloqueado')); }));
    const limit = (p, ms) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('demorou demais')), ms); })]).finally(() => clearTimeout(t)); };
    const idbGet = async k => { const db = await open(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
    const idbPut = async (k, v) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('abortou')); }); };
    const lsGet = k => { try { const v = localStorage.getItem('lume.' + k); return v == null ? undefined : JSON.parse(v); } catch (e) { return undefined; } };
    const lsPut = (k, v) => { try { localStorage.setItem('lume.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } };
    return {
        get state() { return idbState; },
        async get(k, d) { return this.rawGet(scoped(k), d); },
        async rawGet(k, d) {
            let v; try { v = await limit(idbGet(k), 2500); idbState = 'ok'; } catch (e) { v = undefined; idbState = 'falhou: ' + String(e && e.message || e).slice(0, 40); }
            if (v === undefined) v = lsGet(k);
            return v === undefined ? d : v;
        },
        async del(k) { try { await limit((async () => { const db = await open(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = () => rej(t.error); }); })(), 2500); } catch (e) { /* so o localStorage */ } try { localStorage.removeItem('lume.' + k); } catch (e) { /* nada */ } },
        async set(k, v) { return this.rawSet(scoped(k), v); },
        async rawSet(k, v) {
            let ok = false; try { await limit(idbPut(k, v), 2500); ok = true; idbState = 'ok'; } catch (e) { idbState = 'falhou: ' + String(e && e.message || e).slice(0, 40); }
            const l = lsPut(k, v); return ok || l;
        },
        async probe() {   // grava e le de volta nos dois lugares (para o diagnostico)
            const stamp = String(Date.now()); let idb = false, ls = false;
            try { await limit(idbPut('__probe', stamp), 2500); idb = (await limit(idbGet('__probe'), 2500)) === stamp; } catch (e) { idb = false; }
            ls = lsPut('__probe', stamp) && lsGet('__probe') === stamp; return { idb, ls };
        },
    };
})();

const CFG_DEFAULTS = { groq_api_key: '', openrouter_api_key: '', pollinations_api_key: '', vercel_api_key: '', llm7_api_key: '', tomdacat_api_key: '', exa_api_key: '', cloudflare_api_token: '', cloudflare_account_id: '',
    search_provider: 'auto', exa_type: 'lite', search_results: 8, search_daily_limit: 100, auto_allow: false, workdir: '', ollama_url: '', usage: { groq: 0 } };
let _cfg = null;
let _presetP = null;
function presetReady() {
    if (!PRESET_NEW) return Promise.resolve();
    return _presetP || (_presetP = (async () => {
        try {
            const cfg = Object.assign({}, CFG_DEFAULTS, await kv.rawGet('config', {}));
            for (const [k, v] of Object.entries(PRESET.keys || {})) if ((SECRET_KEYS.includes(k) || k === 'ollama_url') && typeof v === 'string' && v.trim() && (PRESET.overwrite || !cfg[k])) cfg[k] = v.trim();
            if (typeof PRESET.log_share === 'boolean' && (PRESET.overwrite || cfg.log_share === undefined)) cfg.log_share = PRESET.log_share;
            _cfg = cfg; await kv.rawSet('config', cfg);
            for (const a of PRESET.accounts || []) {
                const n = acctName(a && a.name); if (!n) continue; const pre = 'a:' + n + ':';
                if (a.history && typeof a.history === 'object' && !Object.keys(await kv.rawGet(pre + 'history', {})).length) await kv.rawSet(pre + 'history', a.history);
                if (a.state && typeof a.state === 'object' && !Object.keys(await kv.rawGet(pre + 'state', {})).length) await kv.rawSet(pre + 'state', a.state);
                if (typeof a.ollama_key === 'string' && a.ollama_key.trim() && !(await kv.rawGet(pre + 'ollama_key', ''))) await kv.rawSet(pre + 'ollama_key', a.ollama_key.trim());
            }
            if (typeof PRESET.ollama_key === 'string' && PRESET.ollama_key.trim() && !(await kv.rawGet('ollama_key', ''))) await kv.rawSet('ollama_key', PRESET.ollama_key.trim());
            LS.set('preset_done', PRESET_ID);
        } catch (e) { /* tenta de novo na proxima abertura */ }
    })());
}
async function loadConfig() { if (!_cfg) { await presetReady(); if (!_cfg) _cfg = Object.assign({}, CFG_DEFAULTS, await kv.get('config', {})); } return _cfg; }
async function saveConfig(c) { _cfg = c; await kv.set('config', c); }

const json = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
const slug = s => String(s || '').replace(/[^\w\- ]/g, '_').trim().slice(0, 40) || 'tema';

// ---------------------------------------------------------------- rede
async function fetchT(url, opts, ms, label) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort('timeout'), ms || 45000);
    const ext = opts && opts.signal; if (ext) ext.addEventListener('abort', () => ctl.abort(ext.reason));
    try { return await realFetch(url, Object.assign({}, opts, { signal: ctl.signal })); }
    catch (e) {
        if (ctl.signal.reason === 'timeout') throw new Error(`${label || 'O servidor'} nao respondeu em ${Math.round((ms || 45000) / 1000)} s (sem conexao ou fora do ar).`);
        if (ext && ext.aborted) throw e;
        throw new Error(`Sem conexao com ${label || 'o servidor'}: ${String(e && e.message || e).slice(0, 100)}`);
    } finally { clearTimeout(t); }
}
const bearer = (key, extra) => Object.assign({ Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, extra || {});
async function getJson(url, headers, ms, label) { const r = await fetchT(url, { headers: headers || {} }, ms || 20000, label); if (!r.ok) throw new Error(`${label || 'Servidor'} respondeu ${r.status}`); return r.json(); }
const errMsg = async (r, n) => { const body = await r.text().catch(() => ''); let m = body.slice(0, n || 250); try { const j = JSON.parse(body); m = String((j.error && j.error.message) || (typeof j.error === 'string' && j.error) || m).slice(0, n || 250); } catch (e) { /* texto puro */ } return { body, msg: m }; };

// ---------------------------------------------------------------- listas de modelos
const cache = { pol: { t: 0, key: '', cat: null }, lat: { t: 0, v: {} }, or: { t: 0, v: null }, groq: { t: 0, v: null }, vc: { t: 0, v: null }, l7: { t: 0, v: null }, tdc: { t: 0, v: null } };

async function polCatalog(key) {
    const c = cache.pol; if (c.cat && c.key === key && now() - c.t < 1800) return c.cat;
    const h = bearer(key); let data;
    try { data = (await getJson(POL_API + '/v1/models?reliability=all&limit=500', h, 30000, 'O Pollinations')).data || []; }
    catch (e) { data = (await getJson(POL_API + '/v1/models', h, 30000, 'O Pollinations')).data || []; }
    c.t = now(); c.key = key; c.cat = Object.fromEntries(data.filter(m => m.id).map(m => [m.id, m])); return c.cat;
}
async function polLatency(key) {
    const c = cache.lat; if (c.v && now() - c.t < 600) return c.v; const lat = {};
    try { const rows = (await getJson(POL_API + '/models/status', bearer(key), 15000)).data || []; rows.forEach(r => { if (String(r.event_type || '').endsWith('text') && r.model && r.latency_p50_ms) lat[r.model] = Math.round(r.latency_p50_ms / 100) / 10; }); } catch (e) { /* sem latencia */ }
    c.t = now(); c.v = lat; return lat;
}
const rememberEfforts = async (slug, levels) => { polEffortOk[slug] = levels; const c = Object.assign({}, await loadConfig()); c.pol_effort_ok = Object.assign({}, c.pol_effort_ok, { [slug]: levels }); await saveConfig(c); };
const polPrice = m => { const p = (m && m.pricing) || {}; return [(+p.promptTextTokens || 0) * 1e6, (+p.completionTextTokens || 0) * 1e6]; };

const polCachePrice = m => (+(((m || {}).pricing || {}).promptCachedTokens) || 0) * 1e6;
// dicas de cache de prompt: chave estavel por conversa e, no Claude e no Nova, cache_control no sistema e na ultima mensagem
function polCacheHints(payload, slug) {
    const msgs = payload.messages = payload.messages.slice(), first = msgs.find(m => m.role === 'user') || {};
    const seed = slug + JSON.stringify((msgs[0] || {}).content || '').slice(0, 2000) + JSON.stringify(first.content || '').slice(0, 500);
    let h1 = 2166136261, h2 = 5381; for (let i = 0; i < seed.length; i++) { const c = seed.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2, 33) ^ c; }
    payload.prompt_cache_key = 'lume-' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
    if (!/^(anthropic\/claude|amazon\/nova)/.test(slug) || msgs.reduce((n, m) => n + JSON.stringify(m.content || '').length, 0) < 4000) return;
    for (const i of new Set([0, msgs.length - 1])) {
        const c = msgs[i].content; if (!c || !c.length) continue;
        const blocks = typeof c === 'string' ? [{ type: 'text', text: c }] : c.map(b => Object.assign({}, b));
        blocks[blocks.length - 1].cache_control = { type: 'ephemeral' };
        msgs[i] = Object.assign({}, msgs[i], { content: blocks });
    }
}
async function pollinationsModels(cfg) {
    const key = cfg.pollinations_api_key || '', cat = await polCatalog(key), lat = await polLatency(key), out = [];
    const tudo = unlocked(cfg, 'pollinations'), showPaid = tudo || !!cfg.pol_show_paid, entries = D.POL_MODELS.slice();
    if (tudo) { const have = new Set(entries.map(e => e[0])); for (const [mid, m] of Object.entries(cat)) if (!have.has(mid) && (m.category || 'text') === 'text') entries.push([mid, { tabs: 'both' }]); }
    if (showPaid) { const have = new Set(entries.map(e => e[0])); for (const [mid, m] of Object.entries(cat)) if (!have.has(mid) && m.paid_only && !m.community && (m.category || 'text') === 'text') entries.push([mid, { tabs: 'both' }]); }
    for (const [mid, ex] of entries) {
        const m = cat[mid] || {}, has = !!cat[mid]; let [pin, pout] = has ? polPrice(m) : [ex.pin || 0, ex.pout || 0];
        if (has && !m.pricing) { pin = ex.pin || 0; pout = ex.pout || 0; }
        const hl = m.health || {}, inm = m.input_modalities || ['text'], free = !!ex.free || (has && pin === 0 && pout === 0);
        const pimg = has ? (+((m.pricing || {}).promptImageTokens) || 0) * 1e6 : 0;
        if (!showPaid && !free && !ex.keep && Math.max(pin, pout, pimg) > D.POL_MAX_PRICE) continue;
        const caps = m.capabilities || [], rpm = m.per_user_rpm, parts = mid.split('/');
        out.push({ id: mid, name: m.title || parts[parts.length - 1], provider: mid.startsWith('community/') ? parts[1] : 'oficial', ctx: m.context_length || 128000, vision: inm.includes('image'), pin, pout, free, guess: !!ex.guess,
            health: hl.status || (ex.flaky ? 'degraded' : '?'), success: hl.success_rate == null ? null : hl.success_rate, created: m.created || 0, official: !mid.startsWith('community/'), prio: !!ex.prio, speed: ex.speed || 0, tabs: ex.tabs || 'chat',
            paid_only: !!m.paid_only, pcache: polCachePrice(m),
            warn: ex.warn || (m.paid_only ? 'Só funciona com pollen pago (o pollen grátis das missões não vale).' : '') || (rpm && rpm <= 5 ? `Limite de ${rpm} pedidos por minuto: se mandar varias mensagens seguidas pode dar erro de limite.` : ''),
            reasoning: has && (caps.includes('reasoning') || !!m.reasoning), effort: (m.supported_parameters || []).includes('reasoning_effort'),
            tools: has ? (caps.includes('tool_calling') || !!m.tools) : null, rpm: rpm == null ? null : rpm, p50: lat[mid] == null ? null : lat[mid], efforts: polEffortOk[mid] || (cfg.pol_effort_ok || {})[mid] || null });
    }
    return out;
}
const unlocked = (cfg, p) => { const u = Array.isArray(cfg.unlock) ? cfg.unlock : []; return u.includes('all') || u.includes(p) || cfg[p + '_lock'] === false || cfg.all_lock === false; };
const lockName = p => XPROV[p][0].replace('_api_key', '');
async function openrouterModels() {
    const c = cache.or; if (c.v && now() - c.t < 3600) return c.v;
    const data = (await getJson(OR_URL + '/models', {}, 15000, 'O OpenRouter')).data || [], ex = re(D.MODEL_EXCLUDE), out = [];
    for (const m of data) {
        const pr = m.pricing || {}; let free = false;
        try { free = ['prompt', 'completion', 'request', 'image'].every(k => (+pr[k] || 0) === 0) && pr.prompt != null; } catch (e) { free = false; }
        const arch = m.architecture || {}, outm = arch.output_modalities || ['text'], inm = arch.input_modalities || ['text'];
        const tudo = unlocked(await loadConfig(), 'openrouter');
        if (!m.id || !outm.includes('text') || (!tudo && (!free || JSON.stringify(outm) !== '["text"]' || ex.test(m.id)))) continue;
        out.push({ id: m.id, free, name: m.name || m.id, ctx: m.context_length || 0, vision: inm.includes('image'), think: (m.supported_parameters || []).includes('reasoning') });
    }
    out.sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1); c.t = now(); c.v = out; return out;
}
async function groqModels(cfg) {
    const c = cache.groq; if (c.v && now() - c.t < 3600) return c.v; const ex = re(D.GROQ_EXCLUDE);
    const data = (await getJson(GROQ_URL + '/models', { Authorization: 'Bearer ' + cfg.groq_api_key }, 20000, 'O Groq')).data || [];
    const out = data.filter(m => m.id && (unlocked(cfg, 'groq') || (m.active !== false && !ex.test(m.id)))).map(m => ({ id: m.id, ctx: m.context_window || 0, max_out: m.max_completion_tokens || 0 })).sort((a, b) => a.id < b.id ? -1 : 1);
    c.t = now(); c.v = out; return out;
}
async function oaiModels(base, key) { return (await getJson(base + '/models', { Authorization: 'Bearer ' + key }, 20000)).data || []; }
async function vercelModels(cfg) {
    const c = cache.vc; if (c.v && now() - c.t < 3600) return c.v;
    const have = Object.fromEntries((await oaiModels(VERCEL_URL, cfg.vercel_api_key)).map(m => [m.id, m]));
    if (unlocked(cfg, 'vercel')) { const all = Object.values(have).filter(m => m.id && [undefined, 'language', 'chat'].includes(m.type)).map(m => ({ id: m.id, name: m.name || m.id, ctx: m.context_window || 128000, unlocked: true })); c.t = now(); c.v = all; return all; }
    const out = D.VERCEL_MODELS.filter(([id]) => have[id]).map(([id, name]) => ({ id, name, ctx: have[id].context_window || 128000 })); c.t = now(); c.v = out; return out;
}
async function llm7Models(cfg) {
    const c = cache.l7; if (c.v && now() - c.t < 3600) return c.v; const out = [];
    for (const m of await oaiModels(LLM7_URL, cfg.llm7_api_key)) {
        const mo = m.modalities || {};
        if (!unlocked(cfg, 'llm7') && (m.usage_based_only !== false || JSON.stringify(mo.output) !== '["text"]' || /whisper|Voxtral/.test(m.id || ''))) continue;
        out.push({ id: m.id, ctx: m.context_window || 32768, tools: !!m.tools_calling, vision: (mo.input || []).includes('image') });
    }
    out.sort((a, b) => a.id < b.id ? -1 : 1); c.t = now(); c.v = out; return out;
}
async function tomdacatModels(cfg) {
    const c = cache.tdc; if (c.v && now() - c.t < 1800) return c.v;
    const data = Object.fromEntries(((await getJson(TDC_URL + '/api/models', { Authorization: 'Bearer ' + cfg.tomdacat_api_key }, 20000, 'O tomdacat')).data || []).filter(m => m.id).map(m => [m.id, m])); const out = [];
    const tudo = unlocked(cfg, 'tomdacat');
    for (const [id, name, tools, warn] of tudo ? Object.keys(data).sort().map(i => [i, i, false, 'Lista destravada: este modelo pode cobrar do seu saldo ou nem funcionar no seu plano.']) : D.TDC_MODELS) {
        const m = data[id]; if (!m) continue; const pr = m.pricing || {}, cin = pr.credits_per_million_input || 0, cout = pr.credits_per_million_output || 0;
        if (!tudo && (pr.paid_only || Math.max(cin, cout) > D.TDC_MAX_CR)) continue; out.push({ id, name, tools, warn, cr_in: cin, cr_out: cout });
    }
    c.t = now(); c.v = out; return out;
}

function polCost(model, ptok, otok) {   // pollen gasto (precos por milhao de tokens do catalogo; gratis = 0)
    if (!String(model).startsWith('pol:')) return 0; const slug = model.slice(4), ex = (D.POL_MODELS.find(x => x[0] === slug) || [0, {}])[1];
    if (ex.free) return 0; const m = cache.pol.cat && cache.pol.cat[slug], [pin, pout] = (m && m.pricing) ? polPrice(m) : [ex.pin || 0, ex.pout || 0];
    return (ptok * pin + otok * pout) / 1e6;
}
// ---------------------------------------------------------------- Aichixia / AIHubMix / LiteRouter: lista crua + teste de saude a cada 10 min
const XEX = () => re(D.X_EXCLUDE || '^$'), XNONCHAT = /safety|guard|embed|whisper|tts|image/i, SHOW_ALL = new Set(REG.filter(p => p.showAll).map(p => p.id));   // vd/px/lr: todos os modelos de chat, sem teste de saude nem filtro de plano
   // modelos que nao entram (aleatorios, Llama, Grok...)
const XFIELD = Object.fromEntries(Object.entries(XPROV).map(([p, v]) => [p, v[0]])), XBASE = Object.fromEntries(Object.entries(XPROV).map(([p, v]) => [p, v[1]]));
let tkFreeSet = null, tkPrice = {};
async function tkFree() {   // TokenReply: so os gratis (model_ratio 0); a tabela de precos e publica
    if (tkFreeSet) return tkFreeSet;
    try { const d = await getJson(TK_URL.replace(/\/v1$/, '') + '/api/pricing', {}, 20000, 'O TokenReply'); const ok = (d.data || []).filter(x => x.access_tier === 'free' || x.access_tier === 'weekly_featured'); tkFreeSet = new Set(ok.map(x => x.model_name)); ok.forEach(x => { const r = Number(x.model_ratio || 0); tkPrice[x.model_name] = [r * 2e-6, r * Number(x.completion_ratio || 1) * 2e-6]; }); } catch (e) { return new Set(); }
    return tkFreeSet;
}
async function extraRaw(p, cfg) {
    const c = cache[p] || (cache[p] = { t: 0, v: null }); if (c.v && now() - c.t < 3600) return c.v;
    const list = [];
    for (const m of await oaiModels(XBASE[p], cfg[XFIELD[p]])) {
        if (m.id && unlocked(cfg, lockName(p))) { list.push({ id: String(m.id), name: m.name || m.display_name || String(m.id), ctx: m.context_window || m.max_context_tokens || m.context_length || 128000, vision: false, unlocked: true }); continue; }
        if (/mythomax|celeris|isign|lfm/i.test(String(m.id || ''))) continue;
        const id = String(m.id || ''); if (!id) continue;
        const kind = XKIND[p] || 'openai';
        if (kind === 'ac') { const caps = m.capabilities || []; if (m.tier !== 'free' || !caps.includes('chat') || XEX().test(id)) continue; list.push({ id, name: id.split('/').pop(), ctx: m.context_window || 128000, vision: caps.includes('multimodal') }); }
        else if (kind === 'ah') { if (!/(^|[-:/])free$/.test(id) || XEX().test(id)) continue; list.push({ id, name: id.split('/').pop(), ctx: 128000, vision: false }); }
        else if (kind === 'vd') { if (!(m.endpoints || []).includes('/v1/chat/completions') || !(m.plan_requirements || ['free']).includes('free') || /gemma/i.test(id) || XNONCHAT.test(id)) continue; if (m.supports_streaming === false) noStream.add(XBASE[p] + '|' + id); list.push({ id, name: id, ctx: m.max_context_tokens || 128000, vision: false, cin: m.input_multiplier || 0, cout: m.output_multiplier || 0, cbase: m.base_cost || 0 }); }
        else if (kind === 'tk') { if (!(await tkFree()).has(id) || XNONCHAT.test(id) || /grok/i.test(id)) continue; list.push({ id, name: id.split('/').pop(), ctx: 128000, vision: false, cin: (tkPrice[id] || [0, 0])[0], cout: (tkPrice[id] || [0, 0])[1] }); }
        else if (kind === 'px') { if (m.type !== 'chat.completions' || XNONCHAT.test(id)) continue; list.push({ id, name: m.name || id, ctx: m.max_context_tokens || 128000, vision: !!m.supports_vision }); }
        else if (kind !== 'lr') { if (p === 'nx' && !/(gemma|gemini|claude|gpt|kimi|mistral|nemotron|qwen|deepseek|minimax|mimo|mercury)/i.test(id)) continue; if (XNONCHAT.test(id) || (m.type != null && !['chat', 'chat.completions', 'language'].includes(m.type))) continue; list.push({ id, name: m.name || m.display_name || id.split('/').pop(), ctx: m.context_window || m.max_context_tokens || m.context_length || 128000, vision: false }); }
        else { if (!id.endsWith(':free') || m.type !== 'chat' || XNONCHAT.test(id)) continue; list.push({ id, name: m.display_name || id, ctx: m.context_window || 128000, vision: !!(m.capabilities || {}).vision }); }
    }
    list.sort((a, b) => a.id < b.id ? -1 : 1); c.v = list; c.t = now(); return list;
}
async function healthTest(p, id, cfg) {   // 1 pedido de verdade: ok se vier texto (modelos que pensam precisam de espaco: 512 tokens)
    const t0 = now();
    try {
        const r = await fetchT(XBASE[p] + '/chat/completions', { method: 'POST', headers: bearer(cfg[XFIELD[p]]), body: JSON.stringify({ model: id, messages: [{ role: 'user', content: 'Responda so a palavra: ok' }], max_tokens: 512, stream: false }) }, 90000, 'O provedor');
        if (!r.ok) { const body = await r.text().catch(() => ''); if (r.status === 429 || (r.status === 403 && /ate limit|oncurrent/.test(body))) return { ok: null }; return { ok: false, ms: Math.round((now() - t0) * 1000), err: 'HTTP ' + r.status }; }
        const j = await r.json().catch(() => ({})), m = ((j.choices || [{}])[0] || {}).message || {};
        const txt = String(m.content || m.reasoning_content || m.reasoning || '').trim();
        if (/^\[Error/.test(txt)) return { ok: false, ms: Math.round((now() - t0) * 1000), err: txt.slice(0, 80) };   // gateway que devolve o erro do provedor como se fosse a resposta (ex.: Nexus/GLM)
        return txt ? { ok: true, ms: Math.round((now() - t0) * 1000) } : { ok: false, ms: Math.round((now() - t0) * 1000), err: 'resposta vazia' };
    } catch (e) { return { ok: false, ms: 0, err: String(e.message || e).slice(0, 80) }; }
}
let healthRunning = false;
async function healthCycle() {   // reconfere os que falharam + 12 dos outros; falhou duas vezes seguidas = some da lista
    if (healthRunning || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return; healthRunning = true;
    try {
        const cfg = await loadConfig(), health = await kv.rawGet('health', {}), gap = Object.fromEntries(Object.entries(XPROV).map(([p, v]) => [p, v[3]]));
        for (const p of Object.keys(XPROV)) {
            if (!cfg[XFIELD[p]] || SHOW_ALL.has(p)) continue; let ids; try { ids = (await extraRaw(p, cfg)).map(m => m.id); } catch (e) { continue; }
            const bad = ids.filter(i => (health[p + ':' + i] || {}).ok === false), rest = ids.filter(i => !bad.includes(i)).sort((a, b) => ((health[p + ':' + a] || {}).ts || 0) - ((health[p + ':' + b] || {}).ts || 0)).slice(0, 12);
            for (const id of bad.concat(rest)) {
                if (Object.keys(stops).length) { healthRunning = false; return; }   // conversando: nao disputa o limite de pedidos
                let r = await healthTest(p, id, cfg); if (r.ok === false) { await sleep(gap[p]); r = await healthTest(p, id, cfg); }
                if (r.ok === null) { await sleep(gap[p] + 4000); continue; }
                health[p + ':' + id] = { ok: !!r.ok, ts: now(), ms: r.ms || 0, err: r.err || '' }; await kv.rawSet('health', health); await sleep(gap[p]);
            }
        }
    } finally { healthRunning = false; }
}
if (typeof setInterval !== 'undefined') { setTimeout(() => { healthCycle(); setInterval(healthCycle, 600000); }, 30000); }
window.__lumeHealthCycle = healthCycle;
window.__lumeOaiFail = (...a) => oaiFail(...a);   // so para os testes

// ---------------------------------------------------------------- estatisticas
async function recordEvent(ev) { const s = await kv.get('stats', { events: [] }); s.events.push(Object.assign({ ts: now() }, ev)); if (s.events.length > 5000) s.events = s.events.slice(-5000); await kv.set('stats', s); }
async function buildStats(days) {
    const t = now(), all = (await kv.get('stats', { events: [] })).events, evs = all.filter(e => e.ts >= t - days * 86400 && !e.user);
    const models = {}, daily = {}, tot = { requests: 0, tokens: 0, seconds: 0, pollen: 0 }, day = ts => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    for (const e of evs) {
        if (e.type !== 'chat') continue;
        const d = daily[day(e.ts)] || (daily[day(e.ts)] = { requests: 0, tokens: 0, exa_cost: 0, pollen: 0 }), m = models[e.model || '?'] || (models[e.model || '?'] = { requests: 0, tokens: 0, seconds: 0, best_tps: 0, cloud: !!e.cloud });
        const tk = e.tokens || 0, sec = e.seconds || 0; m.requests++; m.tokens += tk; m.seconds += sec; if (sec > 0.2 && tk) m.best_tps = Math.max(m.best_tps, tk / sec);
        const pl = e.pollen || 0; d.pollen += pl; m.pollen = (m.pollen || 0) + pl; tot.pollen += pl; d.requests++; d.tokens += tk; tot.requests++; tot.tokens += tk; tot.seconds += sec;
    }
    Object.values(models).forEach(m => { m.avg_tps = m.seconds > 0 ? m.tokens / m.seconds : 0; });
    const series = []; for (let i = Math.min(days, 14) - 1; i >= 0; i--) { const k = day(t - i * 86400); series.push(Object.assign({ day: k }, daily[k] || { requests: 0, tokens: 0, exa_cost: 0, pollen: 0 })); }
    const z = () => ({ requests: 0, seconds: 0, tokens: 0 });
    return { days, totals: tot, models, exa: { searches: 0, reads: 0, cost: 0 }, series, since: evs.length ? Math.min(...evs.map(e => e.ts)) : null, ollama: { h5: z(), d7: z(), month: {}, local: z() } };
}

// ---------------------------------------------------------------- chat: leitura do SSE (formato OpenAI)
const EFFORT_ORDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'], polEffortOk = {};
function nearEffort(want, allowed) {
    allowed = EFFORT_ORDER.filter(a => allowed.includes(a)); if (!allowed.length) return null; if (allowed.includes(want)) return want;
    const wi = EFFORT_ORDER.includes(want) ? EFFORT_ORDER.indexOf(want) : 3;
    return allowed.slice().sort((a, b) => Math.abs(EFFORT_ORDER.indexOf(a) - wi) - Math.abs(EFFORT_ORDER.indexOf(b) - wi) || EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b))[0];
}
async function readTimed(reader, ms) {
    let t; const to = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`O provedor parou de responder (sem dados por ${Math.round(ms / 1000)} s).`)), ms); });
    try { return await Promise.race([reader.read(), to]); } finally { clearTimeout(t); }
}
async function* sseChat(resp, t0, errMap, firstMs, idleMs) {
    const reader = resp.body.getReader(), dec = new TextDecoder(); let buf = '', first = 0, usage = null, cut = false, started = false, done = false; const extra = [];   // extra: linhas que nao sao SSE (JSON de erro ou resposta inteira com status 200)
    try {
        while (!done) {
            const { value, done: end } = await readTimed(reader, started ? (idleMs || 60000) : (firstMs || 60000)); started = true;
            if (end) break; buf += dec.decode(value, { stream: true });
            let nl; while ((nl = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
                if (!line.startsWith('data:')) { if (line && !line.startsWith(':') && extra.join('').length < 20000) extra.push(line); continue; } const d = line.slice(5).trim(); if (d === '[DONE]') { done = true; break; }
                let j; try { j = JSON.parse(d); } catch (e) { continue; }
                if (j.error) { const e = typeof j.error === 'object' ? j.error : { message: j.error }; throw new Error((errMap && errMap[e.code]) || String(e.message || JSON.stringify(e)).slice(0, 200)); }
                if (j.usage) usage = j.usage;
                for (const ch of j.choices || []) {
                    const delta = ch.delta || {}, rs = delta.reasoning || delta.reasoning_content;
                    if (rs != null && rs !== '') { first = first || now(); yield ['thinking', String(rs)]; }
                    if (delta.content != null && delta.content !== '') { first = first || now(); yield ['content', String(delta.content)]; }
                    if (ch.finish_reason === 'length') cut = true;
                }
            }
        }
    } finally { try { reader.cancel(); } catch (e) { /* ja fechou */ } }
    if (!first && !usage) {   // nada chegou como stream: o corpo e um JSON de erro, a resposta inteira ou vazio
        const body = extra.join('') + buf.trim(); let j = null; try { j = JSON.parse(body); } catch (e) { /* nao e JSON */ }
        if (j && j.error) { const e = typeof j.error === 'object' ? j.error : { message: j.error }; throw new Error((errMap && errMap[e.code]) || String(e.message || JSON.stringify(e)).slice(0, 200)); }
        const m = (j && j.choices && j.choices[0] && j.choices[0].message) || {};
        if (m.reasoning_content || m.reasoning) yield ['thinking', String(m.reasoning_content || m.reasoning)];
        if (m.content) { yield ['content', String(m.content)]; return; }
        throw new Error('O provedor respondeu vazio' + (body ? ': ' + body.slice(0, 150) : ' (sem texto)') + '. Tente de novo ou escolha outro modelo.');
    }
    if (cut) yield ['content', '\n\n[Cortado: o modelo atingiu o limite de tokens da resposta]'];
    if (usage && usage.completion_tokens) {
        const t = now(), win = Math.max(0.001, t - (first || t0)), total = Math.max(0.001, t - t0), burst = !!first && win < 0.25;
        const gen = (burst || usage.completion_tokens / win > 2500) ? total : win;
        yield ['stats', { tokens: usage.completion_tokens, seconds: gen, buffered: gen === total, limits: null, prompt_tokens: usage.prompt_tokens || 0, prompt_seconds: first ? first - t0 : 0, load_seconds: 0, total_seconds: total }];
    }
}
// ---- voz (Pollinations): STT = fala -> texto, TTS = texto -> fala
const STT_MODELS = ['openai/whisper-large-v3', 'openai/gpt-transcribe', 'microsoft/mai-transcribe-2'], TTS_MODELS = ['openai/tts-1', 'openai/tts-1-hd', 'microsoft/mai-voice-2.1', 'microsoft/mai-voice-2.1-flash'];
const IMG_MODELS = ['tongyi-mai/z-image-turbo', 'black-forest-labs/flux.1.1-pro', 'microsoft/mai-image-2.6-flash', 'microsoft/mai-image-2.6'], IMG_SIZES = { quadrada: [1024, 1024], retrato: [832, 1216], paisagem: [1216, 832] };
const IMG_EDIT_MODELS = ['black-forest-labs/flux.1-kontext-pro', 'microsoft/mai-image-2.6-flash', 'black-forest-labs/flux.2-klein-4b'];
const POL_AUDIO_FAIL = { 401: 'Chave do Pollinations invalida (401).', 402: 'Saldo de pollen insuficiente (402).', 403: 'A chave do Pollinations nao tem permissao (403).', 429: 'Limite do Pollinations atingido (429). Espere um pouco.' };
let _imgm = { t: 0, list: [] };
const IMG_TOKENS_EST = 1300;   // modelo que cobra por token gasta uns 1300 tokens por imagem 1024x1024 (estimativa)
const imgPrice = m => {   // [pollen estimado por imagem ou null, texto]
    const pr = m.pricing || {}, p = Number(pr.completionImageTokens); if (pr.completionImageTokens == null || !isFinite(p)) return [null, 'preco nao informado'];
    if (p === 0) return [0, 'gratis'];
    const u = (m.pricing_units || {}).completionImageTokens || {};
    if (m.flat_rate) { if (u.unit === 'megapixel') { const est = p * Number(u.quantity || 1); return [est, '~' + Number(est.toPrecision(3)) + ' pollen por megapixel']; } return [p, Number(p.toPrecision(3)) + ' pollen por imagem']; }
    const est = p * IMG_TOKENS_EST; return [est, '~' + Number(est.toPrecision(3)) + ' pollen por imagem (cobra por token, varia)'];
};
async function imageModels(force) {   // todos os modelos de imagem do Pollinations, com preco e descricao prontos (igual ao app.py)
    if (!force && _imgm.list.length && Date.now() - _imgm.t < 1200000) return _imgm.list;
    const r = await fetchT(POL_API + '/image/models', { headers: { Accept: 'application/json' } }, 30000, 'O Pollinations'); const data = await r.json(); const out = [];
    for (const m of (Array.isArray(data) ? data : [])) {
        if (!m.name || !(m.output_modalities || ['image']).includes('image')) continue;
        const [est, txt] = imgPrice(m), h = m.health || {};
        out.push({ id: m.name, title: m.title || m.name, desc: String(m.description || '').replace(/\s*More at https?:\/\/\S+/, '').trim().slice(0, 300), pub: m.publisher || '', community: !!m.community, paid: !!m.paid_only, status: h.status || 'unknown', ok: Math.round(Number(h.success_rate || 0)), edit: (m.input_modalities || []).includes('image'), price: est, priceTxt: txt });
    }
    const rank = { healthy: 0, degraded: 1, unknown: 2, down: 3 };
    out.sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2) || a.paid - b.paid || (a.price ?? 9e9) - (b.price ?? 9e9) || a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
    if (out.length) _imgm = { t: Date.now(), list: out };
    return out;
}
async function imgPickModel(model, edit) {
    model = String(model || ''); const def = edit ? IMG_EDIT_MODELS[0] : IMG_MODELS[0];
    let lst = []; try { lst = await imageModels(); } catch (e) { /* sem lista: aceita o id se tiver cara de modelo */ }
    if (lst.length) return lst.some(m => m.id === model && (m.edit || !edit)) ? model : def;
    return /^[\w.\-/:]{3,120}$/.test(model) ? model : def;
}
async function polAudioPost(path, body, contentType, method = 'POST', timeoutMs = 60000) {
    const cfg = await loadConfig(), keys = [...new Set([(cfg.pollinations_api_key || '').trim()].concat(String(cfg.pollinations_api_key_backup || '').split(/[\s,;]+/)).filter(Boolean))];
    if (!keys.length) throw new Error('Precisa da chave do Pollinations (Configuracoes > Chaves de API).');
    let last = null;
    for (const k of keys) {
        const headers = { Authorization: 'Bearer ' + k }; if (contentType) headers['Content-Type'] = contentType;
        const r = await fetchT(POL_API + path, method === 'POST' ? { method, headers, body } : { method, headers }, timeoutMs, 'O Pollinations');
        if (r.ok) return r;
        const { msg } = await errMsg(r, 200); last = new Error(POL_AUDIO_FAIL[r.status] || ('Pollinations respondeu ' + r.status + ': ' + msg));
        if (![401, 402, 403, 429].includes(r.status)) break;
    }
    throw last;
}
const toOai = messages => messages.map(m => (m.images && m.images.length && m.role === 'user')
    ? { role: 'user', content: [{ type: 'text', text: m.content }].concat(m.images.map(b => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b } }))) }
    : { role: m.role, content: m.content });

const HTTP_ERR = {
    pol: { 401: 'Chave do Pollinations invalida (401). Confira a chave em Configuracoes.', 403: 'A chave do Pollinations nao tem permissao (403).', 402: 'Saldo de pollen insuficiente (402). Ganhe pollen nas missoes ou compre mais.', 429: 'Limite do Pollinations atingido (429). Espere um pouco.' },
    or: { 401: 'Chave do OpenRouter invalida (401). Confira a chave em Configuracoes.', 402: 'O OpenRouter pediu credito (402): este modelo nao e gratis para a sua conta.', 429: 'Limite do plano gratis do OpenRouter atingido (429). Espere um pouco ou tente amanha.', 404: 'O OpenRouter nao achou esse modelo (404): talvez ele saiu da lista gratis.' },
};
// FreeTheAI: cada modelo vem de um "provedor" que precisa ser SEGUIDO no site (freetheai.org/providers/NOME); sem seguir, o pedido volta 403. Igual ao app.py: aprende pelo erro e esconde por 12 h.
const FOLLOW_TTL = 12 * 3600;
async function followLearn(kind, name) { try { const d = await kv.rawGet('follow', {}); (d[kind] = d[kind] || {})[String(name).toLowerCase()] = now(); await kv.rawSet('follow', d); } catch (e) { /* sem armazenamento */ } }
function followHidden(d, mid) { const t = now(), owner = mid.includes('/') ? mid.split('/')[0].toLowerCase() : ''; return t - ((d.model || {})[mid.toLowerCase()] || 0) < FOLLOW_TTL || !!(owner && t - ((d.owner || {})[owner] || 0) < FOLLOW_TTL); }
function oaiFail(label, code, body, msg, model) {
    const mf = /You don't follow (\w+)\. Follow it at (\S+) to use/.exec(msg);
    if (code === 403 && mf) { followLearn('owner', mf[1]); throw new Error(`${label}: voce nao segue o provedor ${mf[1]} no FreeTheAI, entao nao pode usar este modelo. Siga (e de graca) em ${mf[2]} e tente de novo. Escondi os modelos desse provedor da lista por 12 h; os outros continuam.`); }
    if (code === 403 && /No provider you follow serves/.test(msg)) { if (model) followLearn('model', model); throw new Error(`${label}: nenhum provedor que voce segue tem este modelo. Siga um em https://freetheai.org/providers (ou adicione o modelo a sua chave em https://freetheai.org/dashboard/api-keys). Escondi este modelo da lista por 12 h.`); }
    if (code === 404 && model && /freetheai/i.test(label) && /not found/.test(msg)) { followLearn('model', model); throw new Error(`${label}: o FreeTheAI listou o modelo ${model}, mas na hora de usar respondeu que ele nao existe (404). Escondi este modelo da lista por 12 h.`); }
    if (/credit card|customer_verification_required/.test(body)) throw new Error('A Vercel exige um cartao cadastrado na conta para usar o AI Gateway (mesmo nos modelos gratis). Adicione em vercel.com > AI Gateway.');
    if (code === 403 && /ate limit|oncurrent/.test(body)) throw new Error(`${label}: limite de pedidos. ${msg}`);
    if (code === 401 || code === 403) throw new Error(`${label}: chave invalida ou sem permissao (${code}). ${msg}`);
    if (code === 402) throw new Error(`${label}: sem saldo (402).`);
    if (code === 429) throw new Error(`${label}: limite de pedidos (429). ${msg}`);
    throw new Error(`${label} respondeu ${code}: ${msg}`);
}
const noStream = new Set();   // modelos que responderam "streaming nao suportado": a resposta passa a vir inteira
async function* oaiNonStream(model, messages, base, key, label, maxTokens, signal, t0) {
    const payload = { model, messages: toOai(messages), stream: false }; if (maxTokens) payload.max_tokens = +maxTokens;
    const r = await fetchT(base + '/chat/completions', { method: 'POST', headers: bearer(key), body: JSON.stringify(payload), signal }, 120000, label);
    if (!r.ok) { const { body, msg } = await errMsg(r); oaiFail(label, r.status, body, msg, model); }
    const j = await r.json().catch(() => ({})), m = ((j.choices || [{}])[0] || {}).message || {}, think = m.reasoning_content || m.reasoning;
    if (think) yield ['thinking', String(think)]; if (m.content) yield ['content', String(m.content)];
    const u = j.usage || {}, total = Math.max(0.001, now() - t0);
    if (u.completion_tokens) yield ['stats', { tokens: u.completion_tokens, seconds: total, buffered: true, limits: null, prompt_tokens: u.prompt_tokens || 0, prompt_seconds: 0, load_seconds: 0, total_seconds: total }];
}
async function* streamOaiCompat(model, messages, base, key, label, maxTokens, signal) {
    key = (key || '').trim(); if (!key) throw new Error(`${label} sem chave. Abra Configuracoes e cole a chave.`);
    const payload = { model, messages: toOai(messages), stream: true, stream_options: { include_usage: true } }; if (maxTokens) payload.max_tokens = +maxTokens;
    const t0 = now();
    if (noStream.has(base + '|' + model)) { yield* oaiNonStream(model, messages, base, key, label, maxTokens, signal, t0); return; }
    for (let attempt = 0; attempt < 3; attempt++) {
        const r = await fetchT(base + '/chat/completions', { method: 'POST', headers: bearer(key), body: JSON.stringify(payload), signal }, 45000, label);
        if (r.ok) { yield* sseChat(r, t0, {}); return; }
        const { body, msg } = await errMsg(r);
        if (r.status === 400 && /treaming is not supported/.test(body)) { noStream.add(base + '|' + model); yield ['status', 'Este modelo nao aceita streaming: a resposta chega inteira']; yield* oaiNonStream(model, messages, base, key, label, maxTokens, signal, t0); return; }
        if ((r.status === 429 || (r.status === 403 && /ate limit|oncurrent/.test(body))) && attempt < 2) { let wait = parseFloat(r.headers.get('Retry-After') || (/[Rr]etry after (\d+(?:\.\d+)?)/.exec(msg) || /\((\d+(?:\.\d+)?) seconds/.exec(msg) || [0, 1])[1]) || 1; yield ['status', `Limite de pedidos; esperando ${Math.min(wait, 8).toFixed(0)} s`]; await sleep(Math.min(wait, 8) * 1000 + 300); continue; }
        oaiFail(label, r.status, body, msg, model);
    }
}
async function* streamPollinations(model, messages, think, cfg, maxTokens, effort, signal) {
    const key = (cfg.pollinations_api_key || '').trim(); if (!key) throw new Error('Chave do Pollinations nao configurada. Abra Configuracoes e cole sua chave.');
    const sl = model.slice(4); if (!/^[\w.\-/:]+$/.test(sl)) throw new Error('Modelo do Pollinations invalido.');
    const payload = { model: sl, messages: toOai(messages), stream: true, stream_options: { include_usage: true } }; if (maxTokens) payload.max_tokens = +maxTokens;
    const cat = await polCatalog(key).catch(() => null), m = cat && cat[sl];
    const useEffort = m ? (m.supported_parameters || []).includes('reasoning_effort') : (/(^|\/)gpt-[56]/.test(sl) && !/oss|codex/.test(sl));
    if (useEffort) { const want = EFFORT_ORDER.includes(effort) ? effort : (think ? 'medium' : 'none'), known = polEffortOk[sl] || (cfg.pol_effort_ok || {})[sl]; payload.reasoning_effort = (known ? nearEffort(want, known) : want) || want; }
    let plain = null; if (cfg.pol_prompt_cache !== false && polCachePrice(m) > 0) { plain = payload.messages; polCacheHints(payload, sl); }
    const t0 = now();
    for (let attempt = 0; attempt < 4; attempt++) {
        const r = await fetchT(POL_API + '/v1/chat/completions', { method: 'POST', headers: bearer(key), body: JSON.stringify(payload), signal }, 45000, 'O Pollinations');
        if (r.ok) { yield* sseChat(r, t0, {}); return; }
        const { body, msg } = await errMsg(r, 200);
        if (r.status === 429 && attempt < 2) { const wait = Math.min(15, parseFloat(r.headers.get('Retry-After') || 3) || 3); yield ['status', `Limite de pedidos do provedor; esperando ${wait.toFixed(0)} s`]; await sleep(wait * 1000); continue; }
        if (([500, 502, 503, 504, 520, 521, 522, 523, 524, 530].includes(r.status) || body.includes('DEPLOYMENT_NOT_FOUND')) && attempt < 3) { yield ['status', `O provedor falhou (${r.status}); tentando de novo (${attempt + 1}/3)`]; await sleep(2 ** attempt * 1000); continue; }
        if (r.status === 400 && payload.prompt_cache_key && attempt < 3 && /cache/i.test(body)) { delete payload.prompt_cache_key; payload.messages = plain; continue; }
        if (r.status === 400 && payload.reasoning_effort && attempt < 2) {
            const mm = /upported values are:?([^."]*)/.exec(body), ok = mm ? (mm[1].match(/'(\w+)'/g) || []).map(x => x.replace(/'/g, '')).filter(x => EFFORT_ORDER.includes(x)) : [];
            if (ok.length) { rememberEfforts(sl, ok); payload.reasoning_effort = nearEffort(payload.reasoning_effort, ok); } else delete payload.reasoning_effort; continue;
        }
        throw new Error(HTTP_ERR.pol[r.status] || `Pollinations respondeu ${r.status}: ${msg}`);
    }
}
async function* streamOpenrouter(model, messages, think, cfg, maxTokens, signal) {
    const key = cfg.openrouter_api_key || ''; if (!key) throw new Error('Chave do OpenRouter nao configurada. Abra Configuracoes e cole sua chave.');
    const sl = model.slice(3), payload = { model: sl, messages: toOai(messages), stream: true, stream_options: { include_usage: true } }; if (maxTokens) payload.max_tokens = +maxTokens; if (think) payload.reasoning = { enabled: true };
    const headers = bearer(key, { 'HTTP-Referer': 'https://github.com/marioondc9426/Lume', 'X-Title': 'Lume' }), t0 = now();
    for (let attempt = 0; attempt < 2; attempt++) {
        const r = await fetchT(OR_URL + '/chat/completions', { method: 'POST', headers, body: JSON.stringify(payload), signal }, 45000, 'O OpenRouter');
        if (r.ok) { yield* sseChat(r, t0, HTTP_ERR.or); return; }
        const body = await r.text().catch(() => '');
        if (attempt === 0 && payload.reasoning && r.status === 400) { delete payload.reasoning; continue; }
        throw new Error(HTTP_ERR.or[r.status] || `OpenRouter respondeu ${r.status}: ${body.slice(0, 200)}`);
    }
}
async function* streamGroq(model, messages, cfg, maxTokens, signal) {
    const key = (cfg.groq_api_key || '').trim(); if (!key) throw new Error('Chave do Groq nao configurada. Abra Configuracoes e cole sua chave.');
    const payload = { model: model.replace('groq-', ''), messages: messages.map(m => ({ role: m.role, content: m.content })), stream: true, stream_options: { include_usage: true } }; if (maxTokens) payload.max_tokens = +maxTokens;
    const r = await fetchT(GROQ_URL + '/chat/completions', { method: 'POST', headers: bearer(key), body: JSON.stringify(payload), signal }, 45000, 'O Groq');
    if (!r.ok) {
        const { msg } = await errMsg(r, 300), wait = r.headers.get('retry-after');
        if (r.status === 429) throw new Error(`Limite do Groq atingido (tokens por minuto ou pedidos por dia)${wait ? `. Tente de novo em ${wait} s` : ''}. ${msg}`);
        if (r.status === 401 || r.status === 403) throw new Error('Chave do Groq invalida ou sem permissao. Confira em Configuracoes.');
        throw new Error(`Groq respondeu ${r.status}: ${msg}`);
    }
    yield* sseChat(r, now(), {});
}
async function* streamTomdacat(model, messages, cfg, maxTokens, signal) {
    const key = (cfg.tomdacat_api_key || '').trim(); if (!key) throw new Error('Chave do tomdacat nao configurada. Abra Configuracoes e cole sua chave.');
    const payload = { model: model.slice(4), messages: toOai(messages), stream: true, stream_options: { include_usage: true } }; if (maxTokens) payload.max_tokens = +maxTokens;
    const r = await fetchT(TDC_URL + '/v1/chat/completions', { method: 'POST', headers: bearer(key), body: JSON.stringify(payload), signal }, 45000, 'O tomdacat');
    if (!r.ok) {
        const { msg } = await errMsg(r, 200);
        if (r.status === 401 || r.status === 403) throw new Error('Chave do tomdacat invalida ou sem permissao. Confira em Configuracoes.');
        if (r.status === 402) throw new Error('Os creditos do tomdacat acabaram (402).');
        if (r.status === 429) throw new Error(`Limite de pedidos do tomdacat (429)${msg ? ': ' + msg : ''}`);
        throw new Error(`O tomdacat respondeu ${r.status}: ${msg}`);
    }
    yield* sseChat(r, now(), {});
}
const isOllamaCloud = m => /(:|-)cloud$/.test(m || '');
async function* streamOllamaCloud(model, messages, think, numCtx, maxTokens, signal) {
    // modelos "Nuvem Ollama": a API da nuvem (ollama.com) com a chave da conta do Ollama; o nome na nuvem nao leva o "-cloud"
    const key = String(await kv.get('ollama_key', '') || '').trim();
    if (!key) throw new Error('Este modelo e da Nuvem Ollama. Entre com o Ollama em Configuracoes > Chaves de API > "Logar com o Ollama" (crie a chave em ollama.com/settings/keys).');
    const names = [...new Set([model.replace(/-cloud$/, ''), model.replace(/:cloud$/, ''), model.replace(/:cloud$/, ':latest')])];
    let lastErr = null;
    for (const name of names) {
        let got = false;
        try { for await (const ev of streamOllama(name, messages, think, numCtx, maxTokens, {}, signal, { base: 'https://ollama.com', headers: { Authorization: 'Bearer ' + key }, label: 'A nuvem do Ollama' })) { got = true; yield ev; } return; }
        catch (e) { if (got || e.status !== 404) throw e; lastErr = e; }
    }
    throw lastErr || new Error('A nuvem do Ollama nao achou este modelo.');
}
async function* streamOllama(model, messages, think, numCtx, maxTokens, cfg, signal, via) {
    const base = via ? via.base : (cfg.ollama_url || '').trim().replace(/\/+$/, '');
    if (!base) throw new Error('Este modelo roda no Ollama de um PC. Em Configuracoes > Ollama no PC, coloque o endereco do seu PC (ex.: http://192.168.0.10:11434). Os modelos da nuvem funcionam sem PC.');
    const payload = { model, messages, stream: true }; if (think) payload.think = true;
    const opts = {}; if (numCtx) opts.num_ctx = +numCtx; if (maxTokens) opts.num_predict = +maxTokens; if (Object.keys(opts).length) payload.options = opts;
    const r = await fetchT(base + '/api/chat', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, via ? via.headers : {}), body: JSON.stringify(payload), signal }, 30000, via ? via.label : 'O Ollama do PC');
    if (!r.ok) {
        const txt = (await r.text().catch(() => '')).slice(0, 200), e = new Error(r.status === 401 || r.status === 403 ? 'A chave do Ollama nao foi aceita (' + r.status + '). Entre de novo em Configuracoes > Chaves de API.' : `O Ollama respondeu ${r.status}: ${txt}`); e.status = r.status; throw e;
    }
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '', tFirst = null;
    try {
        for (;;) {
            const { value, done } = await readTimed(reader, 300000); if (done) break; buf += dec.decode(value, { stream: true });
            let nl; while ((nl = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1); if (!line) continue; let d; try { d = JSON.parse(line); } catch (e) { continue; }
                if (d.error) throw new Error(String(d.error).slice(0, 200));
                const m = d.message || {}; if ((m.thinking || m.content) && tFirst == null) tFirst = now();
                if (m.thinking) yield ['thinking', m.thinking]; if (m.content) yield ['content', m.content];
                if (d.done && d.eval_count) {
                    if (d.eval_duration) yield ['stats', { tokens: d.eval_count, seconds: d.eval_duration / 1e9, prompt_tokens: d.prompt_eval_count || 0, prompt_seconds: (d.prompt_eval_duration || 0) / 1e9, load_seconds: (d.load_duration || 0) / 1e9, total_seconds: (d.total_duration || 0) / 1e9 }];
                    else if (tFirst) yield ['stats', { tokens: d.eval_count, seconds: Math.max(0.001, now() - tFirst), prompt_tokens: d.prompt_eval_count || 0, prompt_seconds: 0, load_seconds: 0, total_seconds: (d.total_duration || 0) / 1e9 }];
                }
            }
        }
    } finally { try { reader.cancel(); } catch (e) { /* ja fechou */ } }
}

// chaves de reserva: se a principal morrer antes de qualquer resposta, tenta a proxima (evita a que falhou por 10 min)
const KEY_FIELDS = [...Object.entries(XPROV).map(([p, v]) => [p + ':', v[0]]), ['pol:', 'pollinations_api_key'], ['tdc:', 'tomdacat_api_key'], ['vc:', 'vercel_api_key'], ['l7:', 'llm7_api_key'], ['or:', 'openrouter_api_key'], ['groq', 'groq_api_key']];
const KEY_FAIL = /\b(401|402|403|429)\b|chave|saldo|pollen|credit|quota|limite|api key|unauthorized/i, badKeys = {};
function streamOnce(model, messages, o) {
    const { think, cfg, numCtx, maxTokens, effort, signal } = o;
    if (model.startsWith('pol:')) return streamPollinations(model, messages, think, cfg, maxTokens, effort, signal);
    if (model.startsWith('tdc:')) return streamTomdacat(model, messages, cfg, maxTokens, signal);
    if (model.startsWith('vc:')) return streamOaiCompat(model.slice(3), messages, VERCEL_URL, cfg.vercel_api_key, 'A Vercel', maxTokens, signal);
    if (model.startsWith('l7:')) return streamOaiCompat(model.slice(3), messages, LLM7_URL, cfg.llm7_api_key, 'O LLM7', maxTokens, signal);
    for (const [p, v] of Object.entries(XPROV)) if (model.startsWith(p + ':')) return streamOaiCompat(model.slice(p.length + 1), messages, v[1], cfg[v[0]], 'O ' + v[2], maxTokens, signal);
    if (model.startsWith('or:')) return streamOpenrouter(model, messages, think, cfg, maxTokens, signal);
    if (model.startsWith('cf:')) return (async function* () { throw new Error('O Cloudflare Workers AI ainda nao esta disponivel no iPhone. Use os outros provedores.'); })();
    if (model.startsWith('groq')) return streamGroq(model, messages, cfg, maxTokens, signal);
    if (isOllamaCloud(model)) return streamOllamaCloud(model, messages, think, numCtx, maxTokens, signal);
    return streamOllama(model, messages, think, numCtx, maxTokens, cfg, signal);
}
async function* streamModel(model, messages, o) {
    const hit = KEY_FIELDS.find(([pre]) => model.startsWith(pre)), field = hit && hit[1], cfg = o.cfg;
    const keys = field ? [...new Set([(cfg[field] || '').trim()].concat(String(cfg[field + '_backup'] || '').split(/[\s,;]+/)).filter(Boolean))] : [];
    if (!field || keys.length < 2) { yield* streamOnce(model, messages, o); return; }
    const t = now(), order = keys.filter(k => (badKeys[k] || 0) < t).concat(keys.filter(k => (badKeys[k] || 0) >= t));
    for (let i = 0; i < order.length; i++) {
        let got = false;
        try { for await (const ev of streamOnce(model, messages, Object.assign({}, o, { cfg: Object.assign({}, cfg, { [field]: order[i] }) }))) { if (ev[0] === 'content' || ev[0] === 'thinking') got = true; yield ev; } return; }
        catch (e) { if (got || i + 1 >= order.length || !KEY_FAIL.test(String(e.message))) throw e; badKeys[order[i]] = now() + 600; yield ['status', 'Chave principal falhou; usando a de reserva']; }
    }
}

// separa o raciocinio (<think>...</think>) da resposta, mesmo quando a tag chega partida em dois pedacos
class ThinkSplitter {
    constructor() { this.buf = ''; this.inThink = false; }
    feed(piece) {
        this.buf += piece; const out = [];
        for (;;) {
            const tag = this.inThink ? '</think>' : '<think>', i = this.buf.indexOf(tag);
            if (i >= 0) { if (i) out.push([this.inThink ? 'thinking' : 'content', this.buf.slice(0, i)]); this.buf = this.buf.slice(i + tag.length); this.inThink = !this.inThink; continue; }
            let keep = 0; for (let k = Math.min(tag.length - 1, this.buf.length); k > 0; k--) if (tag.startsWith(this.buf.slice(-k))) { keep = k; break; }
            const emit = this.buf.slice(0, this.buf.length - keep); if (emit) out.push([this.inThink ? 'thinking' : 'content', emit]); this.buf = this.buf.slice(this.buf.length - keep); return out;
        }
    }
    flush() { const o = this.buf ? [[this.inThink ? 'thinking' : 'content', this.buf]] : []; this.buf = ''; return o; }
}


// ---------------------------------------------------------------- /api/chat (uma linha JSON por evento, como o servidor Python)
const stops = {};
function handleChat(req) {
    const lang = req.lang === 'en' ? 'en' : 'pt', L = (pt, en) => lang === 'en' ? en : pt;
    const rid = String(req.rid || '').slice(0, 40) || Math.random().toString(36).slice(2, 12), ctl = new AbortController(); stops[rid] = ctl;
    const body = new ReadableStream({
        async start(c) {
            const emit = o => { try { c.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch (e) { /* aba fechada */ } };
            const send = (text, kind) => emit({ message: { role: 'assistant', [kind || 'content']: text } });
            const started = now(); let total = 0, tokens = 0, seconds = 0, prompt = 0; const model = req.model || '';
            try {
                const cfg = await loadConfig(); let messages = (req.messages || []).map(m => Object.assign({}, m));
                if (req.agent) { send(L('A aba Code (ferramentas no computador) precisa do PC e nao existe no iPhone. Use a aba Chat.', 'The Code tab (computer tools) needs a PC and is not available on iPhone. Use the Chat tab.')); return; }
                if (!messages.length || messages[0].role !== 'system') messages.unshift({ role: 'system', content: '' });
                if (CLOUD_PREFIX.test(model)) emit({ status: model.startsWith('vc:') ? 'Esperando a Vercel responder' : model.startsWith('l7:') ? 'Esperando o LLM7 responder' : model.startsWith('tdc:') ? 'Esperando o tomdacat responder' : model.startsWith('pol:') ? 'Esperando o Pollinations responder' : 'Conectando' });
                else emit({ status: isOllamaCloud(model) ? 'Conectando a nuvem do Ollama' : 'Conectando ao Ollama do PC' });
                if (!messages[0].content) messages.shift();
                const sp = new ThinkSplitter(); let full = '';
                for await (const [kind, piece] of streamModel(model, messages, { think: !!req.think, cfg, numCtx: req.num_ctx, maxTokens: null, effort: String(req.effort || '') || null, signal: ctl.signal })) {
                    if (ctl.signal.aborted) break;
                    if (kind === 'status') { emit({ status: piece }); continue; }
                    if (kind === 'thinking') { send(piece, 'thinking'); continue; }
                    if (kind === 'stats') { tokens += piece.tokens; seconds += piece.seconds; prompt += piece.prompt_tokens; emit({ stats: piece }); continue; }
                    for (const [k2, p2] of sp.feed(piece)) { if (k2 === 'thinking') send(p2, 'thinking'); else { full += p2; send(p2); } }
                }
                for (const [k2, p2] of sp.flush()) { if (k2 === 'thinking') send(p2, 'thinking'); else { full += p2; send(p2); } }
                total = full.length;
                if (ctl.signal.aborted) send(L('\n\n[Geracao parada]', '\n\n[Generation stopped]'));
                await recordEvent({ type: 'chat', model, cloud: CLOUD_PREFIX.test(model), tab: 'chat', tokens: tokens || Math.floor(total / 4), seconds: seconds || (now() - started), prompt_tokens: prompt, chars: total, pollen: polCost(model, prompt, tokens || Math.floor(total / 4)) });
            } catch (e) {
                if (!ctl.signal.aborted) { report('ERRO', 'chat ' + (typeof model === 'string' ? model : '?') + ': ' + (e.message || e)); send(L(`\n[Erro: ${e.message || e}]`, `\n[Error: ${e.message || e}]`)); }
            } finally { delete stops[rid]; try { c.close(); } catch (e) { /* ja fechou */ } }
        },
        cancel() { ctl.abort(); },
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
}

// ---------------------------------------------------------------- rotas
const SECRET_KEYS = ['feedback_url', 'feedback_key', 'groq_api_key', 'openrouter_api_key', 'pollinations_api_key', 'cloudflare_api_token', 'cloudflare_account_id', 'exa_api_key', 'tomdacat_api_key', 'vercel_api_key', 'llm7_api_key',
    'groq_api_key_backup', 'openrouter_api_key_backup', 'pollinations_api_key_backup', 'tomdacat_api_key_backup', 'vercel_api_key_backup', 'llm7_api_key_backup',
    'aichixia_api_key', 'aihubmix_api_key', 'literouter_api_key', 'paxsenix_api_key', 'voidai_api_key', 'tokenreply_api_key', 'tokenreply_api_key_backup', 'aichixia_api_key_backup', 'aihubmix_api_key_backup', 'literouter_api_key_backup', 'paxsenix_api_key_backup', 'voidai_api_key_backup'].concat(Object.values(XPROV).flatMap(v => [v[0], v[0] + '_backup']));   // + os campos de qualquer provedor novo do registro
const NOPE = () => json({ ok: false, error: 'Isto precisa do PC e nao existe no iPhone.' }, 400);
const listModels = (keyName, fn) => async () => {
    const cfg = await loadConfig(); if (!cfg[keyName]) return json({ saved: false, models: [] });
    try { return json({ saved: true, models: await fn(cfg) }); } catch (e) { return json({ saved: true, models: [], error: String(e.message || e).slice(0, 200) }); }
};
const ROUTES = {
    'GET /api/ping': () => json({ app: 'ai-thing', name: 'iPhone', password_required: false }),
    'GET /api/auth/status': () => json({ local: true, root: true, authed: true, role: 'owner', remote_enabled: false, allow_remote_code: false, password_required: false, version: VERSION, app_name: 'Lume', https_port: 0, secure: true, share_open: false, invite_required: false, ios: true }),
    'POST /api/auth/logout': () => json({ ok: true }),
    'GET /api/discover': () => json({ servers: [] }),
    'GET /api/router_log': u => json({ lines: LS.get('router_log', []).slice(-Math.max(1, Math.min(+u.searchParams.get('n') || 300, 2000))), file: '' }),   // o log do Lume Auto fica no aparelho (ultimas 600 linhas)
    'POST /api/router_log': (u, b) => {
        const old = LS.get('router_log', []), add = ((b && b.lines) || []).slice(0, 200).filter(l => l && typeof l === 'object').map(l => {
            const d = new Date(Number(l.t) || Date.now()), p2 = n => String(n).padStart(2, '0');
            return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + ' [' + (String(l.ev || 'info').toLowerCase().replace(/[^a-z_ -]/g, '').slice(0, 20) || 'info') + '] ' + String(l.msg || '').replace(/[\r\n]+/g, ' ').slice(0, 600);
        });
        LS.set('router_log', old.concat(add).slice(-600)); return json({ ok: add.length });
    },
    'POST /api/router_log_clear': () => { LS.set('router_log', []); return json({ ok: true }); },
    'GET /api/model_scores': async u => {   // nota de inteligencia e velocidade por modelo (Gratisfy/Artificial Analysis), guardada 24 h; so baixa, nao manda nada seu
        const old = LS.get('model_scores', null), refresh = u.searchParams.get('refresh') === '1';
        if (old && !refresh && Date.now() / 1000 - old.ts < 86400) return json(old);
        try {
            const r = await fetchT('https://gratisfy.xyz/api/benchmarks', { headers: { Accept: 'application/json' } }, 45000, 'O Gratisfy'); if (!r.ok) throw new Error('respondeu ' + r.status);
            const d = await r.json(), best = new Map();
            const keys = (...names) => { const out = new Set(); for (let n of names) { if (!n) continue; n = String(n).toLowerCase().replace(/\((?:free|max|xhigh|high|medium|low|default|reasoning|non-reasoning)[^)]*\)/g, ''); const base = n.split('/').pop().replace(/:(free|cloud|thinking|latest|beta)$/, ''); for (const v of [n, base]) { const k = v.replace(/[^a-z0-9]/g, ''); if (k.length >= 4) out.add(k); } } return out; };
            for (const row of [...(d.models || []), ...(d.benchmarkRows || [])]) {
                const b = row.benchmark || {}, i = b.intelligence; if (typeof i !== 'number') continue; const tps = typeof b.speed === 'number' ? b.speed : null;
                for (const k of keys(row.id, row.name, b.aaSlug, b.aaName, ...(row.sourceModelIds || []))) { const c = best.get(k); if (!c || i > c[0]) best.set(k, [i, tps]); }
            }
            const out = { ts: Date.now() / 1000, rows: [...best].map(([k, v]) => [k, v[0], v[1]]) }; LS.set('model_scores', out); return json(out);
        } catch (e) { if (old) return json(old); return json({ error: 'Nao consegui baixar as notas dos modelos (' + String(e.message || e).slice(0, 80) + ').' }, 502); }
    },
    'GET /api/pol_menu': async () => {
        const cfg = await loadConfig(), key = cfg.pollinations_api_key || '';
        try {
            cache.pol.cat = null; cache.lat.t = 0; const cat = await polCatalog(key), lat = await polLatency(key), out = [];
            for (const [mid, m] of Object.entries(cat)) {
                const pr = m.pricing || {}, hl = m.health || {}, price = ['promptTextTokens', 'completionTextTokens', 'promptImageTokens', 'completionImageTokens', 'completionAudioTokens', 'completionVideoTokens'].some(k => (+pr[k] || 0) > 0), quest = /quest/i.test(mid + ' ' + (m.title || ''));
                const [pin, pout] = polPrice(m);
                out.push({ id: mid, title: m.title || mid.split('/').pop(), category: m.category || (m.output_modalities || ['text']).join(','), owner: m.owned_by || '', community: !!m.community, success: hl.success_rate == null ? null : hl.success_rate, status: hl.status || '?', requests: hl.requests, p50: lat[mid] == null ? null : lat[mid],
                    free: !price && !m.paid_only, quest, paid: !!(price || m.paid_only) && !quest, pin, pout, outputs: m.output_modalities || ['text'] });
            }
            out.sort((a, b) => (b.success || 0) - (a.success || 0) || a.title.toLowerCase().localeCompare(b.title.toLowerCase())); return json({ models: out });
        } catch (e) { return json({ error: String(e.message || e).slice(0, 200), models: [] }); }
    },
    'POST /api/pol_effort_probe': async (u, b) => {
        const cfg = await loadConfig(), key = (cfg.pollinations_api_key || '').trim(), slug = String((b && b.model) || '');
        if (!key) return json({ error: 'Chave do Pollinations nao configurada.' });
        if (!/^[\w.\-/:]+$/.test(slug)) return json({ error: 'Modelo invalido.' });
        const ask = async lv => { const r = await fetchT(POL_API + '/v1/chat/completions', { method: 'POST', headers: bearer(key), body: JSON.stringify({ model: slug, messages: [{ role: 'user', content: '1' }], max_tokens: 1, reasoning_effort: lv }) }, 60000, 'O Pollinations'); return { code: r.status, txt: r.ok ? '' : await r.text().catch(() => '') }; };
        try {
            let a = await ask('lume_probe'); if ([401, 402, 403, 429].includes(a.code)) return json({ error: HTTP_ERR.pol[a.code] || 'Pollinations respondeu ' + a.code });
            const mm = /upported values are:?([^."]*)/.exec(a.txt); let levels = mm ? (mm[1].match(/'(\w+)'/g) || []).map(x => x.replace(/'/g, '')).filter(x => EFFORT_ORDER.includes(x)) : [], source = 'lista do proprio modelo';
            if (!levels.length) { source = 'teste um a um'; for (const lv of EFFORT_ORDER) { const r = await ask(lv); if ([401, 402, 403, 429].includes(r.code)) return json({ error: HTTP_ERR.pol[r.code] || 'Pollinations respondeu ' + r.code }); if (r.code === 200) levels.push(lv); } }
            if (levels.length) await rememberEfforts(slug, levels); return json({ ok: true, levels, source });
        } catch (e) { return json({ error: String(e.message || e).slice(0, 200) }); }
    },
    'GET /api/account_export': async u => {
        const all = u.searchParams.get('all') === '1', list = all ? [''].concat(LS.get('accounts', [])) : [ACCT], out = [];
        for (const n of list) { const pre = n ? 'a:' + n + ':' : ''; out.push({ name: n || 'Aparelho (sem conta)', owner: false, noaccount: !n, history: await kv.rawGet(pre + 'history', {}), state: await kv.rawGet(pre + 'state', {}) }); }
        return json({ format: 'lume-accounts', version: 1, exported: now(), accounts: out });
    },
    'POST /api/account_import': async (u, b) => {
        const data = b && b.data; if (!data || data.format !== 'lume-accounts' || !Array.isArray(data.accounts)) return json({ error: 'Esse arquivo nao e uma exportacao de contas do Lume.' }, 400);
        const done = [], names = LS.get('accounts', []);
        for (const a of data.accounts.slice(0, 50)) {
            if (!a || typeof a !== 'object') continue;
            const n = (a.owner || a.noaccount) ? ACCT : String(a.name || '').trim().replace(/\s+/g, ' ').slice(0, 40); const pre = n ? 'a:' + n + ':' : '';
            const h = mergeHistory(await kv.rawGet(pre + 'history', {}), a.history || {}); await kv.rawSet(pre + 'history', h);
            const old = await kv.rawGet(pre + 'state', {}), st = Object.assign({}, a.state || {}, old), mem = Array.isArray(old.memories) ? old.memories.slice() : [];
            for (const m of (a.state && a.state.memories) || []) if (!mem.some(x => JSON.stringify(x) === JSON.stringify(m))) mem.push(m);
            if (mem.length) st.memories = mem; await kv.rawSet(pre + 'state', st);
            if (n && !names.includes(n)) names.push(n); done.push({ name: n || 'Aparelho (sem conta)', chats: Object.keys(h).length });
        }
        LS.set('accounts', names); return json({ ok: true, imported: done });
    },
    'POST /api/feedback_send': async (u, b) => {   // repassa ao servidor lume-feedback; so o que o usuario escreveu (nunca chaves nem conversas)
        try {
            const cfg = await loadConfig(), url = String(cfg.feedback_url || '').trim().replace(/\/+$/, '');
            if (!/^https?:\/\//.test(url)) return json({ error: 'Configure o endereco do servidor de feedback primeiro.' }, 502);
            const body = { app: 'Lume' }; for (const k of ['category', 'message', 'contact', 'version', 'os', 'log', 'screenshot_b64']) body[k] = (b || {})[k];
            const headers = { 'Content-Type': 'application/json' }; if (cfg.feedback_key) headers['X-Feedback-Key'] = String(cfg.feedback_key);
            const r = await fetchT(url + '/api/feedback', { method: 'POST', headers, body: JSON.stringify(body) }, 20000, 'O servidor de feedback');
            const j = await r.json().catch(() => ({})); if (!r.ok) return json({ error: j.error || ('o servidor de feedback respondeu ' + r.status) }, 502);
            return json(j);
        } catch (e) { return json({ error: String(e.message || e).slice(0, 200) }, 502); }
    },
    'POST /api/config_import': async (u, b) => {   // so chaves de API e o endereco do Ollama; senha/sessoes nao existem aqui
        const src = b && b.config; if (!src || typeof src !== 'object') return json({ error: 'Esse arquivo nao e um config.json do Lume.' }, 400);
        const c = Object.assign({}, await loadConfig()); let n = 0, skipped = 0;
        for (const [k, v] of Object.entries(src)) { if ((SECRET_KEYS.includes(k) || k === 'ollama_url') && typeof v === 'string' && v.trim()) { if (c[k] !== v.trim()) { c[k] = v.trim(); n++; } } else skipped++; }
        await saveConfig(c); return json({ ok: true, imported: n, skipped });
    },
    'GET /api/account': () => json({ name: ACCT, accounts: LS.get('accounts', []) }),
    'POST /api/account/login': (u, b) => {
        const n = String((b && b.name) || '').trim().replace(/\s+/g, ' ').slice(0, 40); if (!n) { LS.set('account', ''); ACCT = ''; return json({ ok: true, name: '' }); }
        const list = LS.get('accounts', []); if (!list.includes(n)) list.push(n); LS.set('accounts', list); LS.set('account', n); ACCT = n; return json({ ok: true, name: n });
    },
    'POST /api/account/logout': () => { LS.set('account', ''); ACCT = ''; return json({ ok: true }); },
    'POST /api/account/delete': async (u, b) => {
        const n = String((b && b.name) || ''); if (!n) return json({ error: 'Conta invalida.' }, 400);
        for (const k of ACCT_KEYS) await kv.del('a:' + n + ':' + k);
        LS.set('accounts', LS.get('accounts', []).filter(x => x !== n)); if (ACCT === n) { LS.set('account', ''); ACCT = ''; } return json({ ok: true });
    },
    'GET /api/app_options': () => json({ frozen: true, start_with_terminal: false, terminal_open: false, start_with_windows: false, remote_enabled: false, tray: false, tray_available: false, auto_update_models: false, log_full: false, models_updated_at: 0, model_update: {} }),
    'POST /api/app_options': () => json({ ok: true }),
    'GET /api/usage': async () => json((await loadConfig()).usage || {}),
    'GET /api/image_models': async () => { try { return json({ models: await imageModels() }); } catch (e) { return json({ error: String(e.message || e).slice(0, 200) }, 502); } },
    'GET /api/check_pending': () => json({ cmd: '' }),
    'POST /api/resolve_pending': () => json({ ok: true }),
    'GET /api/metrics': () => json({ vram_used: null, vram_total: null, vram: null, gpu: null, vram_warn: '', generation_active: false, alert: { id: 0 } }),
    'GET /api/server_info': () => json({ remote_enabled: false, allow_remote_code: false, password: '', password_required: false, internet_password_required: false, owner_link_enabled: false, owner_code: '', port: 0, configured_port: 0, listening: '', addresses: [], https_addresses: [], devices: [] }),
    'GET /api/update_check': () => json({ available: false, error: 'No iPhone o Lume se atualiza sozinho ao abrir (avisa se nao conseguir).' }),
    'GET /api/tunnel': () => json({ running: false, url: '', error: '', tool: '', cloudflared: false, tailscale: {}, port: 0 }),
    'GET /api/history': async () => { const r = json(await kv.get('history', {})); r.headers.set('X-Lume-Rev', String(SYNC.epoch())); return r; },
    'POST /api/history': async (u, b, init) => { await kv.set('history', await SYNC.protect(b || {}, SYNC.headerOf(init, 'X-Lume-Rev'))); SYNC.afterSave(); return json({ ok: true }); },
    'GET /api/sync_state': () => json(SYNC.state()),
    'POST /api/sync_config': async (u, b) => { SYNC.setCfg(b || {}); return json(SYNC.state()); },
    'POST /api/sync_now': async (u, b) => json(await SYNC.run(true, b && b.mode)),
    'GET /api/state': async () => json(await kv.get('state', {})),
    'POST /api/state': async (u, b) => { await kv.set('state', b || {}); return json({ ok: true }); },
    'GET /api/custom_themes': async () => { const t = await kv.get('themes', {}); return json(Object.keys(t).sort().map(n => Object.assign({}, t[n], { name: n }))); },
    'POST /api/custom_theme': async (u, b) => { const t = await kv.get('themes', {}), n = slug(b && b.name); t[n] = (b && b.theme) || {}; await kv.set('themes', t); return json({ ok: true, name: n, path: n }); },
    'POST /api/custom_theme_delete': async (u, b) => { const t = await kv.get('themes', {}); delete t[slug(b && b.name)]; await kv.set('themes', t); return json({ ok: true }); },
    'GET /api/stats': async u => json(await buildStats(Math.max(1, Math.min(365, parseInt(u.searchParams.get('days') || '30', 10) || 30)))),
    'POST /api/stats_clear': async () => { await kv.set('stats', { events: [] }); return json({ ok: true }); },
    'GET /api/providers_overview': async () => {
        const cfg = await loadConfig(), health = await kv.rawGet('health', {}), out = {};
        for (const p of Object.keys(XPROV)) {
            const mine = Object.entries(health).filter(([k]) => k.startsWith(p + ':')), ts = mine.map(([, h]) => h.ts || 0);
            out[p] = { name: XPROV[p][2], key: !!cfg[XFIELD[p]], show_all: SHOW_ALL.has(p), failing: mine.filter(([, h]) => h.ok === false).map(([k]) => k.slice(p.length + 1)).slice(0, 30), tested: mine.length, last: ts.length ? Math.max(...ts) : 0 };
        }
        return json(out);
    },
    'POST /api/provider_ping': async (u, b) => {
        const p = String((b && b.prov) || ''), cfg = await loadConfig();
        if (!XPROV[p]) return json({ error: 'provedor invalido' }, 400);
        if (!cfg[XFIELD[p]]) return json({ ok: false, err: 'sem chave' });
        let ids; try { ids = (await extraRaw(p, cfg)).map(m => m.id); } catch (e) { return json({ ok: false, err: String(e.message || e).slice(0, 120) }); }
        if (!ids.length) return json({ ok: false, err: 'nenhum modelo listado' });
        const r = await healthTest(p, ids[0], cfg);
        if (r.ok !== null && !SHOW_ALL.has(p)) { const health = await kv.rawGet('health', {}); health[p + ':' + ids[0]] = { ok: !!r.ok, ts: now(), ms: r.ms || 0, err: r.err || '' }; await kv.rawSet('health', health); }
        return json({ ok: r.ok, ms: r.ms || 0, err: r.err || '', model: ids[0] });
    },
    'GET /api/config_status': async () => {
        const c = await loadConfig();
        return json({ unlock: c.unlock || [], pol_show_paid: !!c.pol_show_paid, pol_prompt_cache: c.pol_prompt_cache !== false, feedback_url: c.feedback_url || '', groq_key_saved: !!c.groq_api_key, openrouter_key_saved: !!c.openrouter_api_key, cloudflare_saved: false, pollinations_saved: !!c.pollinations_api_key, tomdacat_saved: !!c.tomdacat_api_key, vercel_saved: !!c.vercel_api_key, llm7_saved: !!c.llm7_api_key, x_saved: Object.fromEntries(Object.entries(XPROV).map(([p, v]) => [p, !!c[v[0]]])), aichixia_saved: !!c.aichixia_api_key, aihubmix_saved: !!c.aihubmix_api_key, literouter_saved: !!c.literouter_api_key,
            exa_key_saved: !!c.exa_api_key, search_provider: c.search_provider, exa_type: c.exa_type, search_results: c.search_results, search_daily_limit: c.search_daily_limit, exa_today: 0, auto_allow: false, workdir: '', default_workdir: '', ollama_url: c.ollama_url || '' });
    },
    'POST /api/save_config': async (u, b) => {
        const c = Object.assign({}, await loadConfig()); b = b || {};
        for (const k of SECRET_KEYS) if (k in b) c[k] = String(b[k]).trim();
        if ('pol_show_paid' in b) c.pol_show_paid = !!b.pol_show_paid;
        if (Array.isArray(b.unlock)) c.unlock = b.unlock.filter(x => typeof x === 'string').slice(0, 40);
        if ('pol_prompt_cache' in b) c.pol_prompt_cache = !!b.pol_prompt_cache;
        for (const k of ['search_provider', 'exa_type', 'search_results', 'search_daily_limit', 'ollama_url']) if (k in b) c[k] = k === 'ollama_url' ? String(b[k]).trim() : b[k];
        await saveConfig(c); Object.keys(cache).forEach(k => { if (cache[k].v !== undefined) cache[k].v = null; }); cache.pol.cat = null; return json({ ok: true });
    },
    'POST /api/extract_text': async (u, b) => {
        try {
            const bin = atob((b && b.b64) || ''), bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0)), head = bin.slice(0, 8);
            if (head.startsWith('\x89PNG') || head.startsWith('\xff\xd8') || head.startsWith('GIF8')) return json({ kind: 'image', ext: head.startsWith('\x89PNG') ? '.png' : head.startsWith('GIF8') ? '.gif' : '.jpg' });
            if (head.startsWith('%PDF') || head.startsWith('PK')) return json({ error: 'No iPhone ainda so leio arquivos de texto (PDF e Word precisam do PC).' }, 400);
            let text = new TextDecoder('utf-8', { fatal: false }).decode(bytes), truncated = false; if (text.length > 400000) { text = text.slice(0, 400000); truncated = true; }
            return json({ text, truncated, chars: text.length, pages: null, kind: 'text', ext: '.txt' });
        } catch (e) { return json({ error: String(e.message || e) }, 400); }
    },
    'POST /api/chat': (u, b) => handleChat(b || {}),
    'POST /api/tts': async (u, b) => {
        try {
            const text = String((b && b.text) || '').replace(/\s+/g, ' ').trim().slice(0, 4000); if (!text) return json({ error: 'Nada para falar.' }, 502);
            const model = TTS_MODELS.includes(b.model) ? b.model : TTS_MODELS[0], voice = String(b.voice || '').replace(/[^\w-]/g, '').slice(0, 40) || (model.startsWith('openai/') ? 'nova' : 'pt-BR-Luana');
            const r = await polAudioPost('/v1/audio/speech', JSON.stringify({ model, input: text, voice, response_format: 'mp3' }), 'application/json');
            return new Response(await r.blob(), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
        } catch (e) { return json({ error: String(e.message || e).slice(0, 200) }, 502); }
    },
    'POST /api/image': async (u, b) => {   // texto -> imagem (/imagem no chat), igual ao app.py
        try {
            const prompt = String((b && b.prompt) || '').replace(/\s+/g, ' ').trim().slice(0, 1500); if (!prompt) return json({ error: 'Descreva a imagem. Ex.: /imagem um gato astronauta' }, 502);
            const model = await imgPickModel(b.model, false), [w, h] = IMG_SIZES[b.size] || IMG_SIZES.quadrada;
            const q = new URLSearchParams({ model, width: w, height: h, nologo: 'true', seed: 1 + Math.floor(Math.random() * 2147483646) });
            const r = await polAudioPost('/image/' + encodeURIComponent(prompt) + '?' + q, null, '', 'GET', 150000);
            const mime = (r.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase(); if (!mime.startsWith('image/')) return json({ error: 'O Pollinations nao devolveu uma imagem.' }, 502);
            const bytes = new Uint8Array(await r.arrayBuffer()); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            return json({ image: 'data:' + mime + ';base64,' + btoa(bin) });
        } catch (e) { return json({ error: String(e.message || e).slice(0, 200) }, 502); }
    },
    'POST /api/image_edit': async (u, b) => {   // editar imagem (mudar, tirar fundo, estilo, melhorar), igual ao app.py
        try {
            const prompt = String((b && b.prompt) || '').replace(/\s+/g, ' ').trim().slice(0, 2000); if (!prompt) return json({ error: 'Diga o que mudar na imagem.' }, 502);
            const image = String((b && b.image) || ''); if (!/^data:image\/(?:png|jpe?g|webp);base64,/.test(image)) return json({ error: 'Imagem invalida (use PNG, JPG ou WebP).' }, 502);
            if (image.length > 14000000) return json({ error: 'Imagem grande demais para editar.' }, 502);
            const model = await imgPickModel(b.model, true), body = { model, prompt, image: [{ image_url: image }], n: 1, response_format: 'b64_json' };
            const m = /^(\d{2,4})x(\d{2,4})$/.exec(String(b.size || '')); if (m && +m[1] >= 256 && +m[1] <= 2048 && +m[2] >= 256 && +m[2] <= 2048) body.size = m[0];
            const r = await polAudioPost('/v1/images/edits', JSON.stringify(body), 'application/json', 'POST', 240000);
            const it = (((await r.json()) || {}).data || [{}])[0] || {};
            let bin;
            if (it.b64_json) bin = it.b64_json;
            else if (String(it.url || '').startsWith('https://')) { const ir = await fetchT(it.url, {}, 120000, 'O Pollinations'); const by = new Uint8Array(await ir.arrayBuffer()); let s = ''; for (let i = 0; i < by.length; i += 0x8000) s += String.fromCharCode.apply(null, by.subarray(i, i + 0x8000)); bin = btoa(s); }
            else return json({ error: 'O Pollinations nao devolveu a imagem editada.' }, 502);
            const head = atob(bin.slice(0, 16)), mime = head.startsWith('\xff\xd8\xff') ? 'image/jpeg' : head.startsWith('\x89PNG') ? 'image/png' : head.startsWith('RIFF') ? 'image/webp' : 'image/png';
            return json({ image: 'data:' + mime + ';base64,' + bin });
        } catch (e) { return json({ error: String(e.message || e).slice(0, 200) }, 502); }
    },
    'POST /api/stt': async (u, b) => {
        try {
            const bin = atob(String((b && b.audio) || '')), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            if (!bytes.length) return json({ error: 'Audio vazio.' }, 502);
            const mime = String(b.mime || 'audio/webm').split(';')[0].replace(/[^\w/+.-]/g, '') || 'audio/webm', ext = { 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'webm' }[mime] || 'webm';
            const fd = new FormData(); fd.append('model', STT_MODELS.includes(b.model) ? b.model : STT_MODELS[0]); const lang = String(b.lang || '').replace(/[^a-zA-Z-]/g, '').slice(0, 8); if (lang) fd.append('language', lang);
            fd.append('file', new Blob([bytes], { type: mime }), 'fala.' + ext);
            const j = await (await polAudioPost('/v1/audio/transcriptions', fd, null)).json();
            return json({ text: String(j.text || '').trim() });
        } catch (e) { return json({ error: String(e.message || e).slice(0, 200) }, 502); }
    },
    'POST /api/stop': (u, b) => { const rid = String((b && b.rid) || ''); if (rid) { stops[rid] && stops[rid].abort(); } else Object.values(stops).forEach(c => c.abort()); return json({ ok: true }); },
    'GET /api/models_status': async () => {
        const cfg = await loadConfig(), base = (cfg.ollama_url || '').trim().replace(/\/+$/, '');
        if (!base) return json({ running: false, loaded: [], vram_total: null, vram_used: null, installed: null, installed_sizes: {} });
        try {
            const tags = (await getJson(base + '/api/tags', {}, 4000)).models || [], ps = await getJson(base + '/api/ps', {}, 4000).then(j => j.models || []).catch(() => []);
            return json({ running: true, loaded: ps.map(m => ({ name: m.name, size: m.size || 0, size_vram: m.size_vram || 0 })), vram_total: null, vram_used: null, installed: tags.map(m => m.name), installed_sizes: Object.fromEntries(tags.map(m => [m.name, m.size || 0])) });
        } catch (e) { return json({ running: false, loaded: [], vram_total: null, vram_used: null, installed: null, installed_sizes: {} }); }
    },
    'GET /api/model_info': async u => {
        const cfg = await loadConfig(), base = (cfg.ollama_url || '').trim().replace(/\/+$/, ''), name = u.searchParams.get('name') || '';
        if (!base || !/^[\w.:\-/]+$/.test(name)) return json({});
        try { const r = await fetchT(base + '/api/show', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: name }) }, 5000); return json(await r.json()); } catch (e) { return json({}); }
    },
    'GET /api/openrouter_models': async () => {
        const cfg = await loadConfig(); if (!cfg.openrouter_api_key) return json({ key_saved: false, models: [] });
        try { return json({ key_saved: true, models: await openrouterModels() }); } catch (e) { return json({ key_saved: true, models: [], error: String(e.message || e).slice(0, 200) }); }
    },
    'GET /api/pollinations_models': listModels('pollinations_api_key', pollinationsModels),
    'GET /api/groq_models': listModels('groq_api_key', groqModels),
    'GET /api/vercel_models': listModels('vercel_api_key', vercelModels),
    'GET /api/llm7_models': listModels('llm7_api_key', llm7Models),
    'GET /api/tomdacat_models': listModels('tomdacat_api_key', tomdacatModels),
        'GET /api/tokenreply_usage': async () => {
        const key = ((await loadConfig()).tokenreply_api_key || '').trim(); if (!key) return json({ error: 'sem chave' }, 400);
        try { const j = ((await getJson(TK_URL.replace(/\/v1$/, '') + '/api/usage/token/', { Authorization: 'Bearer ' + key }, 15000, 'O TokenReply')) || {}).data || {}; return json({ available: j.total_available_usd, granted: j.total_granted_usd, used: j.total_used_usd }); }
        catch (e) { return json({ error: String(e.message || e).slice(0, 160) }, 502); }
    },
    'GET /api/voidai_credits': async () => {
        const key = ((await loadConfig()).voidai_api_key || '').trim(); if (!key) return json({ error: 'sem chave' }, 400);
        try { const j = await getJson(VD_URL + '/credits', { Authorization: 'Bearer ' + key }, 15000, 'O VoidAI'); return json({ credits: j.current_credits, limit: j.daily_limit, plan: j.plan, used: j.credits_used }); }
        catch (e) { return json({ error: String(e.message || e).slice(0, 160) }, 502); }
    },
    'GET /api/extra_models': async () => {
        const cfg = await loadConfig(), out = {}, health = await kv.rawGet('health', {}), follow = await kv.rawGet('follow', {});
        for (const p of Object.keys(XPROV)) {
            if (!cfg[XFIELD[p]]) { out[p] = { saved: false, models: [] }; continue; }
            try { let list = await extraRaw(p, cfg); if (p === 'ft') list = list.filter(m => !followHidden(follow, m.id)); out[p] = { saved: true, models: SHOW_ALL.has(p) || unlocked(cfg, lockName(p)) ? list : list.filter(m => !health[p + ':' + m.id] || health[p + ':' + m.id].ok !== false) }; }
            catch (e) { out[p] = { saved: true, models: [], error: String(e.message || e).slice(0, 200) }; }
        }
        return json(out);
    },
    'GET /api/cloudflare_models': () => json({ saved: false, models: [] }),
    'GET /api/cloudflare_usage': () => json({}),
    'GET /api/pollinations_usage': async () => {
        const key = (await loadConfig()).pollinations_api_key; if (!key) return json({ error: 'sem chave' }, 400);
        try { const d = await getJson(POL_API + '/account/balance', bearer(key), 15000), w = d.accountBalance || {}; return json({ balance: d.balance, quest: w.tier, paid: w.paid }); } catch (e) { return json({ error: String(e.message || e).slice(0, 160) }, 502); }
    },
    'POST /api/open_url': (u, b) => { if (b && /^https?:\/\//.test(b.url || '')) window.open(b.url, '_blank'); return json({ ok: true }); },
};

// ---------------------------------------------------------------- relatorio de erros (opcional, so se config.log_share e feedback_url): manda quedas e erros para o servidor do lume-feedback (/api/logs)
// Nada de conversas nem chaves: so a mensagem do erro e o rastro (com chaves, e-mails e IPs trocados). A fila fica no aparelho e sai na proxima chance, mesmo se o app cair antes.
const REP = { q: LS.get('logq', []), timer: null, busy: false };
const repClean = s => String(s == null ? '' : s).replace(/(bearer\s+)[\w\-.~+/=]+/gi, '$1***').replace(/\b(?:sk|pk|gsk|pol|or|hf|ghp|xai)[-_][\w\-]{10,}/gi, '***').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>').replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '<ip>').replace(/[A-Za-z0-9_\-]{32,}/g, '***');
async function repFlush() {
    if (REP.busy || !REP.q.length) return; REP.busy = true;
    try {
        const cfg = await loadConfig(), url = String(cfg.feedback_url || '').trim().replace(/\/+$/, '');
        if (!cfg.log_share || !/^https?:\/\//.test(url)) { REP.q = []; LS.set('logq', []); return; }
        let id = LS.get('install_id', ''); if (!id) { id = Math.random().toString(16).slice(2, 14); LS.set('install_id', id); }
        const lines = REP.q.slice(0, 100), headers = { 'Content-Type': 'application/json' }; if (cfg.feedback_key) headers['X-Feedback-Key'] = String(cfg.feedback_key);
        const r = await realFetch(url + '/api/logs', { method: 'POST', headers, body: JSON.stringify({ install: id, version: VERSION + (window.__LUME_ANDROID ? ' android' : window.__LUME_WEB ? ' web' : ' ios'), os: String(navigator.userAgent || '').slice(0, 40), lines }) });
        if (r.ok) { REP.q = REP.q.slice(lines.length); LS.set('logq', REP.q); if (REP.q.length) setTimeout(repFlush, 500); }
    } catch (e) { /* sem rede: fica na fila */ } finally { REP.busy = false; }
}
async function report(tag, msg) {
    try {
        const cfg = await loadConfig(); if (!cfg.log_share || !/^https?:\/\//.test(String(cfg.feedback_url || '').trim())) return;
        REP.q.push({ ts: now(), tag, msg: repClean(msg).slice(0, 1200) }); REP.q = REP.q.slice(-100); LS.set('logq', REP.q);
        clearTimeout(REP.timer); REP.timer = setTimeout(repFlush, tag === 'CRASH' ? 300 : 8000);
    } catch (e) { /* nunca pode derrubar o app */ }
}
// aviso na tela quando o app da erro: "Copiar relatorio" (versao, aparelho, hora, o erro e o rastro) para mandar a quem fez o app, mesmo sem o envio automatico
const CRASHES = []; let crashShownAt = 0;
function crashReportText() {
    return ['Lume ' + VERSION + (window.__LUME_ANDROID ? ' (Android)' : window.__LUME_WEB ? ' (web)' : ' (iPhone)'), new Date().toISOString(), String(navigator.userAgent || ''), ''].concat(CRASHES.slice(-5).map((c, i) => '#' + (i + 1) + ' ' + c)).join('\n');
}
async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* tenta o jeito antigo */ }
    try { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;left:-999px;top:0'; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } catch (e) { return false; }
}
function crashBanner(msg) {
    CRASHES.push(repClean(msg).slice(0, 1500));
    if (typeof document === 'undefined' || !document.body || /ResizeObserver|^Script error\.?$/i.test(msg)) return;
    if (Date.now() - crashShownAt < 20000) return; crashShownAt = Date.now();
    const old = document.getElementById('crash-banner'); if (old) old.remove();
    const b = document.createElement('div'); b.id = 'crash-banner';
    b.style.cssText = 'position:fixed;left:10px;right:10px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:9500;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;font-size:14px;line-height:1.35;color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.5);background:#a12d2d';
    const t = document.createElement('span'); t.style.flex = '1'; t.textContent = 'O Lume deu um erro.'; b.appendChild(t);
    const mk = (label, fn) => { const x = document.createElement('button'); x.textContent = label; x.style.cssText = 'border:0;border-radius:999px;padding:6px 14px;font-weight:600;background:rgba(255,255,255,.22);color:#fff'; x.addEventListener('click', fn); b.appendChild(x); return x; };
    const cp = mk('Copiar relatório', async () => { cp.textContent = (await copyText(crashReportText())) ? 'Copiado ✓' : 'Não deu para copiar'; setTimeout(() => b.remove(), 2500); });
    mk('✕', () => b.remove()); document.body.appendChild(b);
}
if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('error', e => { const m = (e.message || 'erro') + ' @ ' + String(e.filename || '').split('/').pop() + ':' + e.lineno + ':' + e.colno + '\n' + ((e.error && e.error.stack) || ''); crashBanner(m); report('CRASH', m); });
    window.addEventListener('unhandledrejection', e => { const m = 'promessa rejeitada: ' + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason); crashBanner(m); report('CRASH', m); });
    window.addEventListener('online', () => repFlush());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') repFlush(); });
    setTimeout(() => { report('INICIO', 'abriu v' + VERSION + (window.__LUME_ANDROID ? ' android' : window.__LUME_WEB ? ' web' : ' ios') + ' · ' + String(navigator.userAgent || '').slice(0, 100)); repFlush(); }, 1500);
}

// ---------------------------------------------------------------- Lume Web: atualizador e "instalar como app"
if (typeof window !== 'undefined' && window.__LUME_WEB && window.addEventListener) {
    // o site publicado grava version.json com a hora da montagem: se for mais nova que a desta pagina, oferece atualizar
    let offered = 0;
    const checkUpdate = async () => {
        try {
            const r = await realFetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
            const v = await r.json(); if (!window.__LUME_BUILT || !(v.built > window.__LUME_BUILT) || v.built === offered) return; offered = v.built;
            const aplicar = async () => {
                try { for (const k of await caches.keys()) if (k.startsWith('lume-web')) await caches.delete(k); const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch (e) { /* recarrega assim mesmo */ }
                location.reload();
            };
            // atualizacao automatica: se ninguem esta gerando resposta (e a opcao nao foi desligada), aplica sozinho; o Lume guarda o chat e volta onde estava
            let ocupado = false, desligado = false;
            try { ocupado = typeof gens !== 'undefined' && Object.keys(gens).length > 0; desligado = typeof config !== 'undefined' && config.autoUpdate === false; } catch (e) { /* sem info: trata como livre */ }
            if (!ocupado && !desligado) { aplicar(); return; }
            updateBanner('Tem uma versão nova do Lume.', 'Atualizar', aplicar, false);
        } catch (e) { /* sem rede: tenta depois */ }
    };
    setTimeout(checkUpdate, 4000); setInterval(checkUpdate, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });

    let installEvent = null;
    const installed = () => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } };
    const paintInstall = () => {
        const box = document.getElementById('install-box'); if (!box) return;
        const ios = /iPad|iPhone|iPod/.test(navigator.userAgent), show = !installed() && (installEvent || ios);
        box.style.display = show ? '' : 'none'; document.getElementById('install-btn').style.display = installEvent ? '' : 'none';
        if (ios && !installEvent) document.getElementById('install-hint').textContent = 'No Safari: toque em Compartilhar e depois em "Adicionar à Tela de Início".';
    };
    const doInstall = async () => { if (!installEvent) return; const ev = installEvent; installEvent = null; ev.prompt(); try { await ev.userChoice; } catch (e) { /* fechou */ } const p = document.getElementById('install-pill'); if (p) p.remove(); paintInstall(); };
    const pill = () => {
        if (!installEvent || LS.get('install_no', false) || !document.body || document.getElementById('install-pill')) return;
        const b = document.createElement('div'); b.id = 'install-pill';
        b.style.cssText = 'position:fixed;right:12px;top:calc(12px + env(safe-area-inset-top));z-index:8500;display:flex;gap:6px;padding:6px;border-radius:999px;background:#2b2b33;box-shadow:0 6px 22px rgba(0,0,0,.45)';
        const mk = (label, fn) => { const x = document.createElement('button'); x.textContent = label; x.style.cssText = 'border:0;border-radius:999px;padding:6px 14px;font-weight:600;font-size:13px;color:#fff;background:rgba(255,255,255,.14);cursor:pointer'; x.addEventListener('click', fn); b.appendChild(x); };
        mk('Instalar o Lume', doInstall); mk('✕', () => { LS.set('install_no', true); b.remove(); }); document.body.appendChild(b);
    };
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; paintInstall(); pill(); });
    window.addEventListener('appinstalled', () => { installEvent = null; const p = document.getElementById('install-pill'); if (p) p.remove(); paintInstall(); });
    document.addEventListener('DOMContentLoaded', () => { const b = document.getElementById('install-btn'); if (b) b.addEventListener('click', doInstall); paintInstall(); pill(); });
}

// ---------------------------------------------------------------- sincronizacao das conversas com o servidor Lume (o PC / o Dell; as regras ficam em lumesync.py)
// O celular manda so o que mudou e o servidor devolve o que mudou la. Se os dois mexeram na mesma conversa, nada se perde (a do celular vira "(conflito)").
const SYNC = (() => {
    const DEF = { url: '', token: '', auto: true, account: '' };
    const cfg = () => Object.assign({}, DEF, LS.get('sync_cfg', {}));
    const normUrl = v => { v = String(v || '').trim().replace(/\/+$/, ''); if (v && !/^https?:\/\//i.test(v)) v = 'http://' + v; return v; };
    const device = () => (window.__LUME_ANDROID ? 'android' : window.__LUME_WEB ? 'web' : 'iphone');
    const hashOf = chat => { const s = JSON.stringify(chat); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + s.length; };
    let epoch = 1, running = false, again = false, timer = null, lastRun = 0;
    const touched = new Map(), removed = new Map();   // conversas que o sync mexeu (id -> epoch): protegem contra a pagina salvar um historico velho por cima
    let st = { state: 'off', last: 0, msg: '', chats: 0, conflicts: 0 };
    const tell = () => { try { window.dispatchEvent(new CustomEvent('lume-sync-status', { detail: state() })); } catch (e) { /* sem janela */ } };
    const state = () => { const c = cfg(); return Object.assign({}, st, { url: c.url, hasToken: !!c.token, auto: c.auto, account: c.account, running }); };
    const setCfg = b => {
        const c = cfg();
        if (b.url !== undefined) c.url = normUrl(b.url);
        if (b.token !== undefined && String(b.token).trim()) c.token = String(b.token).trim();
        if (b.clearToken) c.token = '';
        if (b.auto !== undefined) c.auto = !!b.auto;
        if (b.account !== undefined) c.account = String(b.account || '').trim().slice(0, 40);
        LS.set('sync_cfg', c); st = Object.assign({}, st, { state: c.url && c.token ? (st.state === 'off' ? 'idle' : st.state) : 'off', msg: '' }); announce(); schedule(); tell();
    };
    // o app nativo do iPhone procura a atualizacao neste mesmo servidor antes de tentar o GitHub (quem nao e o app nativo ignora)
    const announce = () => { try { window.webkit.messageHandlers.lume.postMessage({ updateBase: cfg().url ? cfg().url + '/ios-live/' : '' }); } catch (e) { /* nao e o app do iPhone */ } };
    const metaKey = c => 'syncmeta:' + ACCT + '|' + c.url + '|' + c.account;
    const timeout = (ms) => { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms); return { signal: ctl.signal, done: () => clearTimeout(t) }; };

    async function run(manual, mode) {
        const c = cfg();
        if (!c.url || !c.token) { st = Object.assign({}, st, { state: 'off', msg: 'Falta o endereço do servidor e a senha.' }); tell(); return state(); }
        if (!manual && !c.auto) return state();
        if (running) { again = true; return state(); }
        running = true; lastRun = Date.now(); st = Object.assign({}, st, { state: 'syncing', msg: '' }); tell();
        try {
            const key = metaKey(c);
            let meta = await kv.rawGet(key, null);
            if (!meta || typeof meta !== 'object') meta = { since: 0, base: {}, hash: {} };
            if (mode === 'pull') meta = { since: 0, base: {}, hash: {} };   // "Baixar tudo do servidor": como se fosse a primeira vez
            const hist = await kv.get('history', {});
            const snap = {}, changes = {}, dels = [];
            for (const [id, chat] of Object.entries(hist)) { snap[id] = hashOf(chat); if (mode !== 'pull' && meta.hash[id] !== snap[id]) changes[id] = { base: meta.base[id] || 0, chat }; }
            const known = Object.keys(meta.hash);
            for (const id of known) if (!(id in hist)) dels.push(id);
            let skippedDeletes = 0;
            if (dels.length > 5 && dels.length > known.length / 2) skippedDeletes = dels.length;   // sumiu quase tudo deste aparelho: provavelmente o armazenamento falhou; nao apaga no servidor
            else if (mode !== 'pull') for (const id of dels) changes[id] = { base: meta.base[id] || 0, chat: null };
            const t = timeout(60000);
            let r;
            try {
                r = await realFetch(c.url + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.token }, body: JSON.stringify({ since: meta.since, client: device(), account: c.account, changes }), signal: t.signal });
            } finally { t.done(); }
            if (r.status === 401) throw new Error('Senha do sincronismo errada (veja a do PC em Configurações).');
            if (r.status === 423) throw new Error('Essa conta tem senha no servidor; o sincronismo não entra nela.');
            if (!r.ok) { let m = ''; try { m = (await r.json()).error || ''; } catch (e) { /* sem corpo */ } throw new Error('O servidor recusou' + (m ? ': ' + m : ' (' + r.status + ')') + '.'); }
            const out = await r.json();
            // o que o servidor aceitou
            for (const [id, rev] of Object.entries(out.ack || {})) {
                if (changes[id] && changes[id].chat === null) { delete meta.hash[id]; delete meta.base[id]; } else if (id in snap) { meta.base[id] = rev; meta.hash[id] = snap[id]; }
            }
            // o que veio de la (a pagina pode ter mexido nas conversas enquanto o pedido ia: essas ficam para a proxima rodada)
            const cur = await kv.get('history', {}); let got = 0, gone = 0;
            const mexeu = id => (id in snap) ? (!(id in cur) || hashOf(cur[id]) !== snap[id]) : (id in cur);   // a pagina criou, mudou ou apagou esta conversa enquanto o pedido ia
            for (const [id, x] of Object.entries(out.chats || {})) {
                if (mexeu(id)) continue;
                if (id in cur && hashOf(cur[id]) === hashOf(x.chat)) { meta.base[id] = x.rev; meta.hash[id] = hashOf(x.chat); continue; }
                cur[id] = x.chat; meta.base[id] = x.rev; meta.hash[id] = hashOf(x.chat); epoch++; touched.set(id, epoch); got++;
            }
            for (const id of out.deleted || []) {
                if (mexeu(id)) continue;
                if (id in cur) { delete cur[id]; epoch++; removed.set(id, epoch); gone++; }
                delete meta.base[id]; delete meta.hash[id];
            }
            if (got || gone) await kv.set('history', cur);
            meta.since = out.rev || meta.since; await kv.rawSet(key, meta);
            st = { state: 'ok', last: Date.now(), msg: (skippedDeletes ? 'Atenção: sumiram ' + skippedDeletes + ' conversas deste aparelho; não apaguei no servidor. Use "Baixar tudo do servidor" se foi sem querer. ' : '') + (got || gone ? got + ' nova(s)/atualizada(s), ' + gone + ' apagada(s). ' : '') + ((out.conflicts || []).length ? (out.conflicts.length + ' conflito(s): guardei as duas versões.') : ''), chats: Object.keys(cur).length, conflicts: (out.conflicts || []).length };
            if (got || gone || (out.conflicts || []).length) { try { window.dispatchEvent(new CustomEvent('lume-sync-applied', { detail: { got, gone } })); } catch (e) { /* sem janela */ } }
        } catch (e) {
            const m = e && e.name === 'AbortError' ? 'O servidor demorou demais.' : (e && e.message && !/Failed to fetch|NetworkError|Load failed/i.test(e.message) ? e.message : 'Não consegui falar com o servidor. Ele está ligado? O Tailscale está conectado?');
            st = Object.assign({}, st, { state: 'error', msg: m });
            if (manual) report('SYNC', m);
        } finally {
            running = false; tell();
            if (again) { again = false; setTimeout(() => run(false), 1500); }
        }
        return state();
    }
    function schedule() {
        clearInterval(timer); timer = null;
        const c = cfg(); if (!c.url || !c.token || !c.auto) return;
        timer = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState === 'visible') { if (Date.now() - lastRun > 50000) run(false); } }, 60000);
    }
    let afterTimer = null;
    const afterSave = () => { const c = cfg(); if (!c.url || !c.token || !c.auto) return; clearTimeout(afterTimer); afterTimer = setTimeout(() => run(false), 8000); };
    async function protect(posted, ep) {
        const n = parseInt(ep, 10); if (!Number.isFinite(n)) return posted;
        const cur = await kv.get('history', {});
        for (const [id, at] of touched) if (at > n && !(id in posted) && cur[id] && !removed.has(id)) posted[id] = cur[id];   // chegou do servidor depois que a pagina carregou
        for (const [id, at] of removed) if (at > n && id in posted) delete posted[id];   // apagada la depois que a pagina carregou
        return posted;
    }
    if (typeof document !== 'undefined' && typeof window.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastRun > 20000) run(false); });
        window.addEventListener('online', () => run(false));
        document.addEventListener('DOMContentLoaded', () => { announce(); schedule(); setTimeout(() => run(false), 3000); });
    }
    return { run, state, setCfg, protect, afterSave, epoch: () => epoch, headerOf: (init, name) => { try { const h = init && init.headers; if (!h) return null; if (typeof h.get === 'function') return h.get(name); const k = Object.keys(h).find(x => x.toLowerCase() === name.toLowerCase()); return k ? h[k] : null; } catch (e) { return null; } } };
})();

window.fetch = async function (input, init) {
    let u; try { u = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (e) { return realFetch(input, init); }
    if (!u.pathname.startsWith('/api/')) return realFetch(input, init);
    const method = String((init && init.method) || (typeof input !== 'string' && input.method) || 'GET').toUpperCase(); let body = null;
    if (method === 'POST') { try { body = JSON.parse((init && init.body) || (typeof input !== 'string' && await input.text()) || '{}'); } catch (e) { body = {}; } }
    const h = ROUTES[method + ' ' + u.pathname];
    try { return h ? await h(u, body, init) : NOPE(); } catch (e) { report('ERRO', method + ' ' + u.pathname + ': ' + ((e && e.stack) || e)); return json({ error: String(e && e.message || e).slice(0, 200) }, 500); }
};
window.__lumeBackendRoutes = ROUTES;

const mergeHistory = (a, b) => { const out = Object.assign({}, a || {}); for (const [id, chat] of Object.entries(b || {})) { const old = out[id]; if (!old || ((chat && chat.messages) || []).length > ((old && old.messages) || []).length) out[id] = chat; } return out; };   // junta conversas por id (vale a com mais mensagens)

// avisos da atualizacao automatica (o app nativo chama window.lumeUpdateReady / window.lumeUpdateFailed)
function updateBanner(text, label, onClick, warn) {
    if (typeof document === 'undefined') return;
    const old = document.getElementById('upd-banner'); if (old) old.remove();
    const b = document.createElement('div'); b.id = 'upd-banner';
    b.style.cssText = 'position:fixed;left:10px;right:10px;top:calc(8px + env(safe-area-inset-top));z-index:9000;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;font-size:14px;line-height:1.35;color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.5);background:' + (warn ? '#a15c00' : '#1f7a4d');
    const t = document.createElement('span'); t.style.flex = '1'; t.textContent = text; b.appendChild(t);
    const btn = document.createElement('button'); btn.textContent = label; btn.style.cssText = 'border:0;border-radius:999px;padding:6px 14px;font-weight:600;background:rgba(255,255,255,.22);color:#fff';
    btn.addEventListener('click', () => { b.remove(); if (onClick) onClick(); }); b.appendChild(btn);
    document.body.appendChild(b);
}
window.lumeUpdateReady = v => updateBanner('Atualização do Lume pronta' + (v ? ' (' + v + ')' : '') + '.', 'Reiniciar', () => { try { window.webkit.messageHandlers.lume.postMessage('reload'); } catch (e) { location.reload(); } }, false);
window.lumeUpdateFailed = msg => updateBanner(msg, 'Fechar', null, true);

// diagnostico do armazenamento: mostra se o aparelho esta guardando mesmo e quantas vezes o app abriu
async function storageReport() {
    const el = document.getElementById('storage-row'); if (!el) return;
    const pr = await kv.probe(), cfg = await loadConfig(), hist = await kv.get('history', {}), keys = Object.keys(cfg).filter(k => /_api_key$|_token$/.test(k) && cfg[k]).length;
    const boots = LS.get('boots', 0), ibo = await kv.rawGet('boots', 0);
    el.textContent = 'Armazenamento: IndexedDB ' + (pr.idb ? '✓' : '✗ (' + kv.state + ')') + ' · localStorage ' + (pr.ls ? '✓' : '✗') + ' · aberturas ' + boots + '/' + ibo + ' · conversas ' + Object.keys(hist).length + ' · chaves ' + keys + (ACCT ? ' · conta ' + ACCT : '');
}
presetReady();
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', async () => {
    LS.set('boots', (LS.get('boots', 0) || 0) + 1); await kv.rawSet('boots', ((await kv.rawGet('boots', 0)) || 0) + 1);
    const row = document.getElementById('acct-row'); if (!row) return;
    const el = document.createElement('div'); el.id = 'storage-row'; el.style.cssText = 'margin:0 0 10px;padding:8px 14px;border-radius:12px;background:rgba(128,128,128,0.10);font-size:.78em;color:var(--text-muted);line-height:1.4'; row.after(el);
    storageReport(); setInterval(storageReport, 6000);
});

// o iPhone nao tem terminal, Windows, GPU nem pasta de trabalho: some o que so existe no PC
function iosTrim() {
    const gen = document.getElementById('set-general'); if (!gen) return;
    const hideTitles = ['Code', 'Overlay de desempenho', 'Aplicativo', 'Modelos do Ollama', 'Atualizações'];
    let hide = false;
    [...gen.children].forEach(el => { if (el.classList.contains('section-title')) hide = hideTitles.includes(el.textContent.trim()); if (hide) el.classList.add('ios-hide'); });
    ['opt-winbtn', 'winbtn-custom', 'opt-autostop', 'opt-hidevram', 'opt-legacy'].forEach(id => { const e = document.getElementById(id); const w = e && e.closest('.form-group, .toggle-container, .srv-actions'); if (w) w.classList.add('ios-hide'); });
    ['set-tab-server', 'set-server'].forEach(id => { const e = document.getElementById(id); if (e) e.classList.add('ios-hide'); });
    const tabs = document.querySelector('.set-tabs'); if (tabs) tabs.classList.add('ios-hide');
}
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', iosTrim);

// "Logar com o Ollama": a chave fica na conta do Lume (ou no aparelho, sem conta)
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
    const box = document.getElementById('ollama-login-box'); if (!box) return; box.style.display = '';
    const inp = document.getElementById('ollama-key-input'), st = document.getElementById('ollama-login-status'), btn = document.getElementById('ollama-login-btn');
    const show = async () => { const k = String(await kv.get('ollama_key', '') || ''); st.textContent = k ? 'logado ✓' + (ACCT ? ' (' + ACCT + ')' : '') : 'não logado'; inp.placeholder = k ? '••••••••• (colar outra troca a chave)' : 'cole a chave do Ollama aqui'; };
    show();
    btn.addEventListener('click', () => window.open('https://ollama.com/settings/keys', '_blank'));
    inp.addEventListener('change', async () => { const v = inp.value.trim(); if (v) await kv.set('ollama_key', v); inp.value = ''; show(); });
});

// "Enviar erros ao desenvolvedor" (Configuracoes): visivel para quem usa o app poder desligar
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
    const box = document.getElementById('logshare-box'); if (!box) return; box.style.display = '';
    const cb = document.getElementById('logshare-input'); loadConfig().then(c => { cb.checked = !!c.log_share; });
    cb.addEventListener('change', async () => { const c = Object.assign({}, await loadConfig()); c.log_share = cb.checked; await saveConfig(c); if (cb.checked) report('INICIO', 'envio de erros ligado'); });
});

// campo "Ollama no PC" (Configuracoes): so existe no iPhone e grava direto
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
    const box = document.getElementById('ollama-url-box'); if (!box) return; box.style.display = '';
    const inp = document.getElementById('ollama-url-input'); loadConfig().then(c => { inp.value = c.ollama_url || ''; });
    inp.addEventListener('change', async () => { const c = Object.assign({}, await loadConfig()); c.ollama_url = inp.value.trim(); await saveConfig(c); });
});

// "Sincronizar conversas com o PC" (Configuracoes): endereco e senha do servidor, sincronizar agora e baixar tudo
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
    const box = document.getElementById('sync-box'); if (!box) return; box.style.display = '';
    const url = document.getElementById('sync-url'), tok = document.getElementById('sync-token'), auto = document.getElementById('sync-auto'), now = document.getElementById('sync-now'), pull = document.getElementById('sync-pull'), status = document.getElementById('sync-status');
    const paint = s => {
        let t;
        if (s.state === 'syncing') t = 'Sincronizando…';
        else if (s.state === 'error') t = '⚠ ' + s.msg;
        else if (s.state === 'ok') t = '✓ Sincronizado' + (s.last ? ' às ' + new Date(s.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '') + (s.chats != null ? ' · ' + s.chats + ' conversas' : '') + (s.msg ? ' · ' + s.msg : '');
        else t = s.msg || (s.url && s.hasToken ? 'Pronto para sincronizar.' : 'Não configurado: ponha o endereço do PC e a senha.');
        status.textContent = t;
    };
    const s0 = SYNC.state(); url.value = s0.url; auto.checked = s0.auto; tok.placeholder = s0.hasToken ? '•••••• (senha salva)' : 'Senha do sincronismo (aparece nas Configurações do PC)'; paint(s0);
    const first = () => { const s = SYNC.state(); if (s.url && s.hasToken) SYNC.run(true); };
    url.addEventListener('change', () => { SYNC.setCfg({ url: url.value }); url.value = SYNC.state().url; first(); });
    tok.addEventListener('change', () => { if (!tok.value.trim()) return; SYNC.setCfg({ token: tok.value }); tok.value = ''; tok.placeholder = '•••••• (senha salva)'; first(); });
    auto.addEventListener('change', () => SYNC.setCfg({ auto: auto.checked }));
    now.addEventListener('click', () => SYNC.run(true));
    pull.addEventListener('click', () => { let ok = true; try { ok = confirm('Isso troca as conversas deste aparelho pelas do servidor quando forem diferentes (as que só existem aqui ficam). Continuar?'); } catch (e) { /* sem confirm: segue */ } if (ok) SYNC.run(true, 'pull'); });
    window.addEventListener('lume-sync-status', e => paint(e.detail));
});
})();
