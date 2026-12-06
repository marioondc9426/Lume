/* Janelas arrastáveis: segure na parte de cima de qualquer janela do Lume (Configurações, Memória, painéis, diálogos) e arraste.
   Clique duas vezes no mesmo lugar para voltar ao centro. Não mexe em celular (tela estreita). */
(() => {
    const CARTAS = '.modal-content, .lu-card, .lc-caixa', INTERATIVO = 'button, input, select, textarea, a, label, summary, [contenteditable], .xterm, canvas, .ms, .mo-list';
    const st = document.createElement('style');
    st.textContent = '.modal-content > h2, .lu-head, .lc-caixa > h3, .lc-cab { cursor: grab; } body.arrastando, body.arrastando * { cursor: grabbing !important; user-select: none !important; }';
    document.head.appendChild(st);
    let arr = null;
    const posicao = c => { const [x, y] = (c.style.translate || '0px 0px').split(' ').map(parseFloat); return [x || 0, y || 0]; };
    document.addEventListener('pointerdown', e => {
        if (e.button !== 0 || innerWidth < 760) return;
        const c = e.target.closest(CARTAS); if (!c || e.target.closest(INTERATIVO)) return;
        const r = c.getBoundingClientRect(); if (e.clientY - r.top > 64) return;   // so a faixa de cima
        const [x0, y0] = posicao(c); arr = { c, px: e.clientX, py: e.clientY, x0, y0, r }; document.body.classList.add('arrastando');
    }, true);
    document.addEventListener('pointermove', e => {
        if (!arr) return;
        let dx = e.clientX - arr.px, dy = e.clientY - arr.py;
        const r = arr.r, minX = 40 - (r.left + r.width), maxX = innerWidth - 40 - r.left, minY = -r.top, maxY = innerHeight - 40 - r.top;   // a faixa de cima nunca sai da tela
        dx = Math.max(minX, Math.min(maxX, dx)); dy = Math.max(minY, Math.min(maxY, dy));
        arr.c.style.translate = (arr.x0 + dx) + 'px ' + (arr.y0 + dy) + 'px';
    });
    const solta = () => { if (arr) { arr = null; document.body.classList.remove('arrastando'); } };
    document.addEventListener('pointerup', solta); document.addEventListener('pointercancel', solta); addEventListener('blur', solta);
    document.addEventListener('dblclick', e => { const c = e.target.closest(CARTAS); if (c && !e.target.closest(INTERATIVO) && e.clientY - c.getBoundingClientRect().top <= 64) c.style.translate = ''; });
})();
