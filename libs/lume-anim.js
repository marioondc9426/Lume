/* A animacao de "a IA esta trabalhando", uma por tema (desenhos do Lume). Tema Claude: tres pontos que revezam entre quatro jeitos.
   OpenCode: fila de quadradinhos com um brilho que vai e volta. Os outros temas tem cada um o seu. */
(() => {
    const css = document.createElement('style');
    css.textContent = `
        .la { --c: var(--accent); position: relative; display: inline-flex; align-items: center; justify-content: center; flex: none; width: 24px; height: 18px; }
        .msg-status .pulse.la { background: none; border-radius: 0; animation: none; }
        .la i { display: block; flex: none; }
        .la-claude i { position: absolute; width: 5px; height: 5px; border-radius: 50%; background: var(--c); }
        .la-claude i:nth-child(1) { --n: 0; --x: -7px; } .la-claude i:nth-child(2) { --n: 1; --x: 0px; } .la-claude i:nth-child(3) { --n: 2; --x: 7px; }
        .la-opencode { width: auto; height: 14px; gap: 1px; }
        .la-opencode i { width: 7px; height: 8px; background: var(--c); transform: scale(.36); opacity: .55; }
        .la-lume i { width: 14px; height: 14px; border-radius: 50%; background: conic-gradient(#ee5a8a, #b45bd8, #ff9a6b, #ee5a8a); -webkit-mask: radial-gradient(circle, transparent 45%, #000 50%); mask: radial-gradient(circle, transparent 45%, #000 50%); animation: laRoda 1s linear infinite; }
        .la-deepseek { gap: 3px; } .la-deepseek i { width: 5px; height: 5px; border-radius: 50%; animation: laPisca2 1.2s ease-in-out infinite; } .la-deepseek i:nth-child(2) { animation-delay: .2s; } .la-deepseek i:nth-child(3) { animation-delay: .4s; }
        .msg-status .pulse.la-ollama, .la-ollama { width: 62px; height: 30px; gap: 6.5px; border-radius: 15px; background: color-mix(in srgb, var(--text-muted) 16%, transparent); }
        .la-ollama i { width: 6px; height: 6px; border-radius: 50%; background: var(--text-muted); animation: laDigita 1.2s linear infinite; } .la-ollama i:nth-child(2) { animation-delay: -1s; } .la-ollama i:nth-child(3) { animation-delay: -.8s; }
        @keyframes laDigita { 0%, 100% { opacity: .15; } 17% { opacity: .5; } 33% { opacity: 1; } 55% { opacity: .5; } 75% { opacity: .15; } }
        .la-deepseek i { background: #4d6bfe; }
        .la-padrao { gap: 4px; } .la-padrao i { width: 5px; height: 5px; border-radius: 50%; background: var(--c); animation: laSobe 1s ease-in-out infinite; } .la-padrao i:nth-child(2) { animation-delay: .15s; } .la-padrao i:nth-child(3) { animation-delay: .3s; }
        .la-perplexity { width: auto; margin-right: 6px; } .la-perplexity i { font-style: normal; white-space: nowrap; background: linear-gradient(100deg, var(--text-muted) 40%, var(--text-main, #fff) 50%, var(--text-muted) 60%) 0 0 / 250% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: laBrilhoTexto 1.8s linear infinite; }
        @keyframes laBrilhoTexto { from { background-position: 100% 0; } to { background-position: 0% 0; } }
        .la-kimi svg { width: 13px; height: 13px; } .la-kimi circle { fill: color-mix(in srgb, var(--text-muted) 55%, transparent); } .la-kimi path { fill: var(--text-main, #fff); }
        .la-gemini i { position: absolute; width: 4px; height: 4px; border-radius: 50%; background: var(--text-main, #fff); }
        @keyframes laRoda { to { transform: rotate(360deg); } }
        @keyframes laPisca2 { 0%, 100% { opacity: .25; } 40% { opacity: 1; } }

        @keyframes laSobe { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-5px); } }
        body.no-anim .la, body.no-anim .la i { animation: none !important; }
        @media (prefers-reduced-motion: reduce) { .la i { animation: none !important; } }`;
    document.head.appendChild(css);

    const QUANTOS = { claude: 3, opencode: 9, lume: 1, gemini: 3, deepseek: 3, kimi: 1, ollama: 3, perplexity: 1, padrao: 3 };
    const estilo = () => { const t = document.body.dataset.theme || ''; return t.startsWith('claude') ? 'claude' : t in QUANTOS ? t : 'padrao'; };
    const parado = () => document.body.classList.contains('no-anim') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    function montar(p) {
        const e = estilo(); if (p.dataset.la === e) return;
        p.dataset.la = e; p.className = 'pulse la la-' + e; p.textContent = '';
        for (let i = 0; i < QUANTOS[e]; i++) p.appendChild(document.createElement('i'));
        if (e === 'kimi') p.firstChild.innerHTML = '<svg viewBox="-10 -10 20 20" aria-hidden="true"><circle r="10"/><path d=""/></svg>';
        if (e === 'perplexity') p.firstChild.textContent = typeof tr === 'function' ? tr('Em andamento') : 'Em andamento';
    }
    // OpenCode: o brilho atravessa para a direita, volta para a esquerda e descansa 1,5 s antes de repetir
    const PASSO = 70, PAUSA = Math.round(1500 / PASSO), CAUDA = 4;
    function varredura(p, agora) {
        const n = p.children.length, vai = n + CAUDA - 1, k = Math.floor(agora / PASSO) % (2 * vai + PAUSA);
        const ida = k < vai, cabeca = ida ? k : n - 1 - (k - vai);
        [...p.children].forEach((q, i) => {
            const atras = ida ? cabeca - i : i - cabeca, aceso = k < 2 * vai && atras >= 0 && atras < CAUDA;
            q.style.transform = aceso ? 'none' : 'scale(.36)'; q.style.opacity = aceso ? String(1 - atras * .24) : '.55';
        });
    }
    // Claude: cada jeito diz onde cada ponto esta (x, y, tamanho, opacidade); a troca mistura os dois aos poucos
    const TAU = Math.PI * 2, onda = a => (1 - Math.cos(a * TAU)) / 2, suave = x => x * x * (3 - 2 * x);
    const JEITOS = [
        (i, s) => { const a = onda(s / 1.6); return [(i - 1) * 7 * a, 0, i === 1 ? 1.45 - .65 * a : .5 + .5 * a, 1]; },                          // abre
        (i, s) => { const a = onda(s / 1.1 - i * .17); return [(i - 1) * 7, 3 - 7 * a, .85 + .25 * a, 1]; },                                     // onda
        (i, s) => { const ang = s / 1.5 * TAU + i * TAU / 3, r = 2 + 4.5 * onda(s / 1.5); return [Math.sin(ang) * r, -Math.cos(ang) * r, 1.25 - .35 * onda(s / 1.5), 1]; },   // gira e junta
        (i, s) => { const a = onda(s / 1.2 - i / 3); return [(i - 1) * 7, 0, .45 + .85 * a, .4 + .6 * a]; }];                                    // pulsa
    const CADA = 2.8, TROCA = .9;
    function claude(p, agora) {
        const s = agora / 1000, n = Math.floor(s / CADA), resto = s - n * CADA, m = resto > CADA - TROCA ? suave((resto - (CADA - TROCA)) / TROCA) : 0;
        [...p.children].forEach((q, i) => {
            const a = JEITOS[n % 4](i, s), b = JEITOS[(n + 1) % 4](i, s), [x, y, t, o] = a.map((v, k) => v + (b[k] - v) * m);
            q.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${t.toFixed(3)})`; q.style.opacity = o.toFixed(3);
        });
    }
    // Kimi: uma luazinha passando pelas fases (a parte clara cresce pela esquerda e some pela direita)
    const LUA = 1200;
    function lua(p, agora) {
        const f = 1 - (agora / LUA) % 1, rx = Math.abs(Math.cos(f * TAU) * 10).toFixed(2), caminho = p.querySelector('path');
        if (caminho) caminho.setAttribute('d', f < .5 ? `M0-10A10 10 0 0 1 0 10A${rx} 10 0 0 ${f < .25 ? 0 : 1} 0-10Z` : `M0-10A10 10 0 0 0 0 10A${rx} 10 0 0 ${f < .75 ? 0 : 1} 0-10Z`);
    }
    // Gemini: numeros medidos rastreando os pontos num video do dono (ciclo de 10 s). Onda em linha (periodo 1,205 s, altura 4,55, 57 graus
    // de atraso entre pontos) ate 4,55 s; vira triangulo ate 5,02 s; o raio vai de 3,2 a 8,4 a cada 0,59 s e a inclinacao alterna 74/106 graus
    function gemini(p, agora) {
        const s = (agora / 1000) % 10, faixa = (a, b, v) => suave(Math.min(1, Math.max(0, (v - a) / (b - a))));
        const m = s < 1 ? 1 - faixa(.02, .22, s) : faixa(4.55, 5.02, s), u = s < 1 ? s + 10 : s;   // m: 0 = onda, 1 = triangulo
        const bico = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e), x2 = Math.PI * (u - 5.429) / .5914;
        const raio = 5.78 + 2.6 * Math.cos(2 * x2), giro = 89.84 - 15.87 * bico(Math.cos(x2), .79) - (1 - m) * 120;
        [...p.children].forEach((q, i) => {
            const ox = (i - 1) * 5.67, oy = 4.55 * Math.cos(TAU * s / 1.205 + (93 - 57 * i) * Math.PI / 180), ang = (giro + i * 120) * Math.PI / 180;
            const x = ox + (Math.cos(ang) * raio - ox) * m, y = oy + (Math.sin(ang) * raio - oy) * m;
            q.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
        });
    }
    function quadro() {
        const todos = document.querySelectorAll('.msg-status .pulse'), agora = performance.now();
        todos.forEach(p => {
            montar(p);
            const e = p.dataset.la;
            if (e === 'kimi') lua(p, parado() ? LUA / 4 : agora);
            if (e === 'gemini') gemini(p, parado() ? 0 : agora);
            if (e === 'claude') claude(p, parado() ? 0 : agora); else if (e === 'opencode' && !parado()) varredura(p, agora);
        });
        // a cada quadro da tela enquanto ha algo para animar; parado, so confere de vez em quando
        if (todos.length && !parado()) {   // sem quadro da tela (janela escondida) o relogio assume, para a troca de tema nao ficar parada
            let foi = false; const proximo = () => { if (!foi) { foi = true; quadro(); } };
            requestAnimationFrame(proximo); setTimeout(proximo, 250);
        } else setTimeout(quadro, 150);
    }
    quadro();
    window.lumeAnim = { montar, claude, varredura, lua, gemini };
})();
