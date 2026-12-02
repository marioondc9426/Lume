/* Painel de baixo: Terminal (varias abas, so na janela do proprio PC), Navegador e Celular (abrir esta conversa em outro aparelho). */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const botao = (texto, fn, cls) => { const b = el('button', cls, texto); b.type = 'button'; b.onclick = fn; return b; };
    const post = async (caminho, corpo) => { try { const r = await fetch(API + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }); const d = await r.json(); if (!r.ok && !d.error) d.error = 'HTTP ' + r.status; return d; } catch (e) { return { error: 'Servidor não respondeu.' }; } };
    const css = document.createElement('style');
    css.textContent = `
        #lp { position: fixed; top: 44px; right: 0; bottom: 0; width: var(--lp-w, 460px); display: flex; flex-direction: column; background: var(--bg-sidebar); color: var(--text-main); border-left: 1px solid var(--border-color); z-index: 4400; animation: lpEntra .22s ease; }
        body.lp-aberto[data-ui] #main { margin-right: var(--lp-w, 460px); }
        body.lp-aberto[data-theme="claude-full"]:not(.cl-fechado) #cl-panel { right: var(--lp-w, 460px); }
        @media (min-width: 1000px) {
            body.lp-aberto[data-ui][data-theme="claude-full"]:not(.cl-fechado) #main { margin-right: calc(300px + var(--lp-w, 460px)); }
            body.lp-aberto[data-ui][data-theme="claude-full"].cl-fechado #main { margin-right: var(--lp-w, 460px); }
        }
        @media (max-width: 1400px) {   /* sem espaco para os dois paineis: o de ambiente da lugar */
            body.lp-aberto[data-ui][data-theme="claude-full"] #cl-panel { display: none; }
            body.lp-aberto[data-ui][data-theme="claude-full"]:not(.cl-fechado) #main { margin-right: var(--lp-w, 460px); }
        }
        body.lp-aberto #perf-monitor:not([style*="left:"]) { margin-right: var(--lp-w, 460px); }
        @media (max-width: 760px) { #lp { width: 100%; } body.lp-aberto[data-ui] #main { margin-right: 0; } }
        #lp .alca { position: absolute; top: 0; bottom: 0; left: -4px; width: 8px; cursor: ew-resize; }
        #lp header { display: flex; gap: 4px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--border-color); overflow-x: auto; scrollbar-width: none; } #lp header::-webkit-scrollbar { display: none; }
        #lp header button { margin: 0; padding: 4px 12px; background: none; border: 0; border-radius: 7px; color: var(--text-muted); font: inherit; font-size: .86em; cursor: pointer; white-space: nowrap; }
        #lp header button.on, #lp header button:hover { background: var(--bg-input); color: var(--text-main); } #lp header .fim { margin-left: auto; }
        #lp .corpo { flex: 1; min-height: 0; display: flex; flex-direction: column; }
        #lp .tela { flex: 1; overflow: auto; padding: 12px 14px; font: 13px/1.45 'Cascadia Mono', Consolas, monospace; cursor: text; user-select: text; }
        #lp .tela .l { display: block; white-space: pre-wrap; overflow-wrap: anywhere; font-style: normal; font-weight: 400; } #lp .tela b.l { margin-top: 2px; } #lp .tela i.l { color: #ff6b6b; }
        #lp .tela .agora { display: flex; gap: 0; margin: 0; font: inherit; color: inherit; cursor: text; flex-wrap: wrap; }
        #lp .tela .agora span { white-space: pre-wrap; overflow-wrap: anywhere; }
        #lp .tela .cx { position: relative; flex: 1 1 8ch; min-width: 8ch; display: flex; }
        #lp .tela .cur { position: absolute; top: 2px; width: 1ch; height: 1.15em; border: 1px solid #1e9bff; box-sizing: border-box; pointer-events: none; }
        #lp .tela input:focus ~ .cur { background: #1e9bff; mix-blend-mode: difference; animation: lpPisca 1.1s steps(1) infinite; }
        @keyframes lpPisca { 50% { opacity: 0; } } body.no-anim #lp .cur { animation: none !important; }
        #lp header .aba { display: flex; align-items: center; border-radius: 9px; flex: none; } #lp header .aba.on { background: var(--bg-input); }
        #lp header .aba button { display: flex; align-items: center; gap: 8px; background: none !important; } #lp header .aba.on button, #lp header .aba:hover button { color: var(--text-main); }
        #lp header .aba svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        #lp header .aba .x { padding: 4px 8px; font-size: .8em; }
        #lp .tela .agora input { flex: 1; min-width: 0; width: 100%; caret-color: transparent !important; margin: 0; padding: 0; border: 0; border-radius: 0; outline: 0; box-shadow: none; background: transparent !important; color: inherit; font: inherit; }
        #lp pre { flex: 1; margin: 0; padding: 10px 14px; overflow: auto; font: 12.5px/1.5 'Cascadia Mono', Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
        #lp input { flex: 1; min-width: 0; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-input); color: var(--text-main); font: inherit; }
        #lp iframe { flex: 1; border: 0; background: #fff; }
        #lp .nav { display: flex; gap: 4px; align-items: center; padding: 7px 10px; border-bottom: 1px solid var(--border-color); } #lp .info button { margin: 0; white-space: nowrap; }
        #lp .nav .ic, #lp header .troca button { flex: none; width: 28px; height: 28px; display: grid; place-items: center; margin: 0; padding: 0; background: none; border: 0; border-radius: 7px; color: var(--text-muted); cursor: pointer; }
        #lp .nav .ic:hover:not(:disabled), #lp header .troca button:hover, #lp header .troca button.on { background: var(--bg-input); color: var(--text-main); } #lp .nav .ic:disabled { opacity: .35; cursor: default; }
        #lp .nav svg, #lp header .troca svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
        #lp .nav input { margin: 0 4px; height: 30px; font-size: .86em; }
        #lp header .troca { display: flex; gap: 2px; margin-left: auto; padding-left: 8px; flex: none; }
        #lp .arqs { flex: 1; min-height: 0; display: flex; }
        #lp .ver { flex: 1; min-width: 0; display: flex; flex-direction: column; } #lp .ver .nome { padding: 8px 14px; border-bottom: 1px solid var(--border-color); font-size: .82em; color: var(--text-muted); overflow-wrap: anywhere; } #lp .ver pre { white-space: pre; overflow-wrap: normal; }
        #lp .arvore { width: min(230px, 48%); display: flex; flex-direction: column; border-left: 1px solid var(--border-color); } #lp .arvore input { flex: none; margin: 8px; font-size: .84em; } #lp .itens { flex: 1; overflow: auto; padding-bottom: 12px; }
        #lp .itens button { display: block; width: 100%; margin: 0; padding: 4px 8px; background: none; border: 0; color: var(--text-main); font: inherit; font-size: .84em; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; } #lp .itens button:hover, #lp .itens button.on { background: var(--bg-input); }
        #lp .vazio { flex: 1; display: grid; place-items: center; padding: 24px; text-align: center; color: var(--text-muted); font-size: .9em; }
        #lp .info { padding: 14px 18px; overflow: auto; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
        #lp .info code { user-select: all; overflow-wrap: anywhere; }
        #lp .lado { flex: 1; min-height: 0; display: flex; flex-direction: column; } #lp .diff { flex: 1; margin: 0; }
        @keyframes lpEntra { from { transform: translateX(30px); opacity: 0; } } body.no-anim #lp { animation: none; }`;
    document.head.appendChild(css);

    let painel = null, aba = 'term', n = 0;
    const abas = [];
    const novaAba = () => { const t = { id: ++n, cwd: '', log: [], hist: [], i: 0, rodando: false }; abas.push(t); return t; };
    let atual = null, arquivo = '', pagina = null, np = 0;
    const paginas = [], novaPagina = () => { const g = { id: ++np, hist: [], i: -1 }; paginas.push(g); return g; };
    const nomeDe = g => { try { return new URL(g.hist[g.i]).hostname.replace(/^www\./, '').slice(0, 22); } catch (e) { return T('Nova aba'); } };
    function alteracao(nome) { arquivo = nome; aba = ''; abrir('diff'); }
    function fechar() { if (painel) painel.remove(); painel = null; document.body.classList.remove('lp-aberto'); }
    function abrir(qual) {
        if (window.lumePago && !lumePago.pode(qual === 'side' ? 'paralela' : 'painel')) return;
        if (painel && qual === aba) return fechar();
        aba = qual || aba;
        if (!painel) {
            painel = el('div'); painel.id = 'lp'; document.body.appendChild(painel); document.body.classList.add('lp-aberto');
        }
        desenhar();
    }
    function desenhar() {
        painel.textContent = '';
        const alca = el('div', 'alca'), topo = el('header'), corpo = el('div', 'corpo');
        alca.onpointerdown = e => { alca.setPointerCapture(e.pointerId); alca.onpointermove = m => document.body.style.setProperty('--lp-w', Math.max(320, Math.min(innerWidth - 420, innerWidth - m.clientX)) + 'px'); alca.onpointerup = () => { alca.onpointermove = null; }; };
        if (!atual) atual = abas[0] || novaAba();
        const ICONE = { term: '<path d="m5 7 6 5-6 5M13 18h6"/>', nav: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16"/>', cel: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>', side: '<path d="M4 5h16v11H9l-5 4z"/>', diff: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v6M9 11h6M9 17h6"/>' };
        ICONE.files = '<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>';
        const svg = k => `<svg viewBox="0 0 24 24">${ICONE[k]}</svg>`;
        const ficha = (tipo, titulo, ativa, abrirla, fecharla) => {
            const g = el('span', 'aba' + (ativa ? ' on' : '')), b = botao('', abrirla); b.innerHTML = svg(tipo) + '<span></span>'; b.lastChild.textContent = titulo; g.appendChild(b);
            if (fecharla) { const x = botao('✕', fecharla, 'x'); x.title = T('Fechar aba'); g.appendChild(x); }
            topo.appendChild(g);
        };
        const mais = (titulo, fn) => { const b = botao('+', fn, 'mais'); b.title = T(titulo); topo.appendChild(b); };
        if (aba === 'term') {
            abas.forEach(t => ficha('term', 'Terminal ' + t.id, t === atual, () => { atual = t; desenhar(); }, () => { abas.splice(abas.indexOf(t), 1); if (atual === t) atual = abas[abas.length - 1] || null; if (!abas.length) return fechar(); desenhar(); }));
            mais('Novo terminal', () => { atual = novaAba(); desenhar(); });
        } else if (aba === 'nav') {
            if (!pagina) pagina = paginas[0] || novaPagina();
            paginas.forEach(g => ficha('nav', nomeDe(g), g === pagina, () => { pagina = g; desenhar(); }, () => { paginas.splice(paginas.indexOf(g), 1); if (pagina === g) pagina = paginas[paginas.length - 1] || null; if (!paginas.length) return fechar(); desenhar(); }));
            mais('Nova aba', () => { pagina = novaPagina(); desenhar(); });
        } else ficha(aba, aba === 'files' ? T('Arquivos') : aba === 'cel' ? T('Celular') : aba === 'side' ? T('Conversa paralela') : arquivo.split('/').pop(), true, () => {}, null);
        const troca = el('span', 'troca');
        [['term', 'Terminal'], ['files', 'Arquivos'], ['nav', 'Navegador'], ['cel', 'Celular'], ['side', 'Conversa paralela']].concat(arquivo ? [['diff', 'Alterações']] : []).forEach(([k, nome]) => {
            const b = botao('', () => { aba = k; desenhar(); }, aba === k ? 'on' : ''); b.innerHTML = svg(k); b.title = T(nome); b.setAttribute('aria-label', T(nome)); troca.appendChild(b);
        });
        const largo = botao('⤢', () => { const grande = document.body.classList.toggle('lp-largo'); document.body.style.setProperty('--lp-w', grande ? Math.max(460, innerWidth - 420) + 'px' : '460px'); }); largo.title = T('Alargar o painel');
        troca.append(largo, botao('✕', fechar)); topo.appendChild(troca);
        painel.append(alca, topo, corpo);
        if (aba === 'term') terminal(corpo, atual); else if (aba === 'files') arquivos(corpo);
        else if (aba === 'nav') navegador(corpo, pagina);
        else if (aba === 'side') { const d = el('div', 'lado'); corpo.appendChild(d); lumeExtra.montarLado(d); }
        else if (aba === 'diff') { const pre = el('pre', 'diff lx-diff'); corpo.appendChild(pre); lumeExtra.pintarDiff(arquivo, pre); }
        else celular(corpo);
    }

    // ---------- terminal: com cara de terminal (aviso, "PS pasta>" e digitacao na propria linha); cada comando roda inteiro e devolve a saida ----------
    const prompt = t => !t.cwd ? '> ' : t.cwd.startsWith('/') ? t.cwd + '$ ' : 'PS ' + t.cwd + '> ';
    async function apresentar(t) {   // primeira vez da aba: descobre a pasta e a versao, como o terminal de verdade mostra ao abrir
        t.aberto = true; t.rodando = true;
        const d = await post('/api/terminal', { cmd: 'echo "$($PSVersionTable.PSVersion)"', cwd: t.cwd });
        t.rodando = false;
        if (d.error) t.log.push(['i', T(d.error)]);
        else { t.cwd = d.cwd; const v = (d.out || '').trim(); if (/^\d+\.\d+/.test(v)) t.log.push(['span', 'PowerShell ' + v]); }
        if (painel && aba === 'term' && atual === t) desenhar();
    }
    function terminal(corpo, t) {
        const tela = el('div', 'tela'), saida = el('div'), linha = el('label', 'agora'), campo = el('input');
        campo.spellcheck = false; campo.autocomplete = 'off'; campo.setAttribute('aria-label', T('Comando')); campo.value = t.rascunho || ''; campo.oninput = () => { t.rascunho = campo.value; };
        t.log.forEach(([tag, txt]) => saida.appendChild(el(tag, 'l', txt)));
        // cursor em bloco, como no terminal (a fonte e de largura fixa: a posicao e a quantidade de letras)
        const caixa = el('span', 'cx'), cursor = el('i', 'cur'), mover = () => { cursor.style.left = `calc(${campo.selectionStart ?? campo.value.length}ch - ${campo.scrollLeft}px)`; };
        caixa.append(campo, cursor); ['input', 'keyup', 'click', 'select', 'focus', 'scroll'].forEach(ev => campo.addEventListener(ev, () => setTimeout(mover, 0)));
        linha.append(el('span', '', t.rodando ? '' : prompt(t)), caixa); campo.readOnly = !!t.rodando; setTimeout(mover, 0);
        campo.onkeydown = async e => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { t.i = Math.max(0, Math.min(t.hist.length, t.i + (e.key === 'ArrowUp' ? -1 : 1))); campo.value = t.rascunho = t.hist[t.i] || ''; e.preventDefault(); return; }
            if (e.key === 'c' && e.ctrlKey && !String(getSelection())) { t.log.push(['span', prompt(t) + campo.value + '^C']); campo.value = t.rascunho = ''; desenhar(); return; }
            if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); t.log = []; return desenhar(); }
            if (e.key !== 'Enter' || t.rodando) return;
            const cmd = campo.value.trim(); campo.value = t.rascunho = '';
            if (/^(clear|cls)$/i.test(cmd)) { t.log = []; return desenhar(); }
            t.log.push(['b', prompt(t) + cmd]); if (!cmd) return desenhar();
            t.hist.push(cmd); t.i = t.hist.length; t.rodando = true; desenhar();
            const d = await post('/api/terminal', { cmd, cwd: t.cwd });
            if (d.error) t.log.push(['i', T(d.error)]); else { if (d.out && d.out.trim()) t.log.push([d.code ? 'i' : 'span', d.out.replace(/^\n+|\n+$/g, '')]); t.cwd = d.cwd || t.cwd; }
            t.rodando = false; if (t.log.length > 400) t.log.splice(0, t.log.length - 400);
            if (painel && aba === 'term' && atual === t) desenhar();
        };
        tela.onclick = () => { if (!String(getSelection())) campo.focus(); };
        tela.append(saida, linha); corpo.appendChild(tela);
        setTimeout(() => { campo.focus({ preventScroll: true }); tela.scrollTop = tela.scrollHeight; }, 0);
        if (!t.aberto) apresentar(t);
    }

    // ---------- navegador: abas, voltar/avancar (dos enderecos digitados; cliques dentro do site o navegador nao deixa ver) e barra de endereco ----------
    function navegador(corpo, g) {
        const barra = el('div', 'nav'), campo = el('input'), quadro = el('iframe'), aviso = el('div', 'vazio');
        const atualUrl = () => g.hist[g.i] || '';
        const icone = (titulo, desenho, fn, apagado) => { const b = botao('', fn, 'ic'); b.innerHTML = `<svg viewBox="0 0 24 24">${desenho}</svg>`; b.title = T(titulo); b.setAttribute('aria-label', T(titulo)); b.disabled = !!apagado; return b; };
        campo.placeholder = T('Endereço ou pesquisa'); campo.value = atualUrl();
        quadro.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups'); quadro.setAttribute('referrerpolicy', 'no-referrer'); quadro.hidden = !atualUrl(); aviso.hidden = !!atualUrl();
        aviso.textContent = T('Digite um endereço. Se o site ficar em branco, ele não deixa abrir aqui: use os botões ao lado da barra.');
        const url = () => { const v = campo.value.trim(); if (!v) return ''; if (/^https?:\/\//i.test(v)) return v; return /^[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(v) ? 'https://' + v : 'https://duckduckgo.com/html/?q=' + encodeURIComponent(v); };
        const ir = () => { const u = url(); if (!u) return; try { if (new URL(u).origin === location.origin) { showInfo(T('O próprio Lume não abre aqui dentro.')); return; } } catch (e) { return; } g.hist.splice(g.i + 1); g.hist.push(u); g.i = g.hist.length - 1; desenhar(); };
        campo.onkeydown = e => { if (e.key === 'Enter') ir(); }; campo.onfocus = () => campo.select();
        const fora = what => async () => { const u = atualUrl() || url(); if (!u) return; const d = await post('/api/claude_tool', { what, url: u }); if (d.error) showInfo(T(d.error)); };
        barra.append(icone('Voltar', '<path d="M19 12H5M11 6l-6 6 6 6"/>', () => { g.i--; desenhar(); }, g.i <= 0), icone('Avançar', '<path d="M5 12h14M13 6l6 6-6 6"/>', () => { g.i++; desenhar(); }, g.i >= g.hist.length - 1),
            icone('Recarregar', '<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>', () => { if (atualUrl()) quadro.src = atualUrl(); }, !atualUrl()), campo,
            icone('Abrir em janela do Lume', '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 9h16"/>', fora('window')), icone('Abrir no Firefox', '<path d="M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5"/>', fora('browser')));
        if (atualUrl()) quadro.src = atualUrl(); else setTimeout(() => campo.focus(), 0);
        corpo.append(barra, aviso, quadro);
    }

    // ---------- arquivos: visualizador a esquerda, arvore com filtro a direita ----------
    const pastas = new Set(); let aberto = '';
    function arquivos(corpo) {
        const caixa = el('div', 'arqs'), ver = el('div', 'ver'), lado = el('div', 'arvore'), filtro = el('input'), lista = el('div', 'itens');
        filtro.placeholder = T('Filtrar'); lado.append(filtro, lista); caixa.append(ver, lado); corpo.appendChild(caixa);
        const vazio = texto => { ver.textContent = ''; ver.appendChild(el('div', 'vazio', texto)); };
        async function mostrar(caminho) {
            aberto = caminho; lista.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === caminho));
            const d = await post('/api/files', { path: caminho });
            if (d.error || d.text == null) return vazio(T(d.error || 'Esse arquivo não é de texto.'));
            ver.textContent = ''; ver.append(el('div', 'nome', caminho), el('pre', '', d.text + (d.cut ? '\n…' : '')));
        }
        async function listar(caminho, onde, nivel) {
            const d = await post('/api/files', { path: caminho }); if (d.error) { onde.appendChild(el('div', 'vazio', T(d.error))); return; }
            (d.items || []).forEach(([nome, dir]) => {
                const c = caminho ? caminho + '/' + nome : nome, grupo = el('div', 'item'), b = botao((dir ? (pastas.has(c) ? '⌄ ' : '› ') : '') + nome, async () => {
                    if (!dir) return mostrar(c);
                    if (pastas.delete(c)) { grupo.lastChild.remove(); b.textContent = '› ' + nome; return; }
                    pastas.add(c); b.textContent = '⌄ ' + nome; const f = el('div'); grupo.appendChild(f); await listar(c, f, nivel + 1);
                }, c === aberto ? 'on' : '');
                b.dataset.c = c; b.dataset.n = nome.toLowerCase(); b.title = c; b.style.paddingLeft = 10 + nivel * 14 + (dir ? 0 : 12) + 'px'; grupo.appendChild(b); onde.appendChild(grupo);
                if (dir && pastas.has(c)) { const f = el('div'); grupo.appendChild(f); listar(c, f, nivel + 1); }
            });
        }
        filtro.oninput = () => { const q = filtro.value.trim().toLowerCase(); [...lista.querySelectorAll('.item')].reverse().forEach(g => { const achou = !q || g.firstChild.dataset.n.includes(q) || [...g.querySelectorAll(':scope > div > .item')].some(x => !x.hidden); g.hidden = !achou; }); };
        listar('', lista, 0); if (aberto) mostrar(aberto); else vazio(T('Os arquivos abertos aparecem aqui. Escolha um na árvore.'));
    }

    // ---------- celular: o historico fica no PC, entao o mesmo endereco no outro aparelho mostra as mesmas conversas ----------
    async function celular(corpo) {
        const info = el('div', 'info'); corpo.appendChild(info); info.textContent = T('Carregando…');
        const d = await post('/api/claude_tool', { what: 'remote' }); info.textContent = '';
        if (d.error) { info.textContent = T(d.error); return; }
        if (!d.enabled) { info.append(el('div', '', T('O acesso pela rede está desligado. Ligue em Configurações > Servidor (a senha continua valendo) e volte aqui.')), botao(T('Abrir Configurações'), () => { openSettings(); showSettingsSection('servidor'); }, 'btn btn-primary')); return; }
        info.appendChild(el('div', '', T('No outro aparelho (mesma rede ou Tailscale), abra um destes endereços e entre com a sua senha. A conversa atual abre direto:')));
        d.urls.forEach(u => { const link = u + '/#chat=' + encodeURIComponent(currentChatId || ''); const l = el('div'); l.append(el('code', '', link), document.createTextNode(' '), botao(T('Copiar'), () => { copyText(link); showInfo(T('Copiado')); }, 'btn btn-secondary')); info.appendChild(l); });
        info.appendChild(el('small', '', T('O outro aparelho mostra o que já está salvo; recarregue a página para ver mensagens novas.')));
    }
    // link com #chat=... abre direto aquela conversa
    const pedido = /^#chat=([^&]+)/.exec(location.hash);
    if (pedido) { let vezes = 0; const t = setInterval(() => { const id = decodeURIComponent(pedido[1]); if (typeof initDone !== 'undefined' && initDone && chats[id]) { clearInterval(t); loadChat(id); history.replaceState(null, '', location.pathname); } else if (++vezes > 80) clearInterval(t); }, 250); }

    // ---------- topo da barra lateral (no lugar da logo): menu, recolher, voltar/avancar entre conversas e Chat/Code em icones ----------
    const lateral = document.getElementById('sidebar'), marca = lateral && lateral.querySelector('h2.brand');
    if (marca && !window.__LUME_IOS) {
        const linha = el('div'); linha.id = 'lp-topo';
        const ic = (titulo, desenho, fn, pai) => { const b = botao('', fn); b.innerHTML = `<svg viewBox="0 0 24 24">${desenho}</svg>`; b.title = T(titulo); b.setAttribute('aria-label', T(titulo)); (pai || linha).appendChild(b); return b; };
        const vistos = []; let pos = -1, andando = false;
        const original = window.loadChat;
        window.loadChat = function (id, ...resto) { const r = original.call(this, id, ...resto); if (!andando && vistos[pos] !== id) { vistos.splice(pos + 1); vistos.push(id); pos = vistos.length - 1; } pintar(); return r; };
        const passo = d => { let i = pos + d; while (i >= 0 && i < vistos.length && !chats[vistos[i]]) i += d; if (i < 0 || i >= vistos.length) return; pos = i; andando = true; try { window.loadChat(vistos[i]); } finally { andando = false; } };
        ic('Configurações', '<path d="M4 7h16M4 12h12M4 17h16"/>', () => openSettings());
        ic('Recolher a barra lateral', '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M10 5v14"/>', () => toggleSide());
        const volta = ic('Voltar', '<path d="m14 6-6 6 6 6"/>', () => passo(-1)), vai = ic('Avançar', '<path d="m10 6 6 6-6 6"/>', () => passo(1));
        const modos = el('span', 'modos'); linha.appendChild(modos);
        const chat = ic('Chat', '<path d="M4 5h16v11H9l-5 4z"/>', () => { switchTab('chat'); pintar(); }, modos);
        const codigo = ic('Code', '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>', () => { switchTab('code'); pintar(); }, modos);
        function pintar() { volta.disabled = pos <= 0; vai.disabled = pos >= vistos.length - 1; chat.classList.toggle('on', currentTab !== 'code'); codigo.classList.toggle('on', currentTab === 'code'); }
        marca.before(linha); setInterval(pintar, 1000); pintar();
        const est = el('style'); est.textContent = `
            #lp-topo { display: none; }
            @media (min-width: 761px) {
                body[data-ui] #sidebar h2.brand, body[data-ui] #sidebar #side-collapse, body[data-ui] #sidebar :has(> .tab):not(#set-server):not(.set-tabs) { display: none !important; }
                body[data-ui] #lp-topo { display: flex; align-items: center; gap: 2px; flex: none; margin: 0 0 8px; }
                #lp-topo button { width: 30px; height: 28px; display: grid; place-items: center; margin: 0; padding: 0; background: none; border: 0; border-radius: 7px; color: var(--text-muted); cursor: pointer; }
                #lp-topo button:hover:not(:disabled), #lp-topo .modos button.on { background: var(--bg-input); color: var(--text-main); } #lp-topo button:disabled { opacity: .35; cursor: default; }
                #lp-topo .modos { display: flex; gap: 2px; margin-left: auto; padding: 2px; border-radius: 9px; background: color-mix(in srgb, var(--text-muted) 10%, transparent); }
                #lp-topo svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
                body.side-collapsed #side-open { display: block; }
            }`; document.head.appendChild(est);
    }
    window.lumePanel = { abrir, fechar, alteracao };
})();
