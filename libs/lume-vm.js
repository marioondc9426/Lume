/* Maquinas virtuais: lista com estado, iniciar (abre o terminal), pausar, desligar, forcar, opcoes e criar (QEMU). /vm */
(() => {
    const T = (s, v) => (typeof tr === 'function' ? tr(s, v) : s);
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const css = el('style');
    css.textContent = `.vm-card { padding: 14px 16px; margin-bottom: 10px; border: 1px solid var(--border-color); border-radius: 14px; } .vm-cab { display: flex; gap: 10px; align-items: center; } .vm-cab b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .vm-estado { display: inline-flex; align-items: center; gap: 6px; font-size: .8em; color: var(--text-muted); } .vm-estado::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: #777; } .vm-estado.rodando::before { background: #3fb950; box-shadow: 0 0 0 3px rgba(63,185,80,.2); } .vm-estado.pausada::before { background: #d9a520; }
        .vm-botoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; } .vm-botoes button { margin: 0; padding: 5px 12px; } .vm-campo { display: block; margin: 0 0 10px; font-size: .86em; } .vm-campo input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; } .vm-grade { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }`;
    document.head.appendChild(css);
    const pede = async corpo => { try { return await (await fetch(API + '/api/vm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json(); } catch (e) { return { error: 'Servidor não respondeu.' }; } };
    const botao = (texto, cls, fn) => { const b = el('button', 'btn ' + (cls || 'btn-secondary'), T(texto)); b.type = 'button'; b.onclick = fn; return b; };
    const campo = (pai, rotulo, valor, tipo, dica) => { const l = el('label', 'vm-campo', T(rotulo)), i = el('input'); i.type = tipo || 'text'; i.value = valor ?? ''; if (dica) i.placeholder = T(dica); l.appendChild(i); pai.appendChild(l); return i; };

    function abrir() {
        if (window.lumePago && !lumePago.pode('painel')) return;
        if (!auth.local || window.__LUME_IOS) { showInfo('Isso só funciona no próprio PC.'); return; }
        let timer = null, form = false, ocupada = false;
        const w = LumeUI.modal({ title: T('Máquinas virtuais'), width: 720, sticky: true, onClose: () => clearInterval(timer) });
        const topo = el('div', 'vm-botoes'), area = el('div'), lista = el('div'); w.body.append(topo, area, lista);
        const avisa = r => { if (r.error) showInfo(r.error, 10000); else if (r.terminal === false) showInfo(T('Sem terminal gráfico aqui. Rode: {c}', { c: r.script }), 15000); };
        async function fazer(vm, acao, b) { b.disabled = true; ocupada = true; avisa(await pede({ action: acao, id: vm.id })); ocupada = false; atualizar(); }
        function opcoes(vm) {
            form = true; area.textContent = ''; const c = el('div', 'vm-card'); c.appendChild(el('b', '', T('Opções de {n}', { n: vm.name })));
            const user = campo(c, 'Usuário (para o ssh)', vm.user), cmd = campo(c, 'Comando para entrar (opcional, substitui o ssh)', vm.command, 'text', 'ssh eu@192.168.0.10');
            const l = el('div', 'vm-botoes'); l.append(botao('Salvar', 'btn-primary', async () => { const r = await pede({ action: 'configure', id: vm.id, user: user.value, command: cmd.value }); avisa(r); if (!r.error) fechaForm(); }), botao('Cancelar', '', fechaForm));
            if (vm.kind === 'qemu') l.append(botao('Tirar o disco de instalação', '', async () => { avisa(await pede({ action: 'configure', id: vm.id, user: user.value, command: cmd.value, eject: true })); fechaForm(); }), botao('Remover da lista', '', async e => { if (!e.target.dataset.certeza) { e.target.dataset.certeza = '1'; e.target.textContent = T('Clique de novo para remover'); return; } const r = await pede({ action: 'remove', id: vm.id }); avisa(r); if (!r.error) { showInfo(T('Removida. O disco continua em {d}', { d: r.disk }), 10000); fechaForm(); } }));
            c.appendChild(l); area.appendChild(c); user.focus();
        }
        const fechaForm = () => { form = false; area.textContent = ''; atualizar(); };
        function criar() {
            form = true; area.textContent = ''; const c = el('div', 'vm-card'); c.appendChild(el('b', '', T('Nova VM (QEMU)')));
            const nome = campo(c, 'Nome', '', 'text', 'debian'), g = el('div', 'vm-grade'); c.appendChild(g);
            const mem = campo(g, 'Memória (MB)', 4096, 'number'), cpu = campo(g, 'Processadores', 2, 'number'), disco = campo(g, 'Disco (GB)', 30, 'number');
            const iso = campo(c, 'Caminho do .iso para instalar (opcional)', '', 'text', 'C:\\ISOs\\debian.iso'), user = campo(c, 'Usuário (para o ssh)', '');
            c.appendChild(el('span', 'hint', T('Para entrar por ssh, instale o servidor SSH dentro da VM.')));
            const l = el('div', 'vm-botoes'), ok = botao('Criar', 'btn-primary', async () => { ok.disabled = true; const r = await pede({ action: 'create', name: nome.value, memory: mem.value, cpus: cpu.value, disk: disco.value, iso: iso.value, user: user.value }); ok.disabled = false; avisa(r); if (!r.error) fechaForm(); });
            l.append(ok, botao('Cancelar', '', fechaForm)); c.appendChild(l); area.appendChild(c); nome.focus();
        }
        async function atualizar() {
            if (ocupada) return;
            const r = await pede({ action: 'list' });
            lista.textContent = ''; topo.textContent = '';
            if (r.error && !r.vms) { lista.appendChild(el('p', 'hint', r.error)); return; }
            if (r.qemu && !form) topo.appendChild(botao('Nova VM', 'btn-primary', criar));
            if (r.error) lista.appendChild(el('p', 'hint', r.error));
            if (!r.vms.length) lista.appendChild(el('p', 'hint', T(r.qemu || r.vmware ? 'Nenhuma VM ainda.' : 'Instale o QEMU ou o VMware Workstation para usar esta tela.')));
            r.vms.forEach(vm => {
                const c = el('div', 'vm-card'), cab = el('div', 'vm-cab'), l = el('div', 'vm-botoes');
                cab.append(el('b', '', vm.name), el('small', 'hint', vm.kind === 'vmware' ? 'VMware' : 'QEMU · ' + vm.memory + ' MB · ssh ' + vm.ssh), el('span', 'vm-estado ' + vm.state, T(vm.state)));
                const acao = (nome, a, cls) => l.appendChild(botao(nome, cls, e => fazer(vm, a, e.currentTarget)));
                if (vm.state === 'desligada') { acao('Iniciar', 'start', 'btn-primary'); if (vm.kind === 'vmware') acao('Retomar', 'resume'); }
                else {
                    if (vm.state === 'pausada') acao('Retomar', 'resume', 'btn-primary'); else { acao('Entrar', 'enter', 'btn-primary'); acao('Pausar', 'pause'); if (vm.kind === 'vmware') acao('Retomar', 'resume'); }
                    acao('Desligar', 'shutdown');
                    l.appendChild(botao('Matar', '', e => { const b = e.currentTarget; if (!b.dataset.certeza) { b.dataset.certeza = '1'; b.textContent = T('Clique de novo para matar'); ocupada = true; setTimeout(() => { ocupada = false; }, 4000); return; } ocupada = false; fazer(vm, 'kill', b); }));
                }
                l.appendChild(botao('Opções', '', () => opcoes(vm))); c.append(cab, l); lista.appendChild(c);
            });
        }
        lista.textContent = T('Procurando...'); atualizar(); timer = setInterval(() => { if (!form) atualizar(); }, 4000);
    }
    window.lumeVm = { abrir };
    const enviar = window.sendMessage;
    if (enviar) window.sendMessage = function () { const p = document.getElementById('prompt'); if (p && p.value.trim() === '/vm') { p.value = ''; abrir(); return; } return enviar.apply(this, arguments); };
})();
