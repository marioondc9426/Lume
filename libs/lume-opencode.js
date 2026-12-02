/* Continuar uma sessao do OpenCode: lista as conversas do opencode.db e copia a escolhida para a aba Code. Comando: /opencode */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const css = el('style');
    css.textContent = `.lo-lista { max-height: 46vh; overflow-y: auto; margin-top: 10px; } .lo-lista button { display: block; width: 100%; margin: 0; padding: 10px; text-align: left; background: none; border: 0; border-bottom: 1px solid var(--border-color); color: var(--text-main); font: inherit; cursor: pointer; } .lo-lista button:hover { background: var(--bg-input); } .lo-lista small { display: block; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .lo-linha { display: flex; gap: 8px; align-items: center; } .lo-linha input[type=text] { flex: 1; min-width: 0; margin: 0; }`;
    document.head.appendChild(css);
    const pede = async corpo => (await fetch(API + '/api/opencode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();

    function abrir() {
        if (!auth.local || window.__LUME_IOS) { showInfo('Isso só funciona no próprio PC.'); return; }
        const w = LumeUI.modal({ title: T('Continuar sessão do OpenCode'), width: 640 });
        const linha = el('div', 'lo-linha'), caminho = el('input'), ver = el('button', 'btn btn-secondary', T('Procurar')); caminho.type = 'text'; caminho.placeholder = T('Caminho do opencode.db (vazio = o deste PC)'); ver.type = 'button'; linha.append(caminho, ver);
        const tudoL = el('label'), tudo = el('input'); tudo.type = 'checkbox'; tudoL.append(tudo, document.createTextNode(' ' + T('Trazer a conversa inteira (gasta mais para continuar)')));
        const m = modelById(selectedModel), aviso = el('p', 'hint', T('Vai continuar com o modelo escolhido agora: {m}.', { m: (m && (m.short || m.label)) || '?' }) + (m && m.paid ? ' ' + T('Atenção: ele gasta saldo.') : ''));
        const lista = el('div', 'lo-lista');
        w.body.append(linha, tudoL, aviso, lista);
        async function procurar() {
            lista.textContent = T('Procurando...');
            let r; try { r = await pede({ action: 'list', path: caminho.value }); } catch (e) { lista.textContent = T('Servidor não respondeu.'); return; }
            lista.textContent = '';
            if (r.error) { lista.appendChild(el('p', 'hint', r.error)); return; }
            if (!r.sessions.length) lista.appendChild(el('p', 'hint', T('Nenhuma sessão nesse banco.')));
            r.sessions.forEach(s => { const b = el('button'); b.type = 'button'; b.append(el('b', '', s.title), el('small', '', new Date(s.updated * 1000).toLocaleString() + ' · ' + s.directory)); b.onclick = () => importar(s.id, caminho.value, tudo.checked, b); lista.appendChild(b); });
        }
        async function importar(id, path, full, b) {
            b.disabled = true;
            const r = await pede({ action: 'load', path, id, full }).catch(() => ({ error: 'Servidor não respondeu.' }));
            if (r.error || !r.messages.length) { b.disabled = false; showInfo(r.error || T('Essa sessão não tem mensagens.')); return; }
            if (currentTab !== 'code') switchTab('code'); if (currentTab !== 'code') { b.disabled = false; return; }
            createNewChat(); const chat = chats[currentChatId];
            chat.title = r.title; chat.messages = r.messages; chat.tab = 'code'; saveToStorage(); loadChat(currentChatId); renderSidebar();
            w.close();
            showInfo(T('Sessão trazida do OpenCode. Pasta original: {d}', { d: r.directory || '?' }), 10000);
        }
        ver.onclick = procurar; caminho.onkeydown = e => { if (e.key === 'Enter') procurar(); }; procurar();
    }
    window.lumeOpencode = { abrir };
    const geral = document.getElementById('set-general');
    if (geral) { const g = el('div', 'form-group'), b = el('button', 'btn btn-secondary', T('Continuar sessão do OpenCode')); b.type = 'button'; b.onclick = abrir; g.append(el('label', '', 'OpenCode'), b, el('span', 'hint', T('Também pelo comando /opencode.'))); geral.insertBefore(g, geral.querySelector('.section-title')); }
    const enviar = window.sendMessage;
    if (enviar) window.sendMessage = function () { const p = document.getElementById('prompt'); if (p && p.value.trim() === '/opencode') { p.value = ''; abrir(); return; } return enviar.apply(this, arguments); };
})();
