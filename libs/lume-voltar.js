/* Voltar de onde parou: quando a interface recarrega (arquivo do programa mudou, Lume reiniciou), reabre a conversa, a janela de
   Configurações na mesma seção (com a rolagem), a Memória e o rascunho que estava sendo escrito. */
(() => {
    const KEY = 'lume_voltar', VALE_MS = 120000, g = f => { try { return f(); } catch (e) { return undefined; } };
    const aberto = id => { const m = document.getElementById(id); return !!m && m.style.display === 'flex' && !m.classList.contains('closing'); };
    let restaurando = false;   // enquanto reabre as coisas, nao sobrescreve o retrato guardado
    function foto() {
        if (restaurando) return;
        const s = {
            t: Date.now(), chat: g(() => currentChatId), aba: g(() => currentTab),
            config: aberto('settings-modal'), secao: g(() => setActive), rolagem: g(() => document.getElementById('set-general').scrollTop) || 0,
            memoria: aberto('memory-modal'),
            rascunho: g(() => document.getElementById('prompt').value) || '',
        };
        try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* sem armazenamento */ }
    }
    setInterval(foto, 1500); addEventListener('pagehide', foto); addEventListener('beforeunload', foto);

    let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (!s || Date.now() - s.t > VALE_MS || !(s.config || s.memoria || s.rascunho || s.chat)) return;
    const pronto = () => typeof chats === 'object' && Object.keys(chats).length && typeof openSettings === 'function' && typeof showSettingsSection === 'function';
    let tentativas = 0; restaurando = true;
    const espera = setInterval(async () => {
        if (!pronto() && ++tentativas < 80) return;
        clearInterval(espera); if (tentativas >= 80) { restaurando = false; return; }
        try {
            if (s.chat && chats[s.chat] && currentChatId !== s.chat) loadChat(s.chat);
            const p = document.getElementById('prompt'); if (s.rascunho && p && !p.value) { p.value = s.rascunho; p.dispatchEvent(new Event('input', { bubbles: true })); }
            if (s.config) { await openSettings(); if (s.secao) showSettingsSection(s.secao); setTimeout(() => { const gen = document.getElementById('set-general'); if (gen) gen.scrollTop = s.rolagem; }, 450); }
            if (s.memoria && typeof openMemory === 'function') openMemory();
        } catch (e) { console.warn('voltar de onde parou:', e); }
        setTimeout(() => { restaurando = false; }, 1500);
    }, 250);
})();
