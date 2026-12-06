/* Notificacoes do sistema quando voce nao esta olhando o Lume: resposta pronta, IA pedindo permissao e tarefa agendada.
   No PC quem mostra e o Windows/Linux (pelo servidor); em outros aparelhos, o navegador. */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const ligado = () => typeof config === 'object' && config.notify !== false;
    const olhando = () => document.visibilityState === 'visible' && document.hasFocus();
    async function avisar(titulo, texto, sempre) {
        if (!sempre && (!ligado() || olhando())) return false;
        texto = String(texto || '').replace(/\$\$\[TOOL[\s\S]*?\$\$/g, '').replace(/[*#`>_]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 180);
        if (auth.local && !window.__LUME_IOS) {
            try { const r = await fetch(API + '/api/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: titulo, body: texto }) }); if (r.ok) return true; } catch (e) { /* tenta pelo navegador */ }
        }
        if ('Notification' in window && Notification.permission === 'granted') { new Notification(titulo, { body: texto, icon: 'icons/lume-mark.png' }); return true; }
        return false;
    }
    // resposta que terminou (em qualquer conversa) e pedido de permissao esperando
    let antes = new Set(), pedindo = false;
    setInterval(() => {
        if (typeof gens !== 'object') return;
        const agora = new Set(Object.keys(gens));
        antes.forEach(id => {
            const chat = chats[id]; if (agora.has(id) || !chat) return;
            const ult = chat.messages[chat.messages.length - 1];
            if (ult && ult.role !== 'user') avisar(T('Resposta pronta: {t}', { t: dispTitle(chat.title) }), ult.content);
        });
        antes = agora;
        const toast = document.querySelector('#toast-container .toast.perm .toast-body');   // so o cartao de permissao (tem botoes Permitir/Negar), nunca os avisos simples
        if (toast && !pedindo) avisar(T('A IA pede permissão'), toast.textContent);
        pedindo = !!toast;
    }, 1000);

    // opcao em Configuracoes > Geral
    const geral = document.getElementById('set-general');
    if (geral) {
        const grupo = document.createElement('div'); grupo.className = 'form-group';
        grupo.innerHTML = '<label></label><label class="toggle-container"><input type="checkbox" id="opt-notify"><div class="toggle-switch"></div> <span></span></label><button type="button" class="btn btn-secondary"></button><span class="hint"></span>';
        const [titulo, , testar, dica] = grupo.children, caixa = grupo.querySelector('input');
        titulo.textContent = T('Notificações'); grupo.querySelector('.toggle-container span').textContent = T('Avisar quando eu não estiver olhando'); testar.textContent = T('Testar notificação');
        dica.textContent = T('Resposta pronta, pedido de permissão e tarefas agendadas.');
        caixa.checked = ligado(); caixa.onchange = () => { config.notify = caixa.checked; saveState(); if (caixa.checked && !auth.local && 'Notification' in window) Notification.requestPermission(); };
        testar.onclick = async () => { if (!auth.local && 'Notification' in window) await Notification.requestPermission(); if (!(await avisar('Lume', T('Notificações funcionando.'), true))) showInfo(T('Este aparelho não deixou mostrar notificações.')); };
        const primeira = geral.querySelector('.section-title'); geral.insertBefore(grupo, primeira);
        setInterval(() => { caixa.checked = ligado(); }, 2000);
    }
    window.lumeNotify = { avisar };
})();
