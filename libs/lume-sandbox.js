/* Configuracoes > Sandbox: computadores Linux da Pollinations (criar, entrar, pausar, apagar) e quais a IA pode usar. */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const geral = document.getElementById('set-general'); if (!geral) return;
    const css = el('style');
    css.textContent = `.sb-modos { display: flex; gap: 2px; padding: 3px; border-radius: 12px; background: var(--bg-input); } .sb-modos button { flex: 1; margin: 0; padding: 6px; border: 0; border-radius: 9px; background: none; color: var(--text-main); font: inherit; cursor: pointer; } .sb-modos button.on { background: var(--accent); color: #fff; }
        .sb-card { padding: 12px 14px; margin-top: 10px; border: 1px solid var(--border-color); border-radius: 14px; } .sb-cab { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; } .sb-cab b { flex: 1; min-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .sb-botoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; } .sb-botoes button { margin: 0; padding: 5px 12px; } .sb-botoes :is(select, input) { margin: 0; width: auto; }`;
    document.head.appendChild(css);
    const titulo = el('div', 'section-title', 'Sandbox'), g = el('div', 'form-group'); g.id = 'sb-grupo';
    const modos = el('div', 'sb-modos'), area = el('div');
    g.append(el('label', '', T('Dar suporte para a IA nos sandboxes')), modos, el('span', 'hint', T('Computadores Linux na nuvem da Pollinations. Cobram por segundo ligado; pausados não cobram. Na aba Code, a IA pede permissão antes de cada comando.')), area);
    geral.append(titulo, g);
    let estado = null, carregando = false;
    const pede = async corpo => { try { return await (await fetch(API + '/api/sandbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json(); } catch (e) { return { error: 'Servidor não respondeu.' }; } };
    const botao = (texto, fn, cls) => { const b = el('button', 'btn ' + (cls || 'btn-secondary'), T(texto)); b.type = 'button'; b.onclick = fn; return b; };
    const duas = (texto, pergunta, fn, cls) => botao(texto, e => { const b = e.currentTarget; if (!b.dataset.certeza) { b.dataset.certeza = '1'; b.textContent = pergunta; return; } b.disabled = true; fn(); }, cls);
    async function permissao(mode, ids) { const r = await pede({ action: 'perm', mode, ids }); if (r.error) return showInfo(r.error); estado = estado || {}; estado.mode = r.mode; estado.ids = r.ids; desenhar(); }
    function desenhar() {
        const e = estado || { mode: 'none', ids: [] };
        modos.textContent = '';
        [['all', 'Todos'], ['some', 'Alguns'], ['none', 'Nenhum']].forEach(([m, n]) => { const b = el('button', e.mode === m ? 'on' : '', T(n)); b.type = 'button'; b.setAttribute('aria-pressed', String(e.mode === m)); b.onclick = () => permissao(m, e.ids); modos.appendChild(b); });
        area.textContent = '';
        const topo = el('div', 'sb-botoes'); topo.appendChild(botao(carregando ? 'Procurando...' : 'Atualizar', carregar)); area.appendChild(topo);
        if (e.error) area.appendChild(el('p', 'hint', e.error));
        if (e.templates && e.templates.length) {
            const modelo = el('select'), nome = el('input'); nome.type = 'text'; nome.placeholder = T('Nome (opcional)');
            e.templates.forEach(t => modelo.add(new Option(`${t.name} · ${t.cpu} vCPU · ${Math.round(t.memory / 1024)} GB · ${t.provider} · ≈ $${t.hour}/h`, t.id)));
            topo.append(modelo, nome, duas('Criar sandbox', T('Gasta saldo: clique de novo'), async () => { const r = await pede({ action: 'create', template: modelo.value, name: nome.value }); if (r.error) showInfo(r.error, 10000); carregar(); }, 'btn-primary'));
        }
        (e.boxes || []).forEach(x => {
            const c = el('div', 'sb-card'), cab = el('div', 'sb-cab'), l = el('div', 'sb-botoes'), pausado = x.state === 'paused';
            cab.append(el('b', '', x.name || x.id), el('small', 'hint', x.id + ' · ' + T(pausado ? 'pausado' : 'ligado')));
            if (e.mode === 'some') { const k = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = e.ids.includes(x.id); i.onchange = () => permissao('some', i.checked ? e.ids.concat(x.id) : e.ids.filter(v => v !== x.id)); k.append(i, document.createTextNode(' ' + T('IA pode usar'))); cab.appendChild(k); }
            const faz = a => async () => { const r = await pede({ action: a, id: x.id }); if (r.error) showInfo(r.error, 10000); carregar(); };
            l.appendChild(botao('Entrar', () => terminal(x), 'btn-primary'));
            l.appendChild(pausado ? botao('Retomar', faz('resume')) : botao('Pausar', faz('pause')));
            l.appendChild(duas('Matar', T('Apaga os arquivos: clique de novo'), faz('kill')));
            c.append(cab, l); area.appendChild(c);
        });
        if (e.boxes && !e.boxes.length) area.appendChild(el('p', 'hint', T('Nenhum sandbox ainda.')));
    }
    function terminal(x) {   // console do proprio Lume: nao precisa instalar nada
        const w = LumeUI.modal({ title: 'Sandbox · ' + (x.name || x.id), width: 760, sticky: true });
        const tela = el('pre'), linha = el('form'), pasta = el('span'), campo = el('input'); let cwd = '', hist = [], n = 0;
        tela.style.cssText = 'margin:0;height:52vh;overflow:auto;padding:12px;border-radius:12px;background:#0c0c0c;color:#ddd;font:12.5px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word';
        linha.style.cssText = 'display:flex;gap:8px;align-items:center;margin-top:8px;font:12.5px ui-monospace,Consolas,monospace'; campo.style.cssText = 'flex:1;min-width:0;margin:0;font:inherit'; campo.autocomplete = 'off'; campo.spellcheck = false; pasta.textContent = '$';
        tela.textContent = T('Cada comando roda no sandbox ligado (cobra por segundo). Programas interativos, como nano ou top, não funcionam aqui.') + '\n';
        linha.append(pasta, campo); w.body.append(tela, linha);
        linha.onsubmit = async e => {
            e.preventDefault(); const c = campo.value.trim(); if (!c || campo.disabled) return; hist.push(c); n = hist.length; campo.value = ''; campo.disabled = true;
            if (c === 'clear') { tela.textContent = ''; campo.disabled = false; return campo.focus(); }
            tela.textContent += '\n' + (cwd || '') + ' $ ' + c + '\n'; tela.scrollTop = tela.scrollHeight;
            const r = await pede({ action: 'run', id: x.id, command: c, cwd });
            tela.textContent += r.error ? r.error : r.out; if (!r.error) { cwd = r.cwd; pasta.textContent = cwd + ' $'; }
            tela.scrollTop = tela.scrollHeight; campo.disabled = false; campo.focus();
        };
        campo.onkeydown = e => { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return; e.preventDefault(); n = Math.max(0, Math.min(hist.length, n + (e.key === 'ArrowUp' ? -1 : 1))); campo.value = hist[n] || ''; };
        setTimeout(() => campo.focus(), 60);
    }
    async function carregar() {
        if (carregando || !auth.local || window.__LUME_IOS) return;
        carregando = true; desenhar();
        const r = await pede({ action: 'list' }); carregando = false;
        estado = Object.assign({ mode: 'none', ids: [] }, r); desenhar();
    }
    // so consulta a Pollinations quando a secao aparece na tela
    new IntersectionObserver(v => { if (v.some(x => x.isIntersecting) && !estado) carregar(); }).observe(g);
    desenhar();
    window.lumeSandbox = { carregar, abrir() { if (window.lumePago && !lumePago.pode('painel')) return; openSettings(); setTimeout(() => { showSettingsSection('sandbox'); if (!estado) carregar(); }, 150); } };
})();
