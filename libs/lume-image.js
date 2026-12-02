/* Ferramenta de imagem embutida do Lume (um "MCP" que ja vem dentro do app).
   Toda vez que a IA pede uma imagem (ou voce usa /imagem, ou Editar), abre esta janela: ela mostra TODOS os modelos de imagem do Pollinations
   com preco, descricao e saude, e voce escolhe qual usar. Quem gera a imagem e o index.html (generateImage / editImage); aqui so a escolha.

     lumeImage.models()                           -> lista de modelos (cache de 20 min; vem de /api/image_models)
     lumeImage.pick({ kind, prompt })             -> Promise<{ model, title, size, prompt } | null>   (null = cancelou)
        kind: 'ai' (a IA pediu), 'cmd' (/imagem), 'edit' (editar uma imagem: so mostra modelos que editam)
   Usa LumeUI (libs/lume-ui.js). */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const css = el('style');
    css.textContent = `
        .li-top { display: flex; flex-direction: column; gap: 8px; flex: none; }
        .li-ask { font-size: .86em; color: var(--text-muted); line-height: 1.4; }
        .li-prompt { width: 100%; box-sizing: border-box; min-height: 64px; max-height: 140px; resize: vertical; border-radius: 12px; padding: 10px 12px; background: var(--bg-input, rgba(128,128,128,.12)); color: var(--text-main); border: 1px solid var(--border-color); font: inherit; font-size: .9em; }
        .li-filters { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
        .li-filters input[type=text] { flex: 1 1 140px; min-width: 0; border-radius: 999px; padding: 7px 12px; background: var(--bg-input, rgba(128,128,128,.12)); color: var(--text-main); border: 1px solid var(--border-color); font: inherit; font-size: .86em; }
        .li-chip { border: 1px solid var(--border-color); background: transparent; color: var(--text-muted); border-radius: 999px; padding: 6px 11px; font: inherit; font-size: .8em; cursor: pointer; }
        .li-chip.on { background: var(--accent); border-color: var(--accent); color: #fff; }
        .li-list { display: flex; flex-direction: column; gap: 6px; min-height: 120px; max-height: 42vh; overflow-y: auto; padding-right: 2px; flex: 1 1 auto; }
        .li-card { display: flex; gap: 10px; align-items: flex-start; text-align: left; width: 100%; border: 1px solid var(--border-color); background: rgba(128,128,128,.07); color: var(--text-main); border-radius: 14px; padding: 10px 12px; cursor: pointer; font: inherit; }
        .li-card:hover { background: rgba(128,128,128,.14); } .li-card.on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
        .li-dot { flex: none; width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--text-muted); margin-top: 2px; box-sizing: border-box; } .li-card.on .li-dot { border-color: var(--accent); background: radial-gradient(circle, var(--accent) 45%, transparent 50%); }
        .li-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
        .li-name { font-weight: 600; font-size: .94em; display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline; } .li-name small { font-weight: 400; color: var(--text-muted); font-size: .8em; }
        .li-price { font-size: .82em; color: var(--accent); font-weight: 600; }
        .li-desc { font-size: .8em; color: var(--text-muted); line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .li-tags { display: flex; gap: 5px; flex-wrap: wrap; } .li-tag { font-size: .7em; padding: 2px 7px; border-radius: 999px; background: rgba(128,128,128,.18); color: var(--text-muted); } .li-tag.warn { background: rgba(240,180,41,.18); color: #f0b429; } .li-tag.bad { background: rgba(229,72,77,.18); color: #e5484d; } .li-tag.good { background: rgba(63,185,80,.18); color: #3fb950; }
        .li-empty { padding: 18px; text-align: center; color: var(--text-muted); font-size: .88em; }
        .li-sel { font-size: .8em; color: var(--text-muted); flex: 1 1 100%; text-align: right; }
    `;
    document.head.appendChild(css);

    let cache = null, cacheT = 0;
    async function models(force) {
        if (!force && cache && Date.now() - cacheT < 20 * 60000) return cache;
        const r = await fetch(API + '/api/image_models'); const d = await r.json().catch(() => ({}));
        if (!Array.isArray(d.models) || !d.models.length) throw new Error(d.error || T('Não consegui carregar a lista de modelos de imagem.'));
        cache = d.models; cacheT = Date.now(); return cache;
    }
    const mem = k => { try { return localStorage.getItem('lume.img.' + k) || ''; } catch (e) { return ''; } };
    const memSet = (k, v) => { try { localStorage.setItem('lume.img.' + k, v); } catch (e) { /* sem armazenamento */ } };
    const SIZES = [['quadrada', 'Quadrada'], ['retrato', 'Retrato'], ['paisagem', 'Paisagem']];
    const STATUS = { healthy: ['good', 'funcionando'], degraded: ['warn', 'instável'], unknown: ['', 'sem dados'], down: ['bad', 'fora do ar'] };

    function pick(o) {
        o = o || {}; const kind = o.kind || 'cmd', editing = kind === 'edit';
        return new Promise(resolve => {
            let done = false, sel = '', size = mem('size') || 'quadrada', filter = 'all', q = '', list = [];
            const finish = v => { if (done) return; done = true; resolve(v); };
            const w = LumeUI.modal({ title: editing ? 'Qual modelo vai editar a imagem?' : 'Qual modelo de imagem usar?', width: 600, sticky: true, onClose: () => finish(null) });
            const top = el('div', 'li-top');
            top.appendChild(el('div', 'li-ask', kind === 'ai' ? T('A IA quer criar uma imagem. Confira o pedido, escolha o modelo (o preço está em cada um) e confirme.') : editing ? T('Diga o que mudar e escolha o modelo (só aparecem os que editam imagens).') : T('Escolha o modelo de imagem. O preço está em cada um.')));
            const ta = el('textarea', 'li-prompt'); ta.value = o.prompt || ''; ta.placeholder = editing ? T('O que mudar na imagem?') : T('Descreva a imagem'); ta.maxLength = 1500; top.appendChild(ta);
            if (!editing) LumeUI.seg(top, SIZES, size, v => { size = v; memSet('size', v); });
            const fil = el('div', 'li-filters'), search = el('input'); search.type = 'text'; search.placeholder = T('Buscar modelo...'); search.oninput = () => { q = search.value.trim().toLowerCase(); draw(); }; fil.appendChild(search);
            const chips = [['all', 'Todos'], ['free', 'Sem pollen pago'], ['cheap', 'Baratos'], ['ok', 'Funcionando']].map(([v, l]) => { const b = el('button', 'li-chip' + (v === 'all' ? ' on' : ''), T(l)); b.type = 'button'; b.onclick = () => { filter = v; chips.forEach(c => c.classList.toggle('on', c === b)); draw(); }; fil.appendChild(b); return b; });
            top.appendChild(fil);
            const box = el('div', 'li-list'); box.appendChild(el('div', 'li-empty', T('Carregando modelos...')));
            w.body.append(top, box);
            const selLbl = el('div', 'li-sel'), go = LumeUI.button(w.foot, editing ? 'Editar imagem' : 'Gerar imagem', () => { const m = list.find(x => x.id === sel); if (!m) return; const p = ta.value.trim(); if (!p) { ta.focus(); return; } memSet(kind === 'edit' ? 'edit' : 'gen', m.id); finish({ model: m.id, title: m.title, size, prompt: p, price: m.priceTxt }); w.close(); }, 'primary');
            LumeUI.button(w.foot, 'Cancelar', () => w.close()); w.foot.prepend(selLbl);
            const draw = () => {
                const vis = list.filter(m => (!editing || m.edit) && (filter !== 'free' || !m.paid) && (filter !== 'cheap' || (m.price != null && m.price <= 0.02)) && (filter !== 'ok' || m.status === 'healthy')
                    && (!q || (m.title + ' ' + m.id + ' ' + m.desc + ' ' + m.pub).toLowerCase().includes(q)));
                box.innerHTML = '';
                if (!vis.length) { box.appendChild(el('div', 'li-empty', T('Nenhum modelo com esse filtro.'))); }
                vis.forEach(m => {
                    const c = el('button', 'li-card' + (m.id === sel ? ' on' : '')); c.type = 'button';
                    const main = el('div', 'li-main'), name = el('div', 'li-name', m.title); if (m.pub) name.appendChild(el('small', '', m.pub + (m.community ? ' · ' + T('comunidade') : '')));
                    const tags = el('div', 'li-tags'), st = STATUS[m.status] || STATUS.unknown; tags.appendChild(el('span', 'li-tag ' + st[0], T(st[1]) + (m.status === 'healthy' || m.status === 'degraded' ? ' ' + m.ok + '%' : '')));
                    if (m.paid) tags.appendChild(el('span', 'li-tag warn', '💎 ' + T('só com pollen pago'))); else tags.appendChild(el('span', 'li-tag good', T('serve no saldo grátis')));
                    if (m.edit && !editing) tags.appendChild(el('span', 'li-tag', T('também edita imagens')));
                    main.append(name, el('div', 'li-price', m.priceTxt.replace('gratis', T('grátis'))), el('div', 'li-desc', m.desc || T('(sem descrição)')), tags);
                    c.append(el('span', 'li-dot'), main); c.onclick = () => { sel = m.id; selLbl.textContent = m.title; box.querySelectorAll('.li-card').forEach(x => x.classList.toggle('on', x === c)); };
                    box.appendChild(c);
                });
            };
            models().then(l => {
                list = l; const last = mem(editing ? 'edit' : 'gen'), usable = l.filter(m => !editing || m.edit);
                const first = usable.find(m => m.id === last) || usable.find(m => !m.paid && m.status === 'healthy') || usable[0];
                if (first) { sel = first.id; selLbl.textContent = first.title; }
                draw(); const on = box.querySelector('.li-card.on'); if (on) on.scrollIntoView({ block: 'nearest' });
            }).catch(e => { box.innerHTML = ''; box.appendChild(el('div', 'li-empty', String((e && e.message) || e))); });
            setTimeout(() => ta.focus(), 50);
        });
    }
    window.lumeImage = { models, pick };
})();
