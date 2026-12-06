/* Painel "Servidores MCP" (Configuracoes > Code): o dono cola a configuracao no formato do Claude Desktop ({"mcpServers": {...}}),
   o Lume liga cada servidor e mostra se conectou e quantas ferramentas ele tem. A IA do modo Code usa essas ferramentas (sempre pedindo permissao). Usa LumeUI (libs/lume-ui.js). */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const EX = '{\n  "mcpServers": {\n    "filesystem": {\n      "command": "npx",\n      "args": ["-y", "@modelcontextprotocol/server-filesystem", "C:\\\\Users\\\\voce\\\\Documents"]\n    },\n    "exa": { "url": "https://mcp.exa.ai/mcp" }\n  }\n}';
    const STATE = { ready: ['✅', '#3fb950'], starting: ['⏳', '#f0b429'], error: ['⛔', '#e5484d'], off: ['⚪', '#8b949e'] };

    async function api(path, body) {
        const r = await fetch(API + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
        const d = await r.json().catch(() => ({})); if (!r.ok && !d.error) d.error = 'HTTP ' + r.status; return d;
    }

    function open() {
        const w = LumeUI.modal({ title: 'Servidores MCP', width: 640 }), el = LumeUI.el;
        const hint = el('div', 'lu-hint', T('MCP liga ferramentas externas à IA do modo Code (arquivos, GitHub, bancos de dados...). Cole aqui a configuração no formato do Claude Desktop. Servidor com "command" é um programa que roda no seu PC; com "url" é um servidor na internet (se pedir login, o navegador abre ao salvar). Só ligue os que você confia. A IA sempre pede permissão antes de usar uma ferramenta (vale 10 minutos por servidor).'));
        const autoRow = LumeUI.toggle(w.body, 'Aceitar sozinho as ferramentas MCP (sem perguntar)', false, async on => {
            const d = await api('/api/mcp_auto', { on }); if (d.error) { msg.textContent = d.error; msg.style.color = '#e5484d'; return; }
            msg.textContent = on ? T('Ligado: a IA usa as ferramentas MCP sem pedir permissão. Só deixe assim com servidores que você confia.') : T('Desligado: a IA pede permissão antes de usar uma ferramenta MCP.'); msg.style.color = on ? '#f0b429' : '';
        });
        const box = el('textarea'); box.rows = 11; box.spellcheck = false; box.placeholder = EX;
        box.style.cssText = 'width:100%;box-sizing:border-box;font-family:Consolas,monospace;font-size:.82em;resize:vertical;border-radius:10px;padding:10px;background:var(--bg-input,rgba(128,128,128,.12));color:var(--text-main);border:1px solid var(--border-color)';
        const list = el('div'); list.style.cssText = 'display:flex;flex-direction:column;gap:6px';
        const msg = el('div', 'lu-hint');
        const built = el('div'); built.style.cssText = 'padding:8px 10px;border-radius:10px;background:rgba(128,128,128,.10);font-size:.86em'; built.innerHTML = '<div><span>🎨</span> <b></b> <span style="opacity:.6"></span></div><div class="lu-hint"></div>';
        built.querySelector('b').textContent = T('Imagens (embutido)'); built.querySelector('span:last-child').textContent = T('sempre ligado · 3 ferramentas'); built.lastChild.textContent = T('generate_image, edit_image e upscale_image. Já vem no Lume, não precisa configurar: toda vez que a IA pedir uma imagem, o Lume pergunta qual modelo usar (todos os modelos de imagem, com preço e descrição). Liga e desliga em Configurações > Chat > Imagens.'); built.firstChild.style.color = '#3fb950'; built.querySelector('b').style.color = 'var(--text-main)';
        const polli = el('div'); polli.style.cssText = 'display:flex;flex-direction:column;gap:6px';
        const todos = el('button', 'lu-btn', ''); todos.type = 'button';
        const ligar = async ids => {
            msg.textContent = T('Conectando...'); msg.style.color = '';
            const d = await api('/api/mcp_polli', { ids });
            if (d.error) { msg.textContent = d.error; msg.style.color = '#e5484d'; return; }
            msg.textContent = ''; drawPolli(d.polli);
        };
        const drawPolli = items => {
            polli.innerHTML = ''; if (!items) return;
            const on = items.filter(i => i.on).map(i => i.id), all = on.length === items.length;
            polli.append(el('b', '', T('MCP do Pollinations')), el('div', 'lu-hint', T('Usam a sua chave do Pollinations. Os marcados como pago gastam pollen quando a IA usa.')), todos);
            todos.textContent = T(all ? 'Desligar todos' : 'Ligar todos'); todos.onclick = () => ligar(all ? [] : items.map(i => i.id));
            items.forEach(i => {
                const row = el('label'); row.style.cssText = 'display:flex;gap:8px;align-items:flex-start;font-size:.86em;cursor:pointer';
                const ck = el('input'); ck.type = 'checkbox'; ck.checked = i.on; ck.onchange = () => ligar(ck.checked ? on.concat(i.id) : on.filter(x => x !== i.id));
                const state = !i.on ? '' : i.state === 'ready' ? ' · ' + T('{n} ferramentas', { n: i.tools.length }) : i.state === 'error' ? ' · ' + i.error : ' · ' + T('conectando...');
                row.append(ck, el('span', '', i.name + ' (' + T(i.paid ? 'pago' : 'grátis') + '): ' + T(i.desc) + state)); polli.appendChild(row);
            });
        };
        w.body.append(hint, polli, box, msg, built, list);
        const draw = status => {
            list.innerHTML = '';
            (status || []).forEach(s => {
                const [ic, col] = STATE[s.state] || STATE.off, row = el('div'); row.style.cssText = 'padding:8px 10px;border-radius:10px;background:rgba(128,128,128,.10);font-size:.86em';
                const head = el('div'); head.innerHTML = '<span>' + ic + '</span> <b></b> <span style="opacity:.6"></span>'; head.querySelector('b').textContent = s.name;
                head.lastChild.textContent = s.state === 'ready' ? T('{n} ferramentas', { n: s.tools.length }) : s.state === 'starting' ? T('conectando...') : s.state === 'off' ? T('desligado') : T('erro');
                head.style.color = col; head.querySelector('b').style.color = 'var(--text-main)'; row.appendChild(head);
                const sub = el('div', 'lu-hint', s.state === 'error' ? s.error : s.state === 'ready' ? s.tools.slice(0, 12).join(', ') + (s.tools.length > 12 ? '…' : '') : s.command); sub.style.wordBreak = 'break-word'; row.appendChild(sub); list.appendChild(row);
            });
            if (!(status || []).length) list.appendChild(el('div', 'lu-hint', T('Nenhum servidor configurado.')));
        };
        const load = async () => { const d = await api('/api/mcp'); if (d.error) { msg.textContent = T('Só no PC do dono.'); return; } const ck = w.body.querySelector('.lu-tog input'); if (ck) ck.checked = !!d.auto; box.value = (d.status || []).length ? d.json : ''; draw(d.status); drawPolli(d.polli); };
        const save = async restart => {
            msg.textContent = T('Conectando... (a primeira vez pode baixar o servidor, isso demora)'); msg.style.color = '';
            const d = await api('/api/mcp_save', { json: box.value.trim() || '{}', restart: !!restart });
            if (d.error) { msg.textContent = d.error; msg.style.color = '#e5484d'; return; }
            box.value = (d.status || []).length ? d.json : ''; draw(d.status); const ok = (d.status || []).filter(s => s.state === 'ready').length;
            msg.textContent = T('Salvo. {n} servidor(es) conectado(s).', { n: ok }); msg.style.color = '';
        };
        LumeUI.button(w.foot, 'Reiniciar todos', () => save(true));
        LumeUI.button(w.foot, 'Salvar e conectar', () => save(false), 'primary');
        load();
    }
    window.lumeMcp = { open };
})();
