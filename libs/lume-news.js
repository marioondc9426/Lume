/* A noticia mais recente do Pollinations na barra de cima. A setinha para cima esconde (ate sair uma noticia nova). */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const css = el('style');
    css.textContent = `
        #pn { position: fixed; top: 5px; left: 50%; transform: translateX(-50%); z-index: 8000; display: flex; align-items: center; gap: 8px; width: max-content; max-width: min(680px, calc(100vw - 620px)); min-width: 260px; height: 28px; padding: 0 4px 0 12px; box-sizing: border-box; border-radius: 999px; background: var(--bg-input); border: 1px solid var(--border-color); color: var(--text-main); font-size: .78em; animation: pnDesce .28s ease; }
        #pn b { flex: none; font-weight: 600; color: var(--accent); } #pn a { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: inherit; text-decoration: none; cursor: pointer; } #pn a:hover { text-decoration: underline; }
        #pn button, #pn-volta { margin: 0; border: 0; border-radius: 999px; background: none; color: var(--text-muted); cursor: pointer; font: inherit; line-height: 1; } #pn button { flex: none; width: 22px; height: 22px; } #pn button:hover, #pn-volta:hover { background: var(--hover, rgba(128,128,128,.2)); color: var(--text-main); }
        #pn-volta { position: fixed; top: 0; left: 50%; transform: translateX(-50%); z-index: 8000; width: 34px; height: 13px; font-size: 9px; opacity: .6; }
        @keyframes pnDesce { from { opacity: 0; transform: translate(-50%, -120%); } } body.no-anim #pn { animation: none; }
        @media (prefers-reduced-motion: reduce) { #pn { animation: none; } }
        @media (max-width: 900px) { #pn, #pn-volta { display: none; } }`;
    document.head.appendChild(css);
    let noticia = null;
    function pintar() {
        document.querySelectorAll('#pn, #pn-volta').forEach(x => x.remove());
        if (!noticia || typeof config !== 'object') return;
        const id = noticia.date + '|' + noticia.title;
        if (config.newsHidden === id) {
            const v = el('button', '', '▼'); v.id = 'pn-volta'; v.type = 'button'; v.title = T('Mostrar a notícia do Pollinations'); v.onclick = () => { delete config.newsHidden; saveState(); pintar(); }; document.body.appendChild(v); return;
        }
        const barra = el('div'); barra.id = 'pn';
        const link = el('a', '', noticia.title + (noticia.text ? ' · ' + noticia.text : '')); link.title = noticia.date + ' · ' + noticia.title + '\n' + noticia.text;
        if (noticia.url) { link.tabIndex = 0; link.onclick = () => openExternal(noticia.url); link.onkeydown = e => { if (e.key === 'Enter') openExternal(noticia.url); }; }
        const some = el('button', '', '▲'); some.type = 'button'; some.title = T('Esconder'); some.setAttribute('aria-label', some.title); some.onclick = () => { config.newsHidden = id; saveState(); pintar(); };
        barra.append(el('b', '', 'Pollinations'), link, some); document.body.appendChild(barra);
    }
    async function buscar() {
        if (typeof initDone !== 'undefined' && !initDone) return void setTimeout(buscar, 1000);
        try { const d = await (await fetch(API + '/api/pol_news')).json(); if (d && d.title) { noticia = d; pintar(); } } catch (e) { /* sem internet: sem barra */ }
    }
    setTimeout(buscar, 2500); setInterval(buscar, 30 * 60 * 1000);
})();
