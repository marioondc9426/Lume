/* Temas "completos" e tarefas em segundo plano.
   - Claude (full): painel lateral com Ambiente, Contexto, Saídas e Segundo plano (só em tela larga; no celular o tema nem aparece).
   - OpenCode: visual de terminal + paleta de comandos (Ctrl+P).
   - Qualquer tema: resposta rodando há mais de 10 s ganha o texto clicável "Jogar em segundo plano". */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const theme = () => document.body.dataset.theme;
    const chatOf = () => (typeof chats === 'object' && currentChatId ? chats[currentChatId] : null);
    const css = document.createElement('style');
    css.textContent = `
        body[data-ui="modern"][data-theme="claude-full"] { --bg-main: #1a1a1a; --bg-sidebar: #1f1f1f; --bg-msg-user: #262626; --bg-msg-ai: #1a1a1a; --bg-input: #2d2d2d; --text-main: #ececec; --text-muted: #9b9b9b; --border-color: #333333; --accent: #d97757; --accent-hover: #e38a6c; --link: #8ab4f8; --active: #333333; --hover: #2a2a2a; --code-bg: #141414; --code-border: #333333; --font: 'Segoe UI', system-ui, sans-serif; --font-head: var(--font); --font-msg: var(--font); font-weight: 400; --radius: 8px; --in-radius: 12px; --side-w: 288px; }
        body[data-ui="modern"][data-theme="claude-full"] :is(button, input, textarea, select, .chat-item, .select-option, .msg, label, .toggle-container, .hint, small) { font-weight: 400 !important; }   /* a fonte fina dos outros temas fica estranha na Segoe */
        body[data-ui="modern"][data-theme="claude-full"] .msg.user { border-radius: 12px; }
        #cl-panel { display: none; }
        @media (min-width: 1000px) {
            body[data-theme="claude-full"] #cl-panel { display: flex; flex-direction: column; position: fixed; top: 44px; right: 0; bottom: 0; width: 300px; overflow-y: auto; padding: 4px 16px 16px; gap: 14px; background: var(--bg-main); border-left: 1px solid var(--border-color); color: var(--text-main); font-size: .84em; z-index: 40; animation: clIn .28s cubic-bezier(.2,.8,.2,1) both; }
            body[data-theme="claude-full"] #main { margin-right: 300px; }
        }
        #cl-panel h6 { margin: 0 0 6px; font-size: .95em; color: var(--text-muted); font-weight: 400; }
        #cl-panel section { border-bottom: 1px solid var(--border-color); padding-bottom: 12px; }
        #cl-panel .ln { display: flex; gap: 8px; align-items: center; padding: 3px 0; min-width: 0; }
        #cl-panel .ln span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
        #cl-panel .ln small { color: var(--text-muted); font-variant-numeric: tabular-nums; }
        #cl-panel button.ln { width: 100%; margin: 0; background: none; border: 0; color: inherit; font: inherit; cursor: pointer; text-align: left; border-radius: 6px; }
        #cl-panel button.ln:hover { background: var(--hover); }
        #cl-panel i.dot { width: 9px; height: 9px; border-radius: 2px; flex: none; }
        #cl-panel .bar { display: flex; height: 4px; border-radius: 4px; overflow: hidden; background: var(--border-color); margin-bottom: 8px; }
        #cl-panel .bar i { transition: width .35s ease; }
        #cl-bg { align-self: center; margin: 0 auto 6px; padding: 2px 10px; background: none; border: 0; color: #9a9a9a; opacity: .5; cursor: pointer; font: inherit; font-size: .84em; animation: clUp .3s ease; }
        #cl-bg:hover, #cl-bg:focus-visible { opacity: 1; }
        @keyframes clIn { from { opacity: 0; transform: translateX(16px); } } @keyframes clUp { from { opacity: 0; transform: translateY(6px); } }
        body[data-ui="modern"][data-theme="opencode"] { --bg-main: #0a0a0a; --bg-sidebar: #121212; --bg-msg-user: #141414; --bg-msg-ai: #0a0a0a; --bg-input: #1c1c1c; --text-main: #eeeeee; --text-muted: #808080; --border-color: #262626; --accent: #8387ff; --accent-hover: #9da0ff; --link: #8bd3dd; --active: #262626; --hover: #1c1c1c; --code-bg: #121212; --code-border: #262626; --radius: 0px; --in-radius: 0px; --chat-w: 900px; --font: 'Cascadia Mono', Consolas, ui-monospace, monospace; }
        body[data-ui="modern"][data-theme="opencode"] :is(.msg, .controls, .chat-item, button, textarea, input, select, .select-options, .modal-content, .hero-card, #send-btn) { border-radius: 0 !important; }
        body[data-ui="modern"][data-theme="opencode"] .msg.user { border-left: 3px solid var(--accent); width: 100%; max-width: 100%; align-self: stretch; }
        body[data-ui="modern"][data-theme="opencode"] .controls { border: 0; border-left: 3px solid var(--accent); }
        #cl-conta, #cl-menu { display: none; }
        body[data-theme="claude-full"] #cl-conta { display: flex; align-items: center; gap: 10px; flex: none; width: 100%; margin: auto 0 0; padding: 10px 12px; background: none; border: 0; border-top: 1px solid var(--border-color); color: var(--text-main); font: inherit; cursor: pointer; text-align: left; }
        #cl-conta i { width: 24px; height: 24px; border-radius: 50%; background: var(--accent); color: #fff; font-style: normal; display: grid; place-items: center; font-size: .8em; }
        body[data-theme="claude-full"] #cl-menu { display: block; position: fixed; z-index: 6500; width: 260px; padding: 6px; background: #2a2a2a; border: 1px solid var(--border-color); border-radius: 12px; box-shadow: 0 14px 40px rgba(0,0,0,.5); animation: clUp .18s ease; }
        #cl-menu button { display: flex; justify-content: space-between; width: 100%; margin: 0; padding: 7px 10px; background: none; border: 0; border-radius: 7px; color: var(--text-main); font: inherit; font-size: .9em; cursor: pointer; text-align: left; }
        #cl-menu button:hover, #cl-menu button:focus-visible { background: #3a3a3a; }
        #cl-menu small { color: var(--text-muted); }
        #cl-topo { display: none; }
        @media (min-width: 761px) {   /* atalhos do painel da direita: em todos os temas */
            body[data-ui] #cl-topo { display: flex; gap: 2px; align-items: center; margin: 0 6px 0 auto; -webkit-app-region: no-drag; }
            body[data-ui] #cl-topo + .tb-btns { margin-left: 0; }
            body[data-ui]:not([data-theme="claude-full"]) #cl-topo .so-claude { display: none; }
        }
        #cl-topo button { width: 30px; height: 28px; display: grid; place-items: center; margin: 0; padding: 0; background: none; border: 0; border-radius: 7px; color: var(--text-muted); cursor: pointer; }
        #cl-topo button:hover, #cl-topo button[aria-pressed="true"] { background: var(--hover); color: var(--text-main); }
        #cl-topo svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
        @media (min-width: 1000px) {
            body[data-theme="claude-full"].cl-fechado #cl-panel { display: none; }
            body[data-theme="claude-full"].cl-fechado #main { margin-right: 0; }
            body[data-theme="claude-full"]:not(.cl-fechado) #perf-monitor:not([style*="left:"]) { margin-right: 300px; }
        }
        .cl-meta { margin-left: auto; padding-left: 12px; color: var(--text-muted); opacity: .75; font-size: .85em; font-variant-numeric: tabular-nums; white-space: nowrap; }
        #oc-pal { position: fixed; inset: 0; z-index: 7000; background: rgba(0,0,0,.65); display: flex; justify-content: center; align-items: flex-start; padding: 18vh 12px 12px; }
        #oc-pal > div { width: min(540px, 100%); background: #141414; color: #eee; font: 14px/1.5 'Cascadia Mono', Consolas, monospace; padding: 14px; animation: clUp .2s ease; }
        #oc-pal input { width: 100%; box-sizing: border-box; background: none; border: 0; outline: 0; color: inherit; font: inherit; padding: 4px 8px 12px; }
        #oc-pal button { display: flex; justify-content: space-between; width: 100%; margin: 0; padding: 2px 8px; background: none; border: 0; color: inherit; font: inherit; cursor: pointer; text-align: left; }
        #oc-pal button.on { background: #8387ff; color: #0a0a0a; }
        #oc-pal .lista { max-height: 46vh; overflow-y: auto; }
        body.no-anim :is(#cl-panel, #cl-bg, #oc-pal > div) { animation: none !important; }
        @media (prefers-reduced-motion: reduce) { #cl-panel, #cl-bg, #oc-pal > div { animation: none !important; } }`;
    document.head.appendChild(css);

    // ---------- painel do Claude (full) ----------
    const panel = el('aside'); panel.id = 'cl-panel'; document.body.appendChild(panel);
    let env = null, last = '';
    const loadEnv = async () => { try { env = await (await fetch(API + '/api/config_status')).json(); } catch (e) { env = {}; } };
    // arquivos do chat: anexos que voce mandou e arquivos que a IA gravou ou editou
    function outputs(chat) {
        const out = new Map();
        (chat ? chat.messages : []).forEach(m => {
            (m.files || []).forEach(f => out.set('a:' + f.name, { name: f.name, kind: 'anexo', text: f.text }));
            if (m.role === 'user') return;
            for (const x of String(m.content || '').matchAll(/\$\$\[TOOL: (write_file|edit_file)\] (\{[\s\S]*?\})\$\$/g)) {
                try { const path = JSON.parse(x[2]).path; if (path) out.set('f:' + path, { name: path, kind: x[1] === 'write_file' ? 'criado' : 'editado' }); } catch (e) {}
            }
        });
        return [...out.values()];
    }
    function context(chat) {
        const n = s => Math.ceil((s || '').length / 4), msgs = chat ? chat.messages : [];
        const sys = n(currentTab === 'code' ? config.codePrompt : config.systemPrompt), mem = n((typeof globalMemories === 'object' ? globalMemories : []).join(''));
        const sum = f => msgs.reduce((a, m) => a + f(m), 0);
        const parts = [
            ['Suas mensagens', sum(m => m.role === 'user' ? n(m.content) : 0), '#3b8eea'], ['Respostas', sum(m => m.role !== 'user' ? n(m.content) : 0), '#e8703a'],
            ['Arquivos anexados', sum(m => (m.files || []).reduce((a, f) => a + n(f.text), 0)), '#16a085'], ['Imagens', sum(m => (m.images ? m.images.length * 400 : 0) + n(m.imgNotes)), '#9b7ede'],
            ['Instruções', sys, '#999999'], ['Memória', mem, '#d4a017']];
        const max = ctxMax(), used = chat ? Math.max(ctxInfo(chat).used, parts.reduce((a, p) => a + p[1], 0)) : 0;
        return { parts, max, used, free: Math.max(0, max - used) };
    }
    function save(name, text) { const a = el('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = name.split(/[\\/]/).pop(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    function line(parent, label, value, color, click) {
        const row = el(click ? 'button' : 'div', 'ln'); if (click) { row.type = 'button'; row.onclick = click; }
        if (color) { const d = el('i', 'dot'); d.style.background = color; row.appendChild(d); }
        const s = el('span', '', label); s.title = label; row.append(s); if (value != null) row.appendChild(el('small', '', value)); parent.appendChild(row); return row;
    }
    function section(title) { const s = el('section'); s.appendChild(el('h6', '', T(title))); panel.appendChild(s); return s; }
    // ferramentas do PC do dono (o servidor recusa pedidos de fora)
    let git = null;
    async function ferramenta(what) {
        try { const r = await fetch(API + '/api/claude_tool', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ what }) }); const d = await r.json(); if (!r.ok || d.error) { if (what !== 'git') showInfo(T(d.error || 'Só no PC do dono.')); return null; } return d; }
        catch (e) { if (what !== 'git') showInfo(T('Servidor não respondeu.')); return null; }
    }
    const atualizarGit = async () => { if (theme() !== 'claude-full' || window.__LUME_IOS) return; git = await ferramenta('git'); last = ''; };
    const topo = el('div'); topo.id = 'cl-topo';
    const icone = (titulo, desenho, fn) => { const b = el('button'); b.type = 'button'; b.title = T(titulo); b.setAttribute('aria-label', b.title); b.innerHTML = `<svg viewBox="0 0 24 24">${desenho}</svg>`; b.onclick = () => fn(b); topo.appendChild(b); return b; };
    icone('Painel lateral', '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>', b => { b.setAttribute('aria-pressed', String(!document.body.classList.toggle('cl-fechado'))); last = ''; }).setAttribute('aria-pressed', 'true'); topo.firstChild.classList.add('so-claude');
    icone('Terminal', '<path d="m5 8 5 4-5 4M13 17h6"/>', () => lumePanel.abrir('term'));
    icone('Atualizar alterações', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v6M9 11h6M9 17h6"/>', async () => { document.body.classList.remove('cl-fechado'); await atualizarGit(); if (!git || !git.branch) showInfo(T('Esta pasta não é um repositório git.')); }).classList.add('so-claude');
    icone('Navegador', '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16"/>', () => lumePanel.abrir('nav'));
    icone('Arquivos', '<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>', () => lumePanel.abrir('files'));
    icone('Conversa paralela', '<path d="M4 5h16v11H9l-5 4z"/>', () => lumePanel.abrir('side'));
    const janela = document.querySelector('#titlebar .tb-btns'); if (janela && !window.__LUME_IOS) janela.before(topo);
    setInterval(atualizarGit, 15000); setTimeout(atualizarGit, 2500);

    function draw() {
        if (theme() !== 'claude-full' || innerWidth < 1000) return;
        if (!env) { env = {}; loadEnv(); }
        const chat = chatOf(), c = context(chat), files = outputs(chat), model = modelById(selectedModel), running = Object.keys(gens);
        const key = JSON.stringify([currentChatId, c.used, c.max, files.map(f => f.name), running, model && model.label, env.workdir, env.default_workdir, curLang(), git, auth.remote_enabled]);
        if (key === last) return; last = key; panel.innerHTML = '';
        const a = section('Ambiente');
        line(a, T(window.__LUME_IOS ? 'Este aparelho' : 'Este computador'));
        const dir = env.workdir || env.default_workdir; if (dir) line(a, dir, T('pasta'));
        line(a, model ? model.label : '', T('modelo'));
        if (git && git.branch) line(a, git.branch, 'branch');
        if (auth.local && !window.__LUME_IOS) line(a, T('Controle remoto'), T(auth.remote_enabled ? 'ligado' : 'desligado'), null, () => lumePanel.abrir('cel'));
        if (git && git.files && git.files.length) { const g = section('Alterações'); git.files.slice(0, 12).forEach(f => line(g, f[1], f[0], null, () => window.lumeExtra && lumeExtra.verAlteracao(f[1]))); if (git.files.length > 12) line(g, '+ ' + (git.files.length - 12)); }
        const x = section('Contexto'); line(x, Math.round(Math.min(100, c.used / c.max * 100)) + '% ' + T('usado'), fmtK(c.used) + ' / ' + fmtK(c.max));
        const bar = el('div', 'bar'); c.parts.forEach(p => { const i = el('i'); i.style.cssText = `width:${Math.min(100, p[1] / c.max * 100)}%;background:${p[2]}`; bar.appendChild(i); }); x.appendChild(bar);
        c.parts.filter(p => p[1]).forEach(p => line(x, T(p[0]), fmtK(p[1]), p[2])); line(x, T('Espaço livre'), fmtK(c.free), 'var(--border-color)');
        const o = section('Saídas');
        if (!files.length) line(o, T('Nenhum arquivo neste chat.'));
        files.forEach(f => line(o, f.name, T(f.kind), null, () => f.text != null ? save(f.name, f.text) : navigator.clipboard.writeText(f.name).then(() => showInfo(T('Caminho copiado.')))));
        if (running.length) { const r = section('Segundo plano'); running.forEach(id => chats[id] && line(r, dispTitle(chats[id].title), T('rodando'), 'var(--accent)', () => loadChat(id))); }
    }

    // ---------- jogar em segundo plano ----------
    const since = new Map(), hidden = new WeakSet();
    const btn = el('button'); btn.id = 'cl-bg'; btn.type = 'button';
    btn.onclick = () => { const job = gens[currentChatId]; if (job) hidden.add(job); btn.remove(); createNewChat(); showInfo(T('Tarefa em segundo plano. Aviso quando terminar.')); };
    function background() {
        const job = typeof gens === 'object' && currentChatId ? gens[currentChatId] : null;
        if (job && !since.has(job)) since.set(job, Date.now());
        for (const j of since.keys()) if (!Object.values(gens).includes(j)) since.delete(j);
        const show = job && !hidden.has(job) && Date.now() - since.get(job) >= 10000, bar = document.getElementById('controls');
        if (show && bar) { btn.textContent = T('Jogar em segundo plano'); if (!btn.isConnected) bar.parentNode.insertBefore(btn, bar); }
        else if (btn.isConnected) btn.remove();
    }
    // enquanto a IA trabalha (a animacao fica em lume-anim.js): quanto tempo faz e mais ou menos quantos tokens ja vieram
    const inicio = new WeakMap();
    function andamento() {
        document.querySelectorAll('.msg-status').forEach(linha => {
            if (!inicio.has(linha)) {
                inicio.set(linha, Date.now()); linha.appendChild(el('span', 'cl-meta'));
            }
            const texto = linha.parentElement && linha.parentElement.querySelector('.final-text'), s = Math.floor((Date.now() - inicio.get(linha)) / 1000);
            const t = texto && !texto.querySelector('.loading-dots') ? Math.ceil(texto.textContent.length / 4) : 0, m = linha.querySelector('.cl-meta');
            if (m) m.textContent = (s >= 60 ? Math.floor(s / 60) + ' min ' : '') + (s % 60) + ' s' + (t ? ' · ~' + (t >= 1000 ? (t / 1000).toFixed(1) + 'K' : t) + ' tokens' : '');
        });
    }
    setInterval(andamento, 500);
    setInterval(() => { try { background(); draw(); } catch (e) { console.warn('lume-claude', e); } }, 1000);
    new MutationObserver(() => { last = ''; env = null; try { draw(); atualizarGit(); } catch (e) {} }).observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });

    // ---------- menu da conta no pe da barra lateral (Claude full) ----------
    const conta = el('button'); conta.id = 'cl-conta'; conta.type = 'button'; conta.append(el('i'), el('span'));
    let tentativas = 0;
    function nome() {
        const r = document.getElementById('acct-row');   // a conta so era carregada ao abrir as configuracoes
        if (r && r.style.display === 'none' && tentativas < 5 && typeof initAccountRow === 'function') { tentativas++; initAccountRow().then(() => { if (r.style.display !== 'none') nome(); }); }
        const l = document.getElementById('acct-label'), selo = l && l.querySelector('.lc-selo'), t = l ? [...l.childNodes].filter(x => x !== selo).map(x => x.textContent).join('').replace(/^(Conta|Account):\s*/i, '') : '';
        const n = !t || /^(Sem conta|No account)/i.test(t) ? 'Lume' : t; conta.firstChild.textContent = n[0].toUpperCase(); conta.lastChild.textContent = n; if (selo) conta.lastChild.appendChild(selo.cloneNode(true));   // o plano aparece como selo, separado do nome
    }
    const fechar = () => { const m = document.getElementById('cl-menu'); if (m) m.remove(); };
    conta.onclick = e => {
        e.stopPropagation(); if (document.getElementById('cl-menu')) return fechar();
        const m = el('div'); m.id = 'cl-menu'; const acct = document.getElementById('acct-btn'), row = document.getElementById('acct-row');
        const itens = [['Configurações', 'Ctrl+,', () => openSettings()], ['Memória', '', () => openMemory()], ['Uso', '', () => openStats()],
            [curLang() === 'pt' ? 'English' : 'Português', '', () => { setLang(curLang() === 'pt' ? 'en' : 'pt'); last = ''; }], ['Enviar feedback', '', () => openFeedback()]];
        if (window.lumeConta) itens.splice(1, 0, ['Conta', '', () => lumeConta.painel()]); else if (acct && row && row.style.display !== 'none') itens.splice(1, 0, ['Conta', '', () => acct.click()]);   // logo abaixo de Configuracoes
        itens.forEach(([t, k, fn]) => { const b = el('button'); b.type = 'button'; b.append(el('span', '', T(t)), el('small', '', k)); b.onclick = () => { fechar(); fn(); }; m.appendChild(b); });
        document.body.appendChild(m); const r = conta.getBoundingClientRect(); m.style.left = r.left + 8 + 'px'; m.style.bottom = innerHeight - r.top + 6 + 'px';
    };
    document.addEventListener('click', e => { if (!e.target.closest('#cl-menu')) fechar(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') fechar(); if (theme() === 'claude-full' && (e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); openSettings(); } });
    const lateral = document.getElementById('sidebar'); if (lateral) { lateral.appendChild(conta); nome(); setInterval(nome, 3000); }

    // ---------- paleta de comandos do OpenCode (Ctrl+P) ----------
    const COMMANDS = () => [
        ['Novo chat', '/new', () => createNewChat()], ['Trocar de modelo', '/models', () => setTimeout(toggleCustomSelect, 0)], ['Compactar conversa', '/compact', () => compactChat()],
        ['Configurações', '/settings', () => openSettings()], ['Memória', '/memory', () => openMemory()], ['Estatísticas', '/stats', () => openStats()],
        ['Servidores MCP', '/mcp', () => window.lumeMcp && lumeMcp.open()], ['Conversa paralela', '/side', () => lumeExtra.conversaParalela()], ['Terminal', '/terminal', () => lumePanel.abrir('term')], ['Navegador', '/browser', () => lumePanel.abrir('nav')], ['Celular', '/phone', () => lumePanel.abrir('cel')], ['Tarefas agendadas', '/tasks', () => lumeExtra.agendadas()], ['Parar resposta', '/stop', () => gens[currentChatId] && document.getElementById('send-btn').click()],
        ...themesNow().map(t => [T('Tema') + ': ' + T(THEME_LABELS[t] || t), '/theme', () => { config.theme = t; switchTheme(t); }])];
    function palette() {
        if (document.getElementById('oc-pal')) return;
        const ov = el('div'); ov.id = 'oc-pal'; const box = el('div'), input = el('input'), list = el('div', 'lista'); input.placeholder = T('Comandos'); box.append(input, list); ov.appendChild(box); document.body.appendChild(ov);
        let items = [], i = 0; const close = () => ov.remove(), run = c => { close(); c[2](); };
        const paint = () => {
            const q = input.value.toLowerCase(); items = COMMANDS().filter(c => (T(c[0]) + ' ' + c[1]).toLowerCase().includes(q)); i = Math.min(i, Math.max(0, items.length - 1)); list.innerHTML = '';
            items.forEach((c, n) => { const b = el('button', n === i ? 'on' : ''); b.type = 'button'; b.append(el('span', '', T(c[0])), el('span', '', c[1])); b.onclick = () => run(c); list.appendChild(b); });
            const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
        };
        input.oninput = () => { i = 0; paint(); };
        input.onkeydown = e => {
            if (e.key === 'Escape') close(); else if (e.key === 'Enter' && items[i]) run(items[i]);
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % (items.length || 1); paint(); } else return;
            e.preventDefault(); e.stopPropagation();
        };
        ov.onclick = e => { if (e.target === ov) close(); }; paint(); input.focus();
    }
    document.addEventListener('keydown', e => { if (theme() === 'opencode' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); palette(); } }, true);
})();
