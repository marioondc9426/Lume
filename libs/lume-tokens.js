/* Contador de tokens na barra lateral: entrada nova, relida do cache, gravada no cache e saida da conversa aberta,
   ao vivo enquanto a IA responde. Os numeros certos sao os que o provedor manda no fim; antes disso e estimativa (≈). */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const css = document.createElement('style');
    css.textContent = `
        #lt { flex: none; width: 100%; box-sizing: border-box; margin: auto 0 0; padding: 8px 6px 4px; border-top: 1px solid var(--border-color); font-size: .74em; color: var(--text-muted); }
        #lt > button { display: flex; width: 100%; justify-content: space-between; gap: 8px; margin: 0; padding: 2px 4px; background: none; border: 0; color: inherit; font: inherit; cursor: pointer; }
        #lt > button:hover { color: var(--text-main); }
        #lt dl { display: grid; grid-template-columns: 1fr auto; gap: 3px 10px; margin: 6px 4px 2px; } #lt dt, #lt dd { margin: 0; } #lt dd { text-align: right; color: var(--text-main); font-variant-numeric: tabular-nums; }
        #lt p { margin: 6px 4px 0; line-height: 1.4; } #lt.fechado dl, #lt.fechado p { display: none; }
        #lt.vivo > button b::before { content: ''; display: inline-block; width: 6px; height: 6px; margin-right: 6px; border-radius: 50%; background: var(--accent); animation: ltPisca 1s ease-in-out infinite; }
        @keyframes ltPisca { 50% { opacity: .25; } } body.no-anim #lt b::before { animation: none; }
        @media (prefers-reduced-motion: reduce) { #lt b::before { animation: none !important; } }`;
    document.head.appendChild(css);

    const vivos = {};   // chatId -> { entrada, saida, base } da resposta em andamento
    const partes = s => { const total = +s.prompt_tokens || 0, r = Math.min(total, +s.cached || 0), w = Math.min(total - r, +s.cache_write || 0); return { i: total - r - w, r, w, o: +s.tokens || 0 }; };
    // pollen de uma resposta (precos por milhao); cache sem preco proprio custa o mesmo que a entrada
    function custo(m, s) {
        if (!m || !m.pol || m.free) return 0;
        const p = partes(s);
        return (p.i * (m.priceIn || 0) + p.r * (m.priceCache || m.priceIn || 0) + p.w * (m.priceCacheWrite || m.priceIn || 0) + p.o * (m.priceOut || 0)) / 1e6;
    }
    const curto = n => (n >= 1e6 ? (n / 1e6).toFixed(2) + ' M' : n >= 1e4 ? (n / 1e3).toFixed(1) + ' k' : Math.round(n).toLocaleString());
    const num = n => (+n.toFixed(6)).toString();

    const caixa = el('div', 'fechado'); caixa.id = 'lt';
    const topo = el('button'); topo.type = 'button'; const titulo = el('b', '', T('Tokens')), soma = el('span'); topo.append(titulo, soma);
    const lista = el('dl'), nota = el('p');
    const linha = nome => { const v = el('dd', '', '0'); lista.append(el('dt', '', T(nome)), v); return v; };
    const campos = { i: linha('Entrada'), r: linha('Relido do cache'), w: linha('Gravado no cache'), o: linha('Saída'), p: linha('Gasto (pollen)') };
    caixa.append(topo, lista, nota);
    topo.onclick = () => { caixa.classList.toggle('fechado'); config.tokBox = !caixa.classList.contains('fechado'); saveState(); pintar(); };

    function pintar() {
        if (typeof chats !== 'object') return;
        caixa.classList.toggle('fechado', config.tokBox === false);
        const t = (chats[currentChatId] || {}).tok || {}, v = vivos[currentChatId];
        const i = (t.i || 0) + (v ? v.entrada : 0), o = (t.o || 0) + (v ? v.saida : 0), r = t.r || 0, w = t.w || 0, aprox = v && (v.entrada || v.saida) ? '≈ ' : '';
        const por = (no, txt) => { if (no.textContent !== txt) no.textContent = txt; };
        por(campos.i, (v && v.entrada ? '≈ ' : '') + curto(i)); por(campos.r, curto(r)); por(campos.w, curto(w)); por(campos.o, (v && v.saida ? '≈ ' : '') + curto(o)); por(campos.p, num(t.p || 0));
        por(soma, aprox + curto(i + r + w + o));
        const m = modelById(selectedModel);
        por(nota, !m || !m.pol ? '' : m.priceCache ? T('Preço por 1M: entrada {i} · cache lido {r} · {w}saída {o} pollen', { i: num(m.priceIn || 0), r: num(m.priceCache), w: m.priceCacheWrite ? T('cache gravado {w} · ', { w: num(m.priceCacheWrite) }) : '', o: num(m.priceOut || 0) }) : T('Este modelo não anuncia cache.'));
        caixa.classList.toggle('vivo', !!v);
    }
    let pedido = null;
    const logo = () => { if (!pedido) pedido = setTimeout(() => { pedido = null; pintar(); }, 120); };

    window.lumeTokens = {
        custo, pintar,
        inicio(id, entrada) { vivos[id] = { entrada: Math.max(0, entrada | 0), saida: 0, base: 0 }; logo(); },
        parcial(id, estimado) { const v = vivos[id]; if (v) { v.saida = Math.max(0, estimado - v.base); v.ultimo = estimado; logo(); } },
        real(id, modelo, s) {
            const chat = chats[id]; if (!chat) return;
            const p = partes(s), t = chat.tok || (chat.tok = { i: 0, r: 0, w: 0, o: 0, p: 0 });
            t.i += p.i; t.r += p.r; t.w += p.w; t.o += p.o; t.p = +(t.p + custo(modelo, s)).toFixed(8);
            const v = vivos[id]; if (v) { v.entrada = 0; v.saida = 0; v.base = v.ultimo || 0; }
            logo();
        },
        fim(id) { delete vivos[id]; logo(); },
    };
    const lado = document.getElementById('sidebar');
    if (lado) { const conta = document.getElementById('cl-conta'); lado.insertBefore(caixa, conta && conta.parentNode === lado ? conta : null); }
    setInterval(pintar, 1500);   // trocou de conversa ou de modelo
})();
