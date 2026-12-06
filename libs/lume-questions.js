/* Perguntas da IA (ferramenta ask_user): uma caixa em cima da barra de digitacao com opcoes, descricao, "Outra resposta"
   e, quando ha mais de uma pergunta, abas. /pergunta mostra um exemplo. */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const css = document.createElement('style');
    css.textContent = `
        #lq { width: min(var(--chat-w, 720px), calc(100% - 32px)); margin: 0 auto 10px; box-sizing: border-box; flex: none; color: var(--text-main); animation: lqSobe .24s ease; }
        #lq .selo { display: inline-flex; align-items: center; gap: 8px; margin-bottom: 10px; padding: 2px 10px; border-radius: 8px; background: rgba(224,160,40,.14); color: #e0a028; font-size: .8em; }
        #lq .selo::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 3px rgba(224,160,40,.25); }
        #lq .cartao { border: 1px solid var(--border-color); border-radius: 14px; overflow: hidden; background: var(--bg-main); max-height: 56vh; display: flex; flex-direction: column; }
        #lq .cab { display: flex; gap: 12px; align-items: center; padding: 13px 16px; background: var(--bg-input); } #lq .cab h4 { flex: 1; margin: 0; font-size: .95em; font-weight: 400; }
        #lq .cab span { color: var(--text-muted); font-size: .82em; white-space: nowrap; } #lq .cab button { margin: 0; padding: 0 6px; background: none; border: 0; color: inherit; font-size: 1.25em; cursor: pointer; } #lq .cab button:disabled { opacity: .3; cursor: default; }
        #lq .lista { overflow-y: auto; }
        #lq .op { display: flex; gap: 16px; align-items: flex-start; width: 100%; margin: 0; padding: 13px 16px; background: none; border: 0; border-bottom: 1px solid var(--border-color); border-radius: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; box-sizing: border-box; }
        #lq .op:hover { background: color-mix(in srgb, var(--text-muted) 9%, transparent); }
        #lq .op i { flex: none; width: 18px; height: 18px; margin-top: 2px; border-radius: 50%; border: 1px solid var(--text-muted); box-sizing: border-box; } #lq .multi .op i { border-radius: 5px; }
        #lq .op.on i { border: 5px solid #2f81e0; background: #fff; } #lq .multi .op.on i { border: 0; background: #2f81e0 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 18 18'%3E%3Cpath d='M4 9l3.5 3.5L14 6' fill='none' stroke='white' stroke-width='2'/%3E%3C/svg%3E") center/18px; }
        #lq .op span { flex: 1; } #lq .op small { display: block; margin-top: 4px; color: var(--text-muted); font-size: .88em; }
        #lq .op input { width: 100%; box-sizing: border-box; margin: 0; padding: 0; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; }
        #lq .pe { display: flex; gap: 10px; justify-content: flex-end; padding: 12px 16px; } #lq .pe button { display: flex; gap: 8px; align-items: center; margin: 0; padding: 5px 12px; border-radius: 8px; border: 0; font: inherit; font-size: .9em; cursor: pointer; background: var(--bg-input); color: var(--text-main); }
        #lq .pe .vai { background: var(--text-main); color: var(--bg-main); } #lq .pe button:disabled { opacity: .4; cursor: default; } #lq .pe kbd { font: .72em ui-monospace, monospace; border: 1px solid currentColor; border-radius: 4px; padding: 0 4px; opacity: .6; }
        @keyframes lqSobe { from { opacity: 0; transform: translateY(10px); } } body.no-anim #lq { animation: none; }`;
    document.head.appendChild(css);

    let aberta = null;   // { id, perguntas, escolhas, outras, i, fim }
    function fechar() { const c = document.getElementById('lq'); if (c) c.remove(); aberta = null; }
    const respondida = i => aberta.escolhas[i].size > 0 || aberta.outras[i].trim();
    function mostrar(id, perguntas, fim) {
        fechar();
        aberta = { id, perguntas, fim, i: 0, escolhas: perguntas.map(() => new Set()), outras: perguntas.map(() => '') };
        desenhar();
    }
    function desenhar() {
        let caixa = document.getElementById('lq');
        if (!caixa) { caixa = el('div'); caixa.id = 'lq'; caixa.setAttribute('role', 'dialog'); const barra = document.getElementById('controls'); barra.parentNode.insertBefore(caixa, barra); }
        caixa.textContent = '';
        const a = aberta, q = a.perguntas[a.i], total = a.perguntas.length, ultima = a.i === total - 1;
        const cartao = el('div', 'cartao' + (q.multiSelect ? ' multi' : '')), cab = el('div', 'cab'), lista = el('div', 'lista'), pe = el('div', 'pe');
        cab.appendChild(el('h4', '', q.question));
        if (total > 1) {
            const seta = (txt, d) => { const b = el('button', '', txt); b.type = 'button'; b.disabled = a.i + d < 0 || a.i + d >= total; b.onclick = () => { a.i += d; desenhar(); }; return b; };
            cab.append(seta('‹', -1), el('span', '', T('{a} de {b}', { a: a.i + 1, b: total })), seta('›', 1));
        }
        (q.options || []).forEach((o, n) => {
            const b = el('button', 'op' + (a.escolhas[a.i].has(o.label) ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(a.escolhas[a.i].has(o.label)));
            const texto = el('span', '', o.label); if (o.description) texto.appendChild(el('small', '', o.description)); b.append(el('i'), texto); b.onclick = () => escolher(n); lista.appendChild(b);
        });
        const outro = el('label', 'op' + (a.outras[a.i].trim() ? ' on' : '')), campo = el('input'), t = el('span'); campo.placeholder = T('Outro'); campo.value = a.outras[a.i]; t.appendChild(campo); outro.append(el('i'), t); lista.appendChild(outro);
        const pular = el('button', '', T('Pular')), vai = el('button', 'vai'); pular.type = vai.type = 'button';
        vai.append(el('span', '', T(ultima ? 'Enviar' : 'Próximo')), el('kbd', '', 'Ctrl'), el('kbd', '', '⏎'));
        const pode = () => { vai.disabled = ultima ? !a.perguntas.every((p, i) => respondida(i)) : !respondida(a.i); };
        campo.oninput = () => { a.outras[a.i] = campo.value; outro.classList.toggle('on', !!campo.value.trim()); if (campo.value && !q.multiSelect) { a.escolhas[a.i].clear(); lista.querySelectorAll('button.op').forEach(x => x.classList.remove('on')); } pode(); };
        campo.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); avancar(); } };
        pular.onclick = () => terminar(true); vai.onclick = avancar; pode();
        pe.append(pular, vai); cartao.append(cab, lista, pe); caixa.append(el('div', 'selo', T('Precisa da sua contribuição')), cartao);
    }
    function escolher(n) {
        const a = aberta, q = a.perguntas[a.i], o = (q.options || [])[n]; if (!o) return;
        const s = a.escolhas[a.i];
        if (q.multiSelect) { if (!s.delete(o.label)) s.add(o.label); } else { s.clear(); s.add(o.label); a.outras[a.i] = ''; }
        desenhar();
    }
    function avancar() {
        const a = aberta; if (!a || !respondida(a.i)) return;
        if (a.i < a.perguntas.length - 1) { a.i++; return desenhar(); }
        const falta = a.perguntas.findIndex((p, i) => !respondida(i));
        if (falta < 0) return terminar(false);
        a.i = falta; desenhar();
    }
    function terminar(pulou) {
        const a = aberta; if (!a) return;
        const respostas = pulou ? null : a.perguntas.map((q, i) => ({ question: q.question, answer: [...a.escolhas[i], a.outras[i].trim()].filter(Boolean).join(', ') }));
        fechar(); a.fim(respostas);
    }
    document.addEventListener('keydown', e => { if (aberta && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); avancar(); } }, true);
    document.addEventListener('keydown', e => { if (aberta && /^[1-9]$/.test(e.key) && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.ctrlKey && !e.altKey) { escolher(+e.key - 1); e.preventDefault(); } });

    // a pergunta chega pelo mesmo caminho do pedido de permissao (so no PC do dono)
    let respondidas = new Set();
    setInterval(async () => {
        if (typeof gens !== 'object' || !Object.keys(gens).length) { if (aberta && aberta.id !== 'teste') fechar(); return; }
        let d = {}; try { d = await (await fetch(API + '/api/check_pending')).json(); } catch (e) { return; }
        const p = d.question;
        if (!p) { if (aberta && aberta.id !== 'teste') fechar(); return; }
        if (respondidas.has(p.id) || (aberta && aberta.id === p.id)) return;
        mostrar(p.id, p.questions, async respostas => { respondidas.add(p.id); try { await fetch(API + '/api/answer_question', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, answers: respostas }) }); } catch (e) { showInfo(T('Servidor não respondeu.')); } });
        if (window.lumeNotify) lumeNotify.avisar(T('A IA fez uma pergunta'), p.questions[0].question);
    }, 1000);

    function testar() {
        mostrar('teste', [
            { header: T('Lanche'), question: T('Pergunta de teste: qual lanche o Lume merece?'), options: [{ label: T('Coxinha'), description: T('A recomendada pela casa.') }, { label: T('Pão de queijo'), description: T('Clássico.') }, { label: T('Nada'), description: T('Ele é um app.') }] },
            { header: T('Recursos'), question: T('O que você mais usa?'), multiSelect: true, options: [{ label: 'Chat', description: T('Conversar com os modelos.') }, { label: 'Code', description: T('A IA mexendo nos arquivos.') }] },
        ], r => showInfo(r ? r.map(x => x.answer).join(' · ') : T('Pergunta pulada.'), 5000));
    }
    window.lumeQuestions = { mostrar, testar };
})();
