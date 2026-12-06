/* Sua conta: tela de bloqueio, "esqueci minha senha", painel e assinaturas (todas a R$ 0).
   Carrega ANTES do script principal: a trava precisa valer antes de qualquer conversa aparecer. */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s.replace(/\{(\w+)\}/g, (m, k) => (v || {})[k] ?? m));
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const nativo = window.fetch.bind(window);
    let protegida = false, travada = false, recarregando = false, pago = false;
    const recarrega = () => { if (!recarregando) { recarregando = true; limpaCopia(); location.reload(); } };
    // qualquer resposta "conta trancada" (a sessao caiu): volta para a tela de bloqueio
    window.fetch = async (...a) => { const r = await nativo(...a); if (r.status === 423 && !travada) recarrega(); return r; };
    const base = () => (typeof API === 'string' ? API : '');
    function limpaCopia() { if (!protegida) return; try { localStorage.removeItem('thingmabobber_chats'); localStorage.removeItem('thingmabobber_memories'); } catch (e) { /* sem armazenamento */ } }
    async function estado() { try { const r = await nativo(base() + '/api/conta', { cache: 'no-store' }); if (!r.ok) return null; const d = await r.json(); return d && d.kind ? d : null; } catch (e) { return null; } }
    async function envia(rota, corpo) {
        try { const r = await nativo(base() + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) }); const d = await r.json().catch(() => ({})); return Object.assign({ ok: r.ok }, d); }
        catch (e) { return { ok: false, message: 'Servidor não respondeu.' }; }
    }
    const erro = d => (d.wait ? T('Muitas tentativas. Aguarde {n} segundos.', { n: d.wait }) : T(d.message || d.error || 'Não deu certo.'));

    const css = el('style');
    css.textContent = `
        .lc-ov { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(0,0,0,.55); animation: lcSurge .2s ease; font-family: inherit; }
        .lc-ov.trava { background: var(--bg-main, #17171a); } .lc-arrasta { position: absolute; top: 0; left: 0; right: 120px; height: 36px; }
        .lc-janela { position: absolute; top: 6px; right: 8px; display: flex; gap: 4px; } .lc-janela button { width: 34px; height: 28px; }
        .lc-caixa { width: min(440px, 100%); max-height: calc(100vh - 60px); overflow-y: auto; box-sizing: border-box; padding: 22px; border-radius: 18px; background: var(--bg-sidebar, #202024); color: var(--text-main, #eee); border: 1px solid var(--border-color, #333); animation: lcSobe .26s cubic-bezier(.2,.8,.3,1); }
        .lc-caixa.larga { width: min(640px, 100%); }
        .lc-caixa h3 { margin: 0 0 4px; font-size: 1.2em; } .lc-caixa h4 { margin: 20px 0 8px; font-size: .95em; } .lc-caixa p { margin: 6px 0; color: var(--text-muted, #999); font-size: .86em; line-height: 1.45; }
        .lc-caixa input:not([type=color]) { display: block; width: 100%; box-sizing: border-box; margin: 8px 0; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border-color, #333); background: var(--bg-input, #2a2a30); color: inherit; font: inherit; }
        .lc-ov button { margin: 0; padding: 8px 14px; border-radius: 10px; border: 0; background: var(--bg-input, #2a2a30); color: var(--text-main, #eee); font: inherit; font-size: .88em; cursor: pointer; }
        .lc-ov button.principal { background: var(--accent, #4d7cfe); color: #fff; } .lc-ov button.perigo { color: #f0645a; } .lc-ov button.texto { background: none; color: var(--text-muted, #999); text-decoration: underline; } .lc-ov button:disabled { opacity: .45; cursor: default; }
        .lc-botoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
        .lc-erro { min-height: 1.2em; color: #f0645a !important; }
        .lc-rosto { width: 54px; height: 54px; border-radius: 50%; display: grid; place-items: center; background: var(--accent, #4d7cfe); color: #fff; font-size: 1.5em; font-weight: 600; margin: 0 auto 12px; }
        .lc-meio { text-align: center; } .lc-meio .lc-botoes { justify-content: center; }
        .lc-cab { display: flex; gap: 14px; align-items: center; } .lc-cab .lc-rosto { margin: 0; flex: none; } .lc-cab > div:nth-child(2) { flex: 1; min-width: 0; }
        .lc-codigo { display: block; margin: 14px 0; padding: 14px; border-radius: 12px; background: var(--bg-input, #2a2a30); font: 600 1.15em ui-monospace, Consolas, monospace; letter-spacing: .06em; text-align: center; user-select: all; word-break: break-all; }
        .lc-linha { display: flex; gap: 10px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--border-color, #333); font-size: .88em; } .lc-linha span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .lc-planos { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
        .lc-plano { display: flex; flex-direction: column; gap: 6px; padding: 12px; border-radius: 14px; border: 1px solid var(--border-color, #333); } .lc-plano.on { border-color: var(--accent, #4d7cfe); box-shadow: 0 0 0 1px var(--accent, #4d7cfe); }
        .lc-plano b { font-size: 1.02em; } .lc-plano s { color: var(--text-muted, #999); font-size: .76em; word-break: break-all; } .lc-plano strong { font-size: 1.2em; } .lc-plano p { flex: 1; margin: 0; }
        .lc-selo { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 999px; font-size: .68em; font-weight: 600; vertical-align: middle; background: var(--accent, #4d7cfe); color: #fff; }
        #lc-barra { display: flex; gap: 10px; align-items: center; justify-content: center; flex: none; margin: 0 auto 6px; font-size: .78em; color: var(--text-muted); } #lc-barra button { margin: 0; padding: 2px 10px; border: 0; border-radius: 999px; background: var(--accent); color: #fff; font: inherit; cursor: pointer; }
        .lc-trilho { height: 8px; border-radius: 99px; background: var(--bg-input, #2a2a30); overflow: hidden; margin: 14px 0; } .lc-trilho i { display: block; width: 0; height: 100%; background: var(--accent, #4d7cfe); transition: width .1s linear; }
        .lc-troca { display: flex; flex-wrap: wrap; gap: 2px; padding: 3px; margin-bottom: 12px; border-radius: 12px; background: var(--bg-input, #2a2a30); } .lc-ov .lc-troca button { flex: 1; background: none; } .lc-ov .lc-troca button.on { background: var(--accent, #4d7cfe); color: #fff; }
        .lc-rola { overflow-x: auto; } .lc-tabela { width: 100%; border-collapse: collapse; font-size: .78em; } .lc-tabela :is(th, td) { padding: 5px 6px; text-align: center; border-bottom: 1px solid var(--border-color, #333); white-space: nowrap; } .lc-tabela td:first-child { text-align: left; white-space: normal; min-width: 130px; } .lc-tabela .on { background: color-mix(in srgb, var(--accent, #4d7cfe) 16%, transparent); } .lc-tabela .nao { color: var(--text-muted, #999); opacity: .6; }
        .lc-caixa.lc-painel { width: min(920px, 100%); max-height: calc(100vh - 40px); height: min(800px, calc(100vh - 40px)); padding: 28px; font-size: 1.04em; display: flex; flex-direction: column; overflow: hidden; }
        .lc-painel > :not(.lc-pagina) { flex: none; } .lc-painel .lc-abas { margin: 18px 0 12px; }
        .lc-pagina { flex: 1; min-height: 0; overflow-y: auto; animation: lcSurge .2s ease; } .lc-pagina[hidden], .lc-abas button[hidden] { display: none; }
        .lc-cartao { padding: 14px 16px; margin-bottom: 12px; border-radius: 14px; border: 1px solid var(--border-color, #333); background: color-mix(in srgb, var(--bg-input, #2a2a30) 45%, transparent); }
        .lc-cartao > h4:first-child { margin-top: 0; } .lc-cartao > :last-child { margin-bottom: 0; } .lc-cartao .lc-linha:last-child { border-bottom: 0; }
        body.no-anim .lc-pagina { animation: none; }
        /* assinaturas (cada plano inclui os de baixo) */
        body.pl2 #controls { animation: lcAura 4s ease-in-out infinite; }
        body.pl4 #hero :is(.hero-mark, .hero-word, .hero-circle, .hero-caps) { animation: lcArco 6s linear infinite; }
        body.pl5 .lc-selo { background: linear-gradient(100deg, #8a6a1c, #ffe08a 45%, #8a6a1c 90%); background-size: 220% 100%; color: #2b2000; animation: lcBrilho 3s linear infinite; }
        .lc-confete { position: fixed; top: -12px; z-index: 2147482000; width: 8px; height: 13px; pointer-events: none; animation: lcCai 2.2s ease-in forwards; }
        @keyframes lcSurge { from { opacity: 0; } } @keyframes lcSobe { from { opacity: 0; transform: translateY(14px) scale(.98); } }
        @keyframes lcAura { 50% { box-shadow: 0 0 22px 2px color-mix(in srgb, var(--accent) 55%, transparent); } }
        @keyframes lcArco { to { filter: hue-rotate(360deg) saturate(1.8) drop-shadow(0 0 8px var(--accent)); } }
        @keyframes lcBrilho { to { background-position: -220% 0; } }
        @keyframes lcCai { to { transform: translate(var(--vento), 104vh) rotate(720deg); opacity: .2; } }
        body.no-anim :is(.lc-ov, .lc-caixa, .lc-selo, #controls, #hero *) { animation: none !important; }
        @media (prefers-reduced-motion: reduce) { .lc-ov, .lc-caixa, .lc-selo, body.pl2 #controls, body.pl4 #hero * { animation: none !important; } .lc-confete { display: none; } }`;
    document.head.appendChild(css);

    function janela(larga, trava) {
        const ov = el('div', 'lc-ov' + (trava ? ' trava' : '')), caixa = el('div', 'lc-caixa' + (larga ? ' larga' : '')); ov.appendChild(caixa);
        if (trava) {
            const arrasta = el('div', 'lc-arrasta pywebview-drag-region'), botoes = el('div', 'lc-janela'), api = () => window.pywebview && window.pywebview.api;
            [['–', 'Minimizar', () => api() && api().minimize()], ['✕', 'Fechar', () => (api() ? api().close() : window.close())]].forEach(([t, n, f]) => { const b = el('button', '', t); b.type = 'button'; b.title = T(n); b.onclick = f; botoes.appendChild(b); });
            if (api() || !/Mobi/.test(navigator.userAgent)) ov.append(arrasta, botoes);
        } else {
            ov.addEventListener('mousedown', e => { if (e.target === ov) ov.remove(); });
            const esc = e => { if (!ov.isConnected) return document.removeEventListener('keydown', esc, true); if (e.key === 'Escape') { e.stopPropagation(); ov.remove(); } }; document.addEventListener('keydown', esc, true);
        }
        document.body.appendChild(ov); return { ov, caixa };
    }
    const botao = (texto, cls, fn) => { const b = el('button', cls, T(texto)); b.type = 'button'; b.onclick = fn; return b; };
    const campo = (rotulo, tipo, auto) => { const i = el('input'); i.type = tipo || 'password'; i.placeholder = T(rotulo); i.setAttribute('aria-label', i.placeholder); i.autocomplete = auto || 'off'; i.spellcheck = false; return i; };
    // formulario simples: campos, um botao principal (Enter tambem) e a linha de erro
    function formulario(caixa, campos, texto, acao, extras) {
        const f = el('form'), aviso = el('p', 'lc-erro'), linha = el('div', 'lc-botoes'), ok = el('button', 'principal', T(texto)); ok.type = 'submit'; aviso.setAttribute('role', 'alert');
        campos.forEach(c => f.appendChild(c)); linha.appendChild(ok); (extras || []).forEach(b => linha.appendChild(b)); f.append(aviso, linha);
        f.onsubmit = async e => { e.preventDefault(); aviso.textContent = ''; ok.disabled = true; try { const m = await acao(); if (m) aviso.textContent = m; } finally { ok.disabled = false; } };
        caixa.appendChild(f); setTimeout(() => campos[0] && campos[0].focus(), 60); return f;
    }
    const confere = (a, b) => ([...a.value.normalize('NFKC')].length < 7 ? T('A senha precisa ter mais de 6 caracteres.') : a.value !== b.value ? T('As duas senhas não são iguais.') : '');
    function mostraCodigo(codigo, depois) {
        const { ov, caixa } = janela(false, true);
        caixa.append(el('h3', '', T('Guarde o código de recuperação')), el('p', '', T('É o único jeito de entrar se você esquecer a senha. Ele aparece só agora e vale uma vez.')), el('code', 'lc-codigo', codigo));
        const linha = el('div', 'lc-botoes'), copia = botao('Copiar', '', async () => { try { await navigator.clipboard.writeText(codigo); copia.textContent = T('Copiado'); } catch (e) { copia.textContent = T('Selecione e copie'); } });
        linha.append(copia, botao('Já guardei', 'principal', () => { ov.remove(); depois && depois(); })); caixa.appendChild(linha);
    }

    function telaTravada(s) {
        travada = true; const splash = document.getElementById('boot-splash'); if (splash) splash.remove();
        const { caixa } = janela(false, true); caixa.classList.add('lc-meio');
        const entrar = () => {
            caixa.textContent = '';
            caixa.append(el('div', 'lc-rosto', s.name.charAt(0).toUpperCase()), el('h3', '', s.name), el('p', '', T(s.broken ? 'O arquivo de senhas está danificado: as contas ficam trancadas.' : 'Esta conta tem senha.')));
            const senha = campo('Senha', 'password', 'current-password');
            formulario(caixa, [senha], 'Entrar', async () => { const r = await envia('/api/conta/entrar', { password: senha.value }); if (r.ok) { location.reload(); return ''; } senha.select(); return erro(r); }, [botao('Esqueci minha senha', 'texto', esqueci)]);
            const outras = (s.accounts || []).filter(a => !a.current);
            if (outras.length) { caixa.appendChild(el('h4', '', T('Trocar de conta'))); const linha = el('div', 'lc-botoes'); outras.forEach(a => linha.appendChild(botao(a.name, '', async () => { await envia('/api/account/login', { name: a.owner ? '' : a.name }); location.reload(); }))); caixa.appendChild(linha); }
        };
        const esqueci = () => {
            caixa.textContent = '';
            caixa.append(el('h3', '', T('Esqueci minha senha')), el('p', '', T('Digite o código de recuperação que apareceu quando a senha foi criada e escolha uma senha nova.')));
            const codigo = campo('XXXXX-XXXXX-XXXXX-XXXXX', 'text'), a = campo('Senha nova', 'password', 'new-password'), b = campo('Repita a senha nova', 'password', 'new-password');
            formulario(caixa, [codigo, a, b], 'Trocar a senha', async () => { const m = confere(a, b); if (m) return m; const r = await envia('/api/conta/recuperar', { code: codigo.value, password: a.value }); if (!r.ok) return erro(r); mostraCodigo(r.code, () => location.reload()); return ''; }, [botao('Voltar', 'texto', entrar)]);
            caixa.appendChild(el('p', '', T(s.owner ? 'Sem a senha e sem o código não há como entrar por aqui.' : 'Perdeu o código também? Entre na conta do dono e use "Zerar senha" no painel dela.')));
        };
        entrar();
    }

    const PLANOS = [
        [1, 'Basic', '', 'O básico: mais mensagens e pesquisa na web.'],
        [2, 'Plus', '', 'Escolha a cor de destaque do app.'],
        [3, 'Pro', '', 'Caixa de mensagem com aura animada.'],
        [4, 'Super', '', 'Confete quando a resposta fica pronta.'],
        [5, 'Ultra', '', 'Logo da tela inicial em arco-íris.'],
        [6, 'Mega', '', 'Muito mais mensagens, OpenCode e Sandbox.'],
        [7, 'Max', '197172616437372', 'Selo dourado, tema de ouro e tudo dos outros.'],
    ];
    // modo com planos: precos por mes como num app pago (a cobranca e simulada, nada e pedido nem cobrado)
    const PRECOS = ['', '9,90', '19,90', '39,90', '59,90', '99,90', '199,90', '499,90'];
    const NOMES = ['Free'].concat(PLANOS.map(p => p[1])), TOPO = PLANOS.length;
    const COSMETICO = [0, 0, 1, 2, 3, 4, 4, 5];   // que enfeite cada plano ja tem (cor, aura, confete, arco-iris, ouro)
    // modo com planos (paid=on.txt): o que cada nivel libera, na ordem Free, Basic, Plus, Pro, Super, Ultra, Mega, Max
    const LIMITES = { mensagens: [5, 20, 40, 100, 300, 1000, 3000, Infinity], letras: [300, 1000, 2000, 8000, 20000, 50000, 100000, Infinity] };
    const RECURSOS = { web: [1, 'Pesquisa na web'], editar: [1, 'Editar mensagens'], temas: [2, 'Todos os temas'], memoria: [2, 'Memória'], estatisticas: [2, 'Estatísticas e gastos'], anexos: [3, 'Anexar arquivos e imagens'], pensar: [3, 'Modo pensar'], pollen: [0, 'Modelos que gastam pollen'], voz: [3, 'Microfone'], jogos: [3, 'Jogos'], code: [4, 'Aba Code'], tarefas: [4, 'Tarefas agendadas'], comparar: [4, 'Comparar modelos'], painel: [5, 'Terminal, navegador e arquivos'], paralela: [5, 'Conversa paralela'], pagos: [5, 'Modelos só pagos'], auto: [5, 'Lume Auto'], mcp: [5, 'Servidores MCP'], opencode: [6, 'Continuar do OpenCode'], sandbox: [6, 'Sandbox'] };
    // quem tinha plano na escada antiga (sem Basic e Mega) fica com o plano de mesmo nome
    function migra() {
        if (typeof config !== 'object' || config.planoV === 2) return;
        const novo = n => [0, 2, 3, 4, 5, 7][n] || 0;
        if (config.plano) config.plano = novo(+config.plano); if (config.planoMax) config.planoMax = novo(+config.planoMax);
        config.planoV = 2; saveState();
    }
    const dono = () => Math.max(+config.planoMax || 0, +config.plano || 0);   // o maior plano ja "comprado"
    const plano = () => (typeof config === 'object' && +config.plano) || 0;
    // ---------- modo com planos ----------
    const nivel = () => (pago && typeof config === 'object' ? Math.min(TOPO, +config.plano || 0) : TOPO);
    const hoje = () => new Date().toDateString();
    const usadas = () => (config.usoDia && config.usoDia.d === hoje() ? config.usoDia.n : 0);
    function oferta(texto, precisa) {
        if (document.querySelector('.lc-oferta')) return;
        const { ov, caixa } = janela(false); ov.classList.add('lc-oferta'); caixa.classList.add('lc-meio');
        caixa.append(el('div', 'lc-rosto', '★'), el('h3', '', T('Disponível no {p}', { p: NOMES[precisa] })), el('p', '', texto), el('p', '', T('Seu plano: {p}', { p: NOMES[nivel()] })));
        const l = el('div', 'lc-botoes'); l.append(botao(pago ? 'Fazer upgrade' : 'Fazer upgrade grátis', 'principal', () => { ov.remove(); painel(); }), botao('Agora não', 'texto', () => ov.remove())); caixa.appendChild(l);
    }
    function pode(recurso, quieto) {
        const r = RECURSOS[recurso]; if (!r || nivel() >= r[0]) return true;
        if (!quieto) oferta(T(r[1]), r[0]);
        return false;
    }
    // quanto o modelo e potente: 0 leve, 1 medio, 2 forte, 3 topo de linha (pelo nome e pela nota de inteligencia, quando ha)
    const FORCA_PLANO = [0, 2, 4, 6];   // Free, Plus, Super, Mega
    function forca(m) {
        const nome = ((m.id || '') + ' ' + (m.label || '') + ' ' + (m.famName || '')).toLowerCase();
        const leve = /((?<!ge)mini(?!max)|nano|flash|lite|haiku|small|luna|tiny|instant|(?:^|[^\d.])[1-9](?:\.\d)?b\b)/.test(nome);
        if (leve) return 0;
        const iq = window.lumeScores && lumeScores.iq ? lumeScores.iq(m) : null;
        if (/opus|fable|mythos|astra|\bsol\b|argon|carbon|neon|hydrogen|wonder|ultra|[- ]max\b|k3(\.\d)?\b|sonar[- ]?deep/.test(nome) || iq >= 50) return 3;
        if (/sonnet|\bpro\b|-pro\b|terra|grok|gpt-?[56]|glm-?5|large|r1\b|reason|think/.test(nome) || iq >= 40) return 2;
        return 1;
    }
    const planoDoModelo = m => (m && !m.auto ? FORCA_PLANO[forca(m)] : 0);
    const modeloLivre = m => !pago || nivel() >= planoDoModelo(m);
    function modeloOk(id) {
        const m = typeof modelById === 'function' && modelById(id); if (!m || m.auto) return true;
        if (!modeloLivre(m)) { oferta(T('{m} é um modelo potente.', { m: m.short || m.label || m.id }), planoDoModelo(m)); return false; }
        const tipo = typeof priceKind === 'function' ? priceKind(m) : 'gratis';
        return tipo === 'gratis' || pode(tipo === 'pago' ? 'pagos' : 'pollen');
    }
    function cota() {
        const n = nivel(), lim = LIMITES.mensagens[n]; if (usadas() < lim) return true;
        oferta(T('Você usou as {n} mensagens de hoje.', { n: lim }), LIMITES.mensagens.findIndex(x => x > lim)); return false;
    }
    function podeEnviar(texto, modelo) {
        if (!pago || String(texto).trim().startsWith('/')) return true;
        const m = modelById(modelo); if (m && (m.auto || (config.autoMarca || {})[m.grp]) && !pode('auto')) return false;
        const lim = LIMITES.letras[nivel()];
        if (texto.length > lim) { oferta(T('Mensagem com {a} letras: o limite do seu plano é {b}.', { a: texto.length, b: lim }), LIMITES.letras.findIndex(x => x >= texto.length)); return false; }
        return !String(texto).trim() || (cota() && modeloOk(modelo));
    }
    function mensagem(modelo) {   // conta uma resposta pedida (enviar, regenerar, editar, fila)
        if (!pago) return true;
        if (!cota() || !modeloOk(modelo)) return false;
        config.usoDia = { d: hoje(), n: usadas() + 1 }; saveState(); barra(); return true;
    }
    function barra() {
        let b = document.getElementById('lc-barra'); const alvo = document.getElementById('controls');
        if (!pago || !alvo || typeof config !== 'object') { if (b) b.remove(); return; }
        if (!b) { b = el('div'); b.id = 'lc-barra'; b.append(el('span'), botao('', '', painel)); alvo.parentNode.insertBefore(b, alvo); }
        const n = nivel(), lim = LIMITES.mensagens[n], texto = T('Plano {p}', { p: NOMES[n] }) + ' · ' + (lim === Infinity ? T('mensagens ilimitadas') : T('{a} de {b} mensagens hoje', { a: Math.min(usadas(), lim), b: lim }));
        if (b.firstChild.textContent !== texto) b.firstChild.textContent = texto;
        b.lastChild.textContent = T(n >= TOPO ? 'Planos' : 'Fazer upgrade');
    }
    function usar(n) {   // troca entre os planos que ja sao seus
        config.plano = n; saveState(); aplicaPlano(); barra();
        if (pago && typeof applyBaseTheme === 'function') applyBaseTheme(config.theme);
        if (pago && !pode('code', true) && typeof currentTab === 'string' && currentTab === 'code') switchTab('chat');
        if (pago && !pode('painel', true) && window.lumePanel) lumePanel.fechar();
    }
    function comprar(n) {   // "pagamento" de mentira: nada e cobrado, e so um cronometro
        document.querySelectorAll('.lc-ov:not(.trava)').forEach(x => x.remove());
        const { ov, caixa } = janela(false); caixa.classList.add('lc-meio');
        const valor = pago ? PRECOS[n] : '0', preco = el('p'); preco.textContent = T('Total hoje: R$ {v}', { v: pago ? valor : '0,00' });
        const trilho = el('div', 'lc-trilho'), cheio = el('i'); trilho.appendChild(cheio);
        const passo = el('p', '', pago ? T('Cobrança mensal.') : T('Nada é cobrado e nenhum dado é pedido.'));
        const l = el('div', 'lc-botoes'); let timer = null;
        const pagar = botao(T('Pagar R$ {v}', { v: valor }), 'principal', () => {
            pagar.disabled = true; const t0 = Date.now(), dura = 3600;
            timer = setInterval(() => {
                if (!ov.isConnected) return clearInterval(timer);   // fechou no meio: nada muda
                const f = Math.min(1, (Date.now() - t0) / dura); cheio.style.width = f * 100 + '%';
                passo.textContent = T(f < .35 ? 'Processando pagamento...' : f < .7 ? 'Confirmando com o banco...' : f < 1 ? 'Liberando o plano...' : 'Pagamento aprovado!');
                if (f >= 1) { clearInterval(timer); config.planoMax = Math.max(dono(), n); usar(n); setTimeout(() => { if (ov.isConnected) { ov.remove(); painel(); } }, 900); }
            }, 80);
        });
        l.append(pagar, botao('Cancelar', 'texto', () => { clearInterval(timer); ov.remove(); }));
        caixa.append(el('h3', '', T('Assinar o plano {p}', { p: NOMES[n] })), el('p', '', T(PLANOS[n - 1][3])), preco, trilho, passo, l);
        if (pago) { const nota = el('small', '', T('Simulação: nada é cobrado.')); nota.style.opacity = '.45'; caixa.appendChild(nota); }
    }
    function comparacao() {
        const t = el('table', 'lc-tabela'), cab = t.insertRow(); cab.appendChild(el('th'));
        NOMES.forEach((n, i) => cab.appendChild(el('th', pago && i === nivel() ? 'on' : '', n)));
        const linha = (nome, valores) => { const r = t.insertRow(); r.appendChild(el('td', '', T(nome))); valores.forEach((v, i) => r.appendChild(el('td', (pago && i === nivel() ? 'on ' : '') + (v === false ? 'nao' : ''), v === true ? '✓' : v === false ? '–' : String(v)))); };
        const seis = f => NOMES.map((x, i) => f(i)), num = v => (v === Infinity ? '∞' : v.toLocaleString());
        if (pago) {
            linha('Mensagens por dia', seis(i => num(LIMITES.mensagens[i]))); linha('Letras por mensagem', seis(i => num(LIMITES.letras[i]))); linha('Modelos leves', seis(() => true)); ['Modelos médios', 'Modelos fortes', 'Modelos topo de linha'].forEach((nome, k) => linha(nome, seis(i => i >= FORCA_PLANO[k + 1])));
            Object.values(RECURSOS).sort((a, b) => a[0] - b[0]).forEach(([de, nome]) => linha(nome, seis(i => i >= de)));
        } else {
            linha('Mensagens', seis(() => '∞')); linha('Todos os recursos e modelos', seis(() => true));
        }
        ['Cor de destaque', 'Aura na caixa de mensagem', 'Confete', 'Logo arco-íris', 'Selo e tema dourado'].forEach((nome, k) => linha(nome, seis(i => COSMETICO[i] > k)));
        const rola = el('div', 'lc-rola'); rola.appendChild(t); return rola;
    }

    let pintado = '';
    function aplicaPlano() {
        if (!document.body || typeof config !== 'object') return;
        migra();
        const n = plano(), c = COSMETICO[n] || 0, cor = config.planoCor === 'tema' ? '' : c >= 5 && !config.planoCor ? '#e2b23c' : c >= 1 ? config.planoCor || '' : '', marca = n + '|' + cor;
        if (marca !== pintado) {
            pintado = marca; for (let i = 1; i <= 5; i++) document.body.classList.toggle('pl' + i, c >= i);
            if (cor) document.body.style.setProperty('--accent', cor); else document.body.style.removeProperty('--accent');
        }
        const rotulo = document.getElementById('acct-label'); if (rotulo) { let s = rotulo.querySelector('.lc-selo'); if (n && !s) rotulo.appendChild(s = el('span', 'lc-selo')); if (s) { if (!n) s.remove(); else if (s.textContent !== PLANOS[n - 1][1]) s.textContent = PLANOS[n - 1][1]; } }
    }
    function confete() { for (let i = 0; i < 70; i++) { const c = el('i', 'lc-confete'); c.style.left = Math.random() * 100 + 'vw'; c.style.background = `hsl(${Math.random() * 360} 85% 60%)`; c.style.setProperty('--vento', (Math.random() * 160 - 80) + 'px'); c.style.animationDelay = Math.random() * .5 + 's'; document.body.appendChild(c); setTimeout(() => c.remove(), 2900); } }
    let antes = new Set();
    setInterval(() => {
        aplicaPlano(); if (typeof gens !== 'object') return;
        const agora = new Set(Object.keys(gens)), acabou = [...antes].some(i => !agora.has(i)); antes = agora;
        if (acabou && COSMETICO[plano()] >= 3 && !document.body.classList.contains('no-anim')) confete();
        barra();
    }, 700);

    async function painel() {
        document.querySelectorAll('.lc-ov:not(.trava)').forEach(x => x.remove());
        const s = await estado(); if (!s) { showInfo('O painel da conta só funciona com o servidor do Lume.'); return; }
        const { ov, caixa } = janela(true), amigo = s.kind === 'guest', mexe = amigo || s.local;
        const cab = el('div', 'lc-cab'), quem = el('div'), titulo = el('h3', '', s.name);
        if (plano()) titulo.appendChild(el('span', 'lc-selo', PLANOS[plano() - 1][1]));
        quem.append(titulo, el('p', '', T(amigo ? 'Conta de amigo' : s.owner ? 'Conta do dono' : 'Conta deste PC') + ' · ' + T(s.has_password ? 'com senha' : 'sem senha')));
        cab.append(el('div', 'lc-rosto', s.name.charAt(0).toUpperCase()), quem, botao('✕', '', () => ov.remove())); caixa.appendChild(cab);

        caixa.appendChild(el('h4', '', T('Segurança')));
        const area = el('div'), botoes = el('div', 'lc-botoes');
        const trocaSenha = () => {
            area.textContent = ''; const atual = campo('Senha atual', 'password', 'current-password'), a = campo('Senha nova', 'password', 'new-password'), b = campo('Repita a senha nova', 'password', 'new-password');
            formulario(area, s.has_password ? [atual, a, b] : [a, b], s.has_password ? 'Trocar a senha' : 'Criar senha', async () => {
                const m = confere(a, b); if (m) return m;
                const r = await envia('/api/conta/senha', { password: a.value, current: atual.value }); if (!r.ok) return erro(r);
                protegida = true; limpaCopia(); ov.remove(); mostraCodigo(r.code, painel); return '';
            }, [botao('Cancelar', 'texto', () => { area.textContent = ''; })]);
        };
        const comSenha = (rotulo, rota, depois) => () => {
            area.textContent = ''; const atual = campo('Senha atual', 'password', 'current-password');
            formulario(area, [atual], rotulo, async () => { const r = await envia(rota, { current: atual.value }); if (!r.ok) return erro(r); depois(r); return ''; }, [botao('Cancelar', 'texto', () => { area.textContent = ''; })]);
        };
        if (mexe) {
            botoes.appendChild(botao(s.has_password ? 'Trocar a senha' : 'Criar senha', s.has_password ? '' : 'principal', trocaSenha));
            if (s.has_password) {
                botoes.appendChild(botao('Novo código de recuperação', '', comSenha('Gerar código', '/api/conta/codigo', r => { ov.remove(); mostraCodigo(r.code, painel); })));
                if (!amigo) botoes.append(botao('Bloquear agora', '', async () => { await envia('/api/conta/bloquear'); recarrega(); }), botao('Remover a senha', 'perigo', comSenha('Remover', '/api/conta/remover', () => { protegida = false; location.reload(); })));
            }
        } else area.appendChild(el('p', '', T('Para mudar a senha, use o próprio PC.')));
        caixa.append(botoes, area, el('p', '', T('A senha protege a conta dentro do Lume. Os arquivos no disco do PC não são criptografados.')));
        if (!amigo && s.local && location.protocol === 'http:' && !['127.0.0.1', 'localhost'].includes(location.hostname)) caixa.appendChild(el('p', 'lc-erro', T('Conexão sem HTTPS: quem estiver na rede pode ver o que você digita.')));

        if ((s.sessions || []).length) {
            caixa.appendChild(el('h4', '', T('Aparelhos com a conta aberta')));
            s.sessions.forEach(x => { const l = el('div', 'lc-linha'); l.append(el('span', '', (x.ua || T('Dispositivo')).replace(/Mozilla\/5\.0 \(([^)]*)\).*/, '$1') + ' · ' + x.ip), el('small', '', x.here ? T('este aparelho') : new Date(x.last * 1000).toLocaleString())); caixa.appendChild(l); });
            if (mexe && s.sessions.length > 1) { const b = el('div', 'lc-botoes'); b.appendChild(botao('Sair dos outros aparelhos', '', async () => { await envia('/api/conta/sair_outros'); painel(); })); caixa.appendChild(b); }
        }
        if (s.accounts && s.accounts.length > 1) {
            caixa.appendChild(el('h4', '', T('Outras contas deste PC')));
            s.accounts.filter(a => !a.current).forEach(a => {
                const l = el('div', 'lc-linha'); l.append(el('span', '', a.name + (a.has_password ? ' · ' + T('com senha') : '')), botao('Trocar', '', async () => { await envia('/api/account/login', { name: a.owner ? '' : a.name }); recarrega(); }));
                if (s.owner && s.has_password && a.has_password) { const z = botao('Zerar senha', 'perigo', async () => { if (z.dataset.certeza) { const r = await envia('/api/conta/zerar', { name: a.name }); if (!r.ok) return showInfo(erro(r)); painel(); } else { z.dataset.certeza = '1'; z.textContent = T('Clique de novo para zerar'); } }); l.appendChild(z); }
                caixa.appendChild(l);
            });
        }
        if (s.chats != null) { caixa.appendChild(el('h4', '', T('Seus dados'))); const b = el('div', 'lc-botoes'); b.append(el('p', '', T('{c} conversas · {m} memórias', { c: s.chats, m: s.memories })), botao('Exportar esta conta', '', () => { ov.remove(); exportAccounts(false); })); caixa.appendChild(b); }
        if (!amigo && s.local) {
            caixa.appendChild(el('h4', '', T('Importar chats'))); const b = el('div', 'lc-botoes');
            b.append(botao('De um arquivo do Lume', 'principal', () => { ov.remove(); importAccounts(); }), botao('Do OpenCode', '', () => { ov.remove(); lumeOpencode.abrir(); }));
            caixa.append(b, el('p', '', T('O arquivo é o que sai em "Exportar esta conta" no outro Lume. Nada daqui é apagado.')));
        }
        if (amigo) { caixa.appendChild(el('h4', '', T('Sair'))); const b = el('div', 'lc-botoes'); b.appendChild(botao('Sair da conta', 'perigo', () => guestLogout())); caixa.appendChild(b); }

        caixa.appendChild(el('h4', '', T('Assinatura')));
        if (dono()) {   // ja comprou algo: da para ir e voltar entre os planos que sao seus
            const troca = el('div', 'lc-troca'); troca.setAttribute('role', 'group'); troca.setAttribute('aria-label', T('Plano em uso'));
            NOMES.slice(0, dono() + 1).forEach((n, i) => { const b = botao(n, plano() === i ? 'on' : '', () => { usar(i); painel(); }); b.setAttribute('aria-pressed', String(plano() === i)); troca.appendChild(b); });
            caixa.appendChild(troca);
            const zera = botao('Reiniciar assinatura', 'perigo', () => {   // so a assinatura: conversas, senha e o resto ficam
                if (!zera.dataset.certeza) { zera.dataset.certeza = '1'; zera.textContent = T('Clique de novo para reiniciar'); return; }
                delete config.planoMax; delete config.planoCor; usar(0); painel();
            });
            const linhaZera = el('div', 'lc-botoes'); linhaZera.appendChild(zera); caixa.appendChild(linhaZera);
        }
        const grade = el('div', 'lc-planos');
        PLANOS.forEach(([n, nome, riscado, faz]) => {
            const c = el('div', 'lc-plano' + (plano() === n ? ' on' : '')); c.appendChild(el('b', '', nome)); if (!pago && riscado) c.appendChild(el('s', '', 'R$ ' + riscado));
            const novos = pago ? Object.values(RECURSOS).filter(r => r[0] === n).map(r => T(r[1])).concat(T('{n} mensagens por dia', { n: LIMITES.mensagens[n] === Infinity ? '∞' : LIMITES.mensagens[n] })).join(', ') + '. ' : '';
            c.append(el('strong', '', pago ? 'R$ ' + PRECOS[n] + T('/mês') : 'R$ 0'), el('p', '', (n === TOPO && pago ? T('Libera tudo, sem limites.') + ' ' : novos) + T(faz) + (n > 1 ? ' ' + T('Inclui os anteriores.') : '')));
            const meu = n <= dono(), b = botao(plano() === n ? 'Em uso' : meu ? 'Usar' : 'Assinar', plano() === n || meu ? '' : 'principal', () => (meu ? (usar(n), painel()) : comprar(n))); b.disabled = plano() === n; c.appendChild(b); grade.appendChild(c);
        });
        caixa.appendChild(grade);
        caixa.appendChild(el('h4', '', T('Free vs tudo'))); caixa.appendChild(comparacao());
        if (COSMETICO[plano()]) { const l = el('div', 'lc-botoes lc-cor'), cor = el('input'); cor.type = 'color'; cor.value = config.planoCor && config.planoCor !== 'tema' ? config.planoCor : (COSMETICO[plano()] >= 5 ? '#e2b23c' : '#4d7cfe'); cor.oninput = () => { config.planoCor = cor.value; saveState(); aplicaPlano(); }; l.append(el('p', '', T('Cor de destaque')), cor, botao('Cor do tema', 'texto', () => { config.planoCor = 'tema'; saveState(); aplicaPlano(); })); caixa.appendChild(l); }
        emAbas(caixa);
    }

    // o painel em abas: cada titulo vira um cartao dentro da aba dele
    const ABAS = ['Segurança', 'Chats', 'Plano'];
    let aba = ABAS[0];
    function emAbas(caixa) {
        const onde = { [T('Segurança')]: 0, [T('Aparelhos com a conta aberta')]: 0, [T('Sair')]: 0, [T('Outras contas deste PC')]: 1, [T('Seus dados')]: 1, [T('Importar chats')]: 1, [T('Assinatura')]: 2, [T('Free vs tudo')]: 2 };
        const cor = caixa.querySelector('.lc-cor'), paginas = ABAS.map(() => el('div', 'lc-pagina'));
        let cartao = null;
        [...caixa.children].slice(1).forEach(no => {
            if (no === cor) return;
            if (no.tagName === 'H4') { cartao = el('section', 'lc-cartao'); paginas[onde[no.textContent] ?? 0].appendChild(cartao); }
            if (cartao) cartao.appendChild(no);
        });
        if (cor) paginas[2].firstChild.appendChild(cor);   // a cor fica junto da assinatura, antes da comparacao
        const barraAbas = el('div', 'lc-troca lc-abas'); barraAbas.setAttribute('role', 'tablist');
        const mostra = nome => { aba = nome; ABAS.forEach((n, i) => { paginas[i].hidden = n !== nome; barraAbas.children[i].classList.toggle('on', n === nome); barraAbas.children[i].setAttribute('aria-selected', String(n === nome)); }); };
        ABAS.forEach((n, i) => { const b = botao(n, '', () => mostra(n)); b.setAttribute('role', 'tab'); b.hidden = !paginas[i].children.length; barraAbas.appendChild(b); });
        caixa.append(barraAbas, ...paginas); caixa.classList.add('lc-painel');
        mostra(paginas[ABAS.indexOf(aba)].children.length ? aba : ABAS[0]);
    }

    /* chamada pelo script principal antes de carregar qualquer conversa. Trancada: mostra a tela e nao continua. */
    async function antesDeCarregar() {
        const s = await estado(); if (!s) return true;
        setTimeout(migra, 1500);
        protegida = !!s.has_password; pago = !!s.paid_mode;
        // ligar ou desligar o arquivo paid=on.txt com o app aberto: recarrega
        if (!s.locked && s.kind === 'pc') setInterval(async () => { const a = await estado(); if (a && !!a.paid_mode !== pago) location.reload(); }, 8000);
        if (protegida) { limpaCopia(); chats = {}; globalMemories = []; }
        if (s.locked) { telaTravada(s); return false; }
        if (protegida) setInterval(async () => { const a = await estado(); if (a && (a.locked || a.name !== s.name)) recarrega(); }, 20000);
        return true;
    }
    window.lumeConta = { antesDeCarregar, painel, protegida: () => protegida };
    window.lumePago = { ativo: () => pago, pode, podeEnviar, mensagem, modeloLivre, planoNecessario: m => (modeloLivre(m) ? '' : NOMES[planoDoModelo(m)]) };

    // botoes trancados no plano de quem esta usando (so no modo com planos)
    const PORTAS = [['[onclick^="openMemory"]', 'memoria'], ['[onclick^="openStats"], [onclick*="lumeSpend.open"]', 'estatisticas'], ['#btn-games', 'jogos'], ['#btn-compare', 'comparar'], ['#mic-btn', 'voz'], ['[onclick*="lumeMcp.open"]', 'mcp']];
    document.addEventListener('click', e => {
        if (!pago || !e.target.closest) return;
        const p = PORTAS.find(([q]) => e.target.closest(q)); if (p && !pode(p[1])) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    addEventListener('load', () => {
        const tranca = (obj, nome, recurso) => { const f = obj && obj[nome]; if (typeof f === 'function') obj[nome] = function () { if (!pode(recurso)) return; return f.apply(this, arguments); }; };
        tranca(window, 'openMemory', 'memoria'); tranca(window, 'openStats', 'estatisticas'); tranca(window, 'lumeMic', 'voz'); tranca(window, 'startEdit', 'editar'); tranca(window, 'openGames', 'jogos'); tranca(window, 'openCompare', 'comparar');
        tranca(window.lumeOpencode, 'abrir', 'opencode'); tranca(window.lumeSandbox, 'abrir', 'sandbox'); tranca(window.lumeMcp, 'open', 'mcp');
    });

    document.addEventListener('DOMContentLoaded', () => {
        const linha = document.getElementById('acct-row');
        if (linha) { const b = botao('Sua conta', 'btn btn-secondary', painel); b.id = 'acct-painel'; linha.insertBefore(b, document.getElementById('acct-btn')); }
        const chip = document.getElementById('guest-chip-name'); if (chip) { chip.style.cursor = 'pointer'; chip.title = T('Sua conta'); chip.onclick = painel; }
        const geral = document.getElementById('set-general');
        if (geral) {
            const g = el('div', 'form-group'), b = botao('Abrir o painel da conta', 'btn btn-secondary', painel);
            g.append(el('label', '', T('Sua conta')), b, el('span', 'hint', T('Senha, aparelhos, dados e assinatura.')));
            geral.insertBefore(g, geral.querySelector('.section-title'));
        }
    });
})();
