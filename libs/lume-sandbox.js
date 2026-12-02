/* Configuracoes > Sandbox: computadores Linux da Pollinations (criar, entrar, pausar, apagar) e quais a IA pode usar. */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const geral = document.getElementById('set-general'); if (!geral) return;
    const css = el('style');
    css.textContent = `.sb-modos { display: flex; gap: 2px; padding: 3px; border-radius: 12px; background: var(--bg-input); } .sb-modos button { flex: 1; margin: 0; padding: 6px; border: 0; border-radius: 9px; background: none; color: var(--text-main); font: inherit; cursor: pointer; } .sb-modos button.on { background: var(--accent); color: #fff; }
        .sb-card { padding: 12px 14px; margin-top: 10px; border: 1px solid var(--border-color); border-radius: 14px; } .sb-cab { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; } .sb-cab b { flex: 1; min-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .sb-botoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; } .sb-botoes button { margin: 0; padding: 5px 12px; } .sb-botoes :is(select, input) { margin: 0; width: auto; }
        .sb-estado { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; font-size: .86em; } .sb-estado > span { flex: 1; min-width: 160px; } .sb-estado > i { width: 11px; height: 11px; border-radius: 50%; background: #888; flex-shrink: 0; }
        .sb-estado > i.ligado { background: #35c46a; } .sb-estado > i.parado { background: #e2b23c; } .sb-estado > i.erro { background: #e5534b; } .sb-estado > i.espera { background: #4d7cfe; animation: sbPisca .9s ease-in-out infinite alternate; }
        .sb-selo { padding: 2px 9px; border-radius: 999px; font-size: .75em; background: rgba(53,196,106,.18); color: #35c46a; } .sb-selo.parado { background: rgba(226,178,60,.18); color: #e2b23c; }
        .sb-specs { margin-top: 6px; } .sb-botoes .sb-copia { border: 1px solid var(--border-color); border-radius: 9px; background: var(--bg-input); color: var(--text-main); font: .78em ui-monospace,Consolas,monospace; cursor: pointer; }
        .sb-barra { height: 6px; margin-top: 10px; border-radius: 99px; background: var(--bg-input); overflow: hidden; } .sb-barra i { display: block; height: 100%; width: 35%; border-radius: 99px; background: var(--accent); animation: sbVai 1.2s ease-in-out infinite alternate; }
        @keyframes sbVai { from { margin-left: 0; } to { margin-left: 65%; } } body.no-anim .sb-barra i { animation: none; } @media (prefers-reduced-motion: reduce) { .sb-barra i { animation: none !important; } }
        .sb-gasto { width: 100%; opacity: .75; font-size: .8em; }
        .sb-acoes { display: flex; gap: 8px; flex-wrap: wrap; } .sb-acoes button { margin: 0; width: auto; padding: 4px 12px; }
        @keyframes sbPisca { to { opacity: .25; transform: scale(.75); } } body.no-anim .sb-estado > i { animation: none; } @media (prefers-reduced-motion: reduce) { .sb-estado > i { animation: none !important; } }`;
    document.head.appendChild(css);
    const titulo = el('div', 'section-title', 'Sandbox'), g = el('div', 'form-group'); g.id = 'sb-grupo';
    const modos = el('div', 'sb-modos'), area = el('div');
    g.append(el('label', '', T('Dar suporte para a IA nos sandboxes')), modos, el('span', 'hint', T('Computadores Linux na nuvem da Pollinations. Cobram por segundo ligado; pausados não cobram. Na aba Code, a IA pede permissão antes de cada comando.')), area);
    geral.append(titulo, g);
    let estado = null, carregando = false, criando = null, saldo = null;   // saldo = pollen da conta   // criando = { t0, nome } enquanto o sandbox nasce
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
        { // pollen: saldo e quanto os sandboxes ligados gastam por hora (o preco do modelo de cada um)
            const ligados = (e.boxes || []).filter(x => x.state !== 'paused'), porHora = ligados.reduce((n, x) => { const t = (e.templates || []).find(m => m.id === x.template) || (e.templates || []).find(m => m.cpu === x.cpu && m.memory === x.memory); return n + (t ? t.hour : 0); }, 0);
            const linha = el('p', 'hint'); linha.id = 'sb-pollen'; linha.textContent = '🌸 ' + (saldo != null ? T('saldo') + ' ' + saldo.toFixed(3) + ' pollen' : T('saldo indisponível')) + (ligados.length ? ' · ' + T('{n} ligado(s) gastando ≈ {h}/h', { n: ligados.length, h: porHora.toFixed(4) }) : ' · ' + T('nenhum ligado: sem gasto'));
            area.appendChild(linha);
        }
        if (e.templates && e.templates.length) {
            const modelo = el('select'), nome = el('input'); nome.type = 'text'; nome.placeholder = T('Nome (opcional)');
            e.templates.forEach(t => modelo.add(new Option(`${t.name} · ${t.cpu} vCPU · ${Math.round(t.memory / 1024)} GB · ${t.provider} · ≈ $${t.hour}/h`, t.id)));
            const criar = duas('Criar sandbox', T('Gasta saldo: clique de novo'), async () => {
                criando = { t0: Date.now(), nome: nome.value || modelo.options[modelo.selectedIndex].textContent.split(' · ')[0], erro: '' }; desenhar();
                const r = await pede({ action: 'create', template: modelo.value, name: nome.value });
                if (r.error) criando = { ...criando, erro: r.error, fim: true }; else criando = null;
                await carregar(); desenhar();
            }, 'btn-primary'); criar.disabled = !!(criando && !criando.fim);
            topo.append(modelo, nome, criar);
        }
        if (criando) {   // cartao provisorio: mostra que esta funcionando e ha quantos segundos
            const c = el('div', 'sb-card'), t = el('b', '', criando.fim ? '✖ ' + criando.nome : '⏳ ' + criando.nome); c.appendChild(t);
            if (criando.fim) { c.append(el('p', 'hint', criando.erro), botao('Fechar', () => { criando = null; desenhar(); })); }
            else {
                const barra = el('div', 'sb-barra'); barra.appendChild(el('i')); const info = el('p', 'hint'); info.id = 'sb-criando'; c.append(barra, info);
                const tic = () => { const s = Math.floor((Date.now() - criando.t0) / 1000); info.textContent = T(s < 4 ? 'Pedindo o sandbox à Pollinations... {s} s' : s < 25 ? 'Preparando a máquina... {s} s' : 'Ainda criando... {s} s (pode levar um minuto)', { s }); };
                tic(); const id = setInterval(() => { if (!info.isConnected || !criando) return clearInterval(id); tic(); }, 1000);
            }
            area.appendChild(c);
        }
        (e.boxes || []).forEach(x => {
            const c = el('div', 'sb-card'), cab = el('div', 'sb-cab'), l = el('div', 'sb-botoes'), pausado = x.state === 'paused';
            const ate = new Date(x.ends), selo = el('span', 'sb-selo' + (pausado ? ' parado' : ''), T(pausado ? 'pausado' : 'ligado'));
            cab.append(el('b', '', x.name || x.id), selo, el('small', 'hint', !pausado && !isNaN(ate) ? T('até {h}', { h: ate.toLocaleString([], { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) }) : ''));
            const mod = (e.templates || []).find(t => t.id === x.template) || (e.templates || []).find(t => t.cpu === x.cpu && t.memory === x.memory) || {}, disco = x.disk || mod.disk;
            const specs = el('div', 'hint sb-specs', [x.cpu && x.cpu + ' vCPU', x.memory && Math.round(x.memory / 1024) + ' GB ' + T('de memória'), disco && Math.round(disco / 1024) + ' GB ' + T('de disco'), mod.hour && '≈ $' + mod.hour + '/h'].filter(Boolean).join(' · '));
            const copia = (rotulo, texto) => { const b = el('button', 'sb-copia', rotulo); b.type = 'button'; b.title = T('Copiar'); b.onclick = async () => { try { await navigator.clipboard.writeText(texto); showInfo(T('Copiado.'), 2000); } catch (erro) { showInfo(texto, 15000); } }; return b; };
            const ssh = el('div', 'sb-botoes'); ssh.append(copia('⧉ ssh ' + x.id + '.polli', 'ssh ' + x.id + '.polli'), copia(T('⧉ preparar o SSH (uma vez)'), 'npm i -g @pollinations/cli; polli auth login; polli sandbox ssh-config'));
            if (e.mode === 'some') { const k = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = e.ids.includes(x.id); i.onchange = () => permissao('some', i.checked ? e.ids.concat(x.id) : e.ids.filter(v => v !== x.id)); k.append(i, document.createTextNode(' ' + T('IA pode usar'))); cab.appendChild(k); }
            const faz = a => async () => { const r = await pede({ action: a, id: x.id }); if (r.error) showInfo(r.error, 10000); carregar(); };
            l.appendChild(botao('Entrar', () => terminal(x), 'btn-primary'));
            if (!pausado) l.appendChild(duas('+ 30 min', T('Gasta saldo: clique de novo'), faz('more')));
            l.appendChild(pausado ? botao('Retomar', faz('resume')) : botao('Pausar', faz('pause')));
            l.appendChild(duas('Matar', T('Apaga os arquivos: clique de novo'), faz('kill')));
            c.append(cab, specs, ssh, l); area.appendChild(c);
        });
        if (e.boxes && !e.boxes.length) area.appendChild(el('p', 'hint', T('Nenhum sandbox ainda.')));
    }
    async function terminal(x) {   // abre o terminal padrao do Windows ja dentro do sandbox (ssh)
        const r = await pede({ action: 'ssh', id: x.id });
        if (r.error) showInfo(r.error, 12000); else showInfo(T('Abrindo o terminal...'), 3000);
    }
    async function carregar() {
        if (carregando || !auth.local || window.__LUME_IOS) return;
        carregando = true; desenhar();
        const r = await pede({ action: 'list' }); carregando = false;
        if (window.lumePollenBalance) { const b = await lumePollenBalance(true); if (b != null) saldo = b; }
        estado = Object.assign({ mode: 'none', ids: [] }, r); desenhar();
    }
    // so consulta a Pollinations quando a secao aparece na tela
    new IntersectionObserver(v => { if (v.some(x => x.isIntersecting) && !estado) carregar(); }).observe(g);
    desenhar();
    // o estado muda sozinho (o sandbox pausa no fim do tempo): atualiza a cada 20 s enquanto a secao esta na tela, sem atrapalhar um clique de confirmacao
    setInterval(async () => {
        if (!estado || carregando || document.hidden || !g.offsetParent || area.querySelector('[data-certeza]') || area.contains(document.activeElement) && document.activeElement.matches('input, select')) return;
        const r = await pede({ action: 'list' }); if (r.error) return;
        const b = window.lumePollenBalance ? await lumePollenBalance(true) : null, mudou = b != null && b !== saldo; if (b != null) saldo = b;
        if (!mudou && JSON.stringify(r.boxes) === JSON.stringify(estado.boxes)) return;
        estado = Object.assign({}, estado, r); desenhar();
    }, 20000);
    window.lumeSandbox = { carregar, abrir() { if (window.lumePago && !lumePago.pode('painel')) return; openSettings(); setTimeout(() => { showSettingsSection('sandbox'); if (!estado) carregar(); }, 150); } };
})();
