/* Extras: lista de tarefas ao vivo, copiar comando e saida das ferramentas, conversa paralela, tarefas agendadas e ver alteracoes do git. */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const css = document.createElement('style');
    css.textContent = `
        .lume-plan { margin: 8px 0; padding: 10px 14px; border: 1px solid var(--border-color); border-radius: 10px; font-size: .92em; list-style: none; }
        .lume-plan li { display: flex; gap: 10px; align-items: center; padding: 3px 0; }
        .lume-plan li i { width: 13px; height: 13px; box-sizing: border-box; border-radius: 50%; border: 1.5px dashed var(--text-muted); flex: none; }
        .lume-plan li.done { color: var(--text-muted); } .lume-plan li.done i { border: 0; background: var(--text-muted); position: relative; }
        .lume-plan li.done i::after { content: ''; position: absolute; left: 4.5px; top: 2px; width: 3px; height: 6px; border: solid var(--bg-main); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
        .lume-plan li.doing i { border: 1.5px solid var(--text-muted); border-top-color: transparent; animation: lxRoda .9s linear infinite; }
        .msg:not(:has(.msg-status)) .lume-plan li.doing i { animation: none; }
        .tool-call, .tool-result { position: relative; }
        .lx-copy { position: absolute; top: 4px; right: 4px; margin: 0; padding: 1px 8px; font: inherit; font-size: .75em; background: var(--bg-input); color: var(--text-muted); border: 1px solid var(--border-color); border-radius: 6px; cursor: pointer; opacity: 0; transition: opacity .15s; }
        .tool-call:hover .lx-copy, .tool-result:hover .lx-copy, .lx-copy:focus-visible { opacity: 1; }
        .tool-result pre { max-height: 280px; overflow: auto; }
        #lx-side .log { flex: 1; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
        #lx-side .log div { white-space: pre-wrap; overflow-wrap: anywhere; } #lx-side .log .eu { align-self: flex-end; background: var(--bg-msg-user); padding: 6px 11px; border-radius: 12px; }
        #lx-side input { margin: 10px; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--border-color); background: var(--bg-input); color: inherit; font: inherit; }
        .lx-tarefa { display: flex; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--border-color); } .lx-tarefa span { flex: 1; overflow-wrap: anywhere; }
        .lx-form { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; } .lx-form :is(input, select) { padding: 7px 9px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-input); color: var(--text-main); font: inherit; } .lx-form input[type=text] { flex: 1 1 100%; }
        #lx-pag { position: absolute; inset: 34px 0 0 0; z-index: 60; overflow-y: auto; background: var(--bg-main); color: var(--text-main); animation: lxSobe .22s ease; }
        #main { position: relative; }
        #lx-pag .col { width: min(960px, calc(100% - 40px)); margin: 0 auto; padding: 44px 0 40px; position: relative; } #lx-pag h2 { margin: 0 0 24px; font: 500 1.8em Georgia, 'Iowan Old Style', serif; }
        #lx-pag button { margin: 0; font: inherit; font-size: .9em; cursor: pointer; border: 0; border-radius: 9px; background: none; color: var(--text-muted); padding: 5px 12px; }
        #lx-pag .x { position: absolute; top: 10px; right: 0; } #lx-pag .barra { display: flex; gap: 6px; margin-bottom: 26px; align-items: center; } #lx-pag .barra > button.on { background: var(--bg-input); color: var(--text-main); }
        #lx-pag .novo { margin-left: auto; position: relative; } #lx-pag .principal { background: var(--text-main); color: var(--bg-main); }
        #lx-pag .menu { position: absolute; right: 0; top: calc(100% + 6px); min-width: 220px; padding: 6px; background: var(--bg-input); border: 1px solid var(--border-color); border-radius: 12px; box-shadow: 0 14px 34px rgba(0,0,0,.4); z-index: 2; } #lx-pag .menu button { display: block; width: 100%; text-align: left; color: var(--text-main); } #lx-pag .menu button:hover { background: color-mix(in srgb, var(--text-muted) 18%, transparent); }
        #lx-pag .grade { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(380px, 100%), 1fr)); gap: 22px; }
        #lx-pag article { background: var(--bg-input); border-radius: 14px; padding: 16px; cursor: pointer; min-width: 0; } #lx-pag h5 { margin: 0 0 6px; font-size: .96em; font-weight: 500; } #lx-pag article p { margin: 0 0 6px; color: var(--text-muted); font-size: .9em; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } #lx-pag small { color: var(--text-muted); } #lx-pag .acoes { display: flex; gap: 4px; margin-top: 8px; } #lx-pag .nada { color: var(--text-muted); font-size: .86em; margin-top: 18px; }
        .lx-campo { display: block; margin-bottom: 14px; } .lx-campo > b { display: block; margin-bottom: 6px; font-weight: 500; font-size: .9em; } .lx-campo > :is(input, textarea) { width: 100%; box-sizing: border-box; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--border-color); background: var(--bg-input); color: var(--text-main); font: inherit; resize: vertical; } .lx-campo .lx-form { margin: 0; }
        .lx-diff { overflow: auto; font: 12px/1.5 Consolas, monospace; white-space: pre; margin: 0; }
        .lx-diff .a { color: #4cc38a; } .lx-diff .r { color: #ff6b6b; } .lx-diff .h { color: #8ab4f8; }
        @keyframes lxRoda { to { transform: rotate(360deg); } } @keyframes lxSobe { from { opacity: 0; transform: translateY(12px); } }
        body.no-anim #lx-pag, body.no-anim .lume-plan i { animation: none !important; }`;
    document.head.appendChild(css);

    // ---------- lista de tarefas (a IA chama update_plan) ----------
    window.lumePlanHtml = args => {
        const passos = Array.isArray(args && args.steps) ? args.steps.slice(0, 20) : [];
        const estado = s => { const v = String((s && s.status) || '').toLowerCase(); return /done|complet|conclu|feito/.test(v) ? 'done' : /progress|doing|andamento|fazendo/.test(v) ? 'doing' : 'todo'; };
        return passos.length ? '<ul class="lume-plan">' + passos.map(s => `<li class="${estado(s)}"><i></i><span>${esc(String((s && (s.title || s.content || s.step)) || s))}</span></li>`).join('') + '</ul>' : '';
    };

    // ---------- copiar o comando e a saida; so a lista de tarefas mais nova de cada resposta fica na tela ----------
    function enfeitar() {
        document.querySelectorAll('.msg').forEach(m => { const l = m.querySelectorAll('.lume-plan'); l.forEach((p, i) => { p.style.display = i === l.length - 1 ? '' : 'none'; }); });
        document.querySelectorAll('.tool-call:not([data-lx]), .tool-result:not([data-lx])').forEach(c => {
            c.dataset.lx = '1'; const alvo = c.querySelector('code, pre'); if (!alvo) return;
            const b = el('button', 'lx-copy', T('Copiar')); b.type = 'button';
            b.onclick = e => { e.preventDefault(); e.stopPropagation(); copyText(alvo.textContent.replace(/^(\$ |PS> )/, '')); b.textContent = T('Copiado'); setTimeout(() => { b.textContent = T('Copiar'); }, 1200); };
            c.appendChild(b);
        });
    }
    let marcado = false;
    new MutationObserver(() => { if (!marcado) { marcado = true; setTimeout(() => { marcado = false; enfeitar(); }, 120); } }).observe(document.getElementById('chat') || document.body, { childList: true, subtree: true });

    // ---------- conversa paralela: pergunta ao lado sem entrar no chat principal ----------
    const lado = [];
    const conversaParalela = () => lumePanel.abrir('side');
    function montarLado(box) {
        box.id = 'lx-side';
        const log = el('div', 'log'), campo = el('input'); campo.placeholder = T('Faça uma pergunta rápida');
        const bolha = (cls, texto) => { const d = el('div', cls, texto); log.appendChild(d); log.scrollTop = log.scrollHeight; return d; };
        lado.forEach(m => bolha(m.role === 'user' ? 'eu' : '', m.content));
        campo.onkeydown = async e => {
            const q = campo.value.trim(); if (e.key !== 'Enter' || !q || campo.disabled) return;
            campo.value = ''; campo.disabled = true; bolha('eu', q); const r = bolha('', '…');
            const chat = chats[currentChatId], contexto = (chat ? chat.messages.slice(-12) : []).map(m => (m.role === 'user' ? 'Dono: ' : 'IA: ') + String(m.content).slice(0, 2000)).join('\n');
            lado.push({ role: 'user', content: q });
            try {
                const model = modelById(selectedModel);
                const texto = await collectChat({ model: apiModelId(model), stream: true, think: false, agent: false, no_tools: true, lang: curLang(),
                    messages: [{ role: 'system', content: T('Conversa paralela: responda curto. Contexto da conversa principal:') + '\n' + contexto }, ...lado.slice(-8)] });
                r.textContent = texto || T('O modelo não respondeu.'); if (texto) lado.push({ role: 'assistant', content: texto }); else lado.pop();
            } catch (err) { r.textContent = T('Servidor não respondeu.'); lado.pop(); }
            campo.disabled = false; campo.focus(); log.scrollTop = log.scrollHeight;
        };
        box.append(log, campo); setTimeout(() => campo.focus(), 0);
    }

    // ---------- tarefas agendadas (rodam enquanto o Lume esta aberto; a atrasada roda uma vez quando voce abre) ----------
    const tarefas = () => (Array.isArray(config.tasks) ? config.tasks : (config.tasks = []));
    const CADA = [['0', 'Uma vez'], ['60', 'A cada hora'], ['1440', 'Diariamente'], ['10080', 'Semanalmente']];
    const quandoTexto = t => { const d = new Date(t.at), h = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return !t.every ? d.toLocaleString() : t.every === 60 ? T('A cada hora') : t.every === 1440 ? T('Diariamente às {h}', { h }) : T('Toda {d} às {h}', { d: d.toLocaleDateString(curLang(), { weekday: 'long' }), h }); };
    // proxima vez que aquele horario acontece (hoje, ou amanha se ja passou)
    const proxima = hora => { const [h, m] = String(hora || '09:00').split(':').map(Number), d = new Date(); d.setHours(h || 0, m || 0, 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); };
    function criarTarefa(t) {
        const texto = String((t && (t.text || t.instructions)) || '').trim().slice(0, 4000); if (!texto) return null;
        const every = [0, 60, 1440, 10080].includes(+t.every) ? +t.every : { hourly: 60, daily: 1440, weekly: 10080 }[t.repeat] || 0;
        const nova = { name: String(t.name || texto).slice(0, 80), text: texto, every, at: +t.at > 0 ? +t.at : t.at && !isNaN(Date.parse(t.at)) ? Date.parse(t.at) : proxima(t.time), model: t.model || '', paused: false };
        tarefas().push(nova); saveState(); if (document.getElementById('lx-pag')) agendadas(true); return nova;
    }
    function formulario(base, velha) {
        const w = LumeUI.modal({ title: T(velha ? 'Editar tarefa agendada' : 'Nova tarefa agendada'), width: 620 });
        const campo = (rotulo, no) => { const l = el('label', 'lx-campo'); l.append(el('b', '', T(rotulo)), no); w.body.appendChild(l); return no; };
        const nome = campo('Nome', el('input')), instr = campo('Instruções', el('textarea')); nome.placeholder = T('Resumo diário'); instr.rows = 7; instr.placeholder = T('Dê instruções sobre como você quer que essa tarefa aconteça');
        const linha = el('div', 'lx-form'), cada = el('select'), hora = el('input'), dia = el('input'); CADA.forEach(([v, n]) => cada.add(new Option(T(n), v))); hora.type = 'time'; dia.type = 'date'; linha.append(cada, dia, hora); campo('Acionamento', linha);
        const t = velha || base || {}, d = new Date(t.at || proxima(t.time || '09:00')), dois = n => String(n).padStart(2, '0');
        nome.value = t.name || ''; instr.value = t.text || ''; cada.value = String(t.every ?? 1440); hora.value = dois(d.getHours()) + ':' + dois(d.getMinutes()); dia.value = d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate());
        const mostra = () => { dia.style.display = cada.value === '0' || cada.value === '10080' ? '' : 'none'; }; cada.onchange = mostra; mostra();
        const cancelar = el('button', 'btn btn-secondary', T('Cancelar')), ok = el('button', 'btn btn-primary', T(velha ? 'Salvar' : 'Criar')); cancelar.type = ok.type = 'button'; cancelar.onclick = () => w.close ? w.close() : cancelar.closest('.lu-ov').remove();
        ok.onclick = () => {
            if (!instr.value.trim()) { showInfo(T('Escreva as instruções.')); instr.focus(); return; }
            let at = proxima(hora.value); if (dia.style.display !== 'none' && dia.value) { at = new Date(dia.value + 'T' + (hora.value || '09:00')).getTime(); if (+cada.value) while (at <= Date.now()) at += +cada.value * 60000; }
            const dados = { name: nome.value.trim() || instr.value.trim().slice(0, 60), text: instr.value.trim(), every: +cada.value, at, model: selectedModel, paused: velha ? velha.paused : false };
            if (velha) Object.assign(velha, dados); else tarefas().push(dados);
            saveState(); ok.closest('.lu-ov').remove(); agendadas(true);
        };
        w.foot.append(cancelar, ok); nome.focus();
    }
    const MODELOS = [['Resumo diário', 'Pesquise as notícias mais importantes de hoje e resuma em tópicos curtos.', 1440, '08:00'], ['Notícias de IA', 'Pesquise as novidades de inteligência artificial das últimas 24 horas e liste as 5 principais com a fonte.', 1440, '09:00'], ['Revisão semanal', 'Faça uma lista do que revisar nesta semana com base na memória.', 10080, '10:00']];
    let guia = 'meus';
    function agendadas(manter) {
        if (window.lumePago && !lumePago.pode('tarefas')) return;
        let pag = document.getElementById('lx-pag'); if (pag && !manter) return pag.remove();
        if (!pag) { pag = el('div'); pag.id = 'lx-pag'; document.getElementById('main').appendChild(pag); }
        pag.textContent = ''; const col = el('div', 'col'), barra = el('div', 'barra'), grade = el('div', 'grade');
        const fechar = el('button', 'x', '✕'); fechar.type = 'button'; fechar.title = T('Fechar'); fechar.onclick = () => pag.remove();
        [['meus', 'Meus'], ['modelos', 'Modelos']].forEach(([k, n]) => { const b = el('button', guia === k ? 'on' : '', T(n)); b.type = 'button'; b.onclick = () => { guia = k; agendadas(true); }; barra.appendChild(b); });
        const novo = el('div', 'novo'), abre = el('button', 'principal', T('Nova tarefa') + ' ⌄'), menu = el('div', 'menu'); abre.type = 'button'; menu.hidden = true; abre.onclick = () => { menu.hidden = !menu.hidden; };
        [['Criar com a IA', () => { pag.remove(); switchTab('code'); createNewChat(); const p = document.getElementById('prompt'); p.value = T('Crie uma tarefa agendada: '); p.focus(); }], ['Configurar manualmente', () => formulario()]].forEach(([n, fn]) => { const b = el('button', '', T(n)); b.type = 'button'; b.onclick = () => { menu.hidden = true; fn(); }; menu.appendChild(b); });
        novo.append(abre, menu); barra.appendChild(novo);
        const cartao = (titulo, texto, rodape, aoClicar, extras) => { const c = el('article'); c.tabIndex = 0; c.append(el('h5', '', titulo), el('p', '', texto), el('small', '', rodape)); c.onclick = aoClicar; c.onkeydown = e => { if (e.key === 'Enter') aoClicar(); }; if (extras) { const a = el('div', 'acoes'); extras.forEach(([n, fn]) => { const b = el('button', '', T(n)); b.type = 'button'; b.onclick = e => { e.stopPropagation(); fn(); }; a.appendChild(b); }); c.appendChild(a); } grade.appendChild(c); };
        if (guia === 'modelos') MODELOS.forEach(([n, texto, every, time]) => cartao(T(n), T(texto), quandoTexto({ at: proxima(time), every }), () => formulario({ name: T(n), text: T(texto), every, time })));
        else tarefas().forEach(t => cartao(t.name || t.text, t.text, T(t.paused ? 'Pausado' : 'Ativo') + ' · ' + quandoTexto(t), () => formulario(null, t), [[t.paused ? 'Ativar' : 'Pausar', () => { t.paused = !t.paused; if (!t.paused && t.every) while (t.at <= Date.now()) t.at += t.every * 60000; saveState(); agendadas(true); }], ['Apagar', () => { config.tasks = tarefas().filter(x => x !== t); saveState(); agendadas(true); }]]));
        col.append(fechar, el('h2', '', T('Tarefas agendadas')), barra, grade);
        if (!grade.children.length) col.appendChild(el('p', 'nada', T('Nenhuma tarefa agendada.')));
        col.appendChild(el('p', 'nada', T('Roda enquanto o Lume estiver aberto, num chat novo, com o modelo escolhido na hora.'))); pag.appendChild(col);
    }
    document.addEventListener('click', e => { if (e.target.closest('.chat-item, #btn-new, .new-chat-btn')) { const p = document.getElementById('lx-pag'); if (p) p.remove(); } }, true);
    function conferir() {
        if (window.lumePago && !lumePago.pode('tarefas', true)) return;
        if (typeof config !== 'object' || typeof initDone === 'undefined' || !initDone || busy || Object.keys(gens).length) return;
        const campo = document.getElementById('prompt'); if (!campo || campo.value.trim() || document.querySelector('.lu-ov, #settings-modal[style*="flex"]')) return;   // nao atropela quem esta escrevendo
        const t = tarefas().find(x => !x.paused && x.at <= Date.now()); if (!t) return;
        const pag = document.getElementById('lx-pag'); if (pag) pag.remove();
        if (t.every) { while (t.at <= Date.now()) t.at += t.every * 60000; } else config.tasks = tarefas().filter(x => x !== t);
        saveState(); createNewChat(); campo.value = t.text; sendMessage(); showInfo(T('Tarefa agendada em andamento.')); if (window.lumeNotify) lumeNotify.avisar(T('Tarefa agendada em andamento.'), t.text);
    }
    setInterval(() => { try { conferir(); } catch (e) { console.warn('tarefas', e); } }, 15000);

    // ---------- ver o que mudou num arquivo ----------
    const verAlteracao = arquivo => lumePanel.alteracao(arquivo);
    async function pintarDiff(arquivo, pre) {
        let d = {}; try { d = await (await fetch(API + '/api/claude_tool', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ what: 'diff', file: arquivo }) })).json(); } catch (e) { d = { error: 'Servidor não respondeu.' }; }
        if (d.error) { pre.textContent = T(d.error); return; }
        String(d.diff || T('Sem alterações para mostrar.')).split('\n').forEach(l => { pre.appendChild(el('span', /^@@/.test(l) ? 'h' : /^\+/.test(l) ? 'a' : /^-/.test(l) ? 'r' : '', l + '\n')); });
    }

    // atalhos na barra lateral (todos os temas)
    const ref = document.getElementById('btn-stats');
    if (ref) [['Tarefas agendadas', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', agendadas], ['Sandbox', '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', () => window.lumeSandbox && lumeSandbox.abrir()]].reverse().forEach(([nome, desenho, fn]) => {
        const b = el('button', ref.className); b.type = 'button'; b.innerHTML = `<svg class="si" viewBox="0 0 24 24">${desenho}</svg><span></span>`; b.lastChild.textContent = T(nome); b.onclick = fn; ref.after(b);
    });
    window.lumeExtra = { criarTarefa, conversaParalela, agendadas, conferir, verAlteracao, enfeitar, montarLado, pintarDiff };
})();
