/* Lume no Android (Capacitor): liga a pagina aos recursos nativos. So entra no build --android (ios/build_www.py).
   Fora do app (navegador) nao faz nada. Plugins usados: App (botao voltar), Filesystem + Share (salvar arquivo), Haptics (toque). */
(() => {
'use strict';
const C = window.Capacitor;
if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
const P = C.Plugins || {};
window.__LUME_CAP = true;

// "Salvar como": grava o arquivo no cache do app e abre a folha de compartilhar do Android (Drive, Arquivos, e-mail...)
window.LumeAndroid = {
    share(name, text) {
        (async () => {
            try {
                const safe = String(name || 'lume.json').replace(/[\\/:*?"<>|]/g, '_');
                const f = await P.Filesystem.writeFile({ path: safe, data: String(text), directory: 'CACHE', encoding: 'utf8' });
                await P.Share.share({ title: safe, url: f.uri, dialogTitle: 'Salvar arquivo' });
            } catch (e) { if (!/cancel/i.test(String(e && e.message))) alert('Não consegui salvar o arquivo: ' + (e && e.message || e)); }
        })();
    },
    shareData(name, dataUrl) {   // imagem (data URL) -> arquivo no cache -> folha de compartilhar (Fotos, Drive...)
        (async () => {
            try {
                const safe = String(name || 'lume.jpg').replace(/[\/:*?"<>|]/g, '_');
                const f = await P.Filesystem.writeFile({ path: safe, data: String(dataUrl).split(',')[1] || '', directory: 'CACHE' });
                await P.Share.share({ title: safe, url: f.uri, dialogTitle: 'Salvar imagem' });
            } catch (e) { if (!/cancel/i.test(String(e && e.message))) alert('Não consegui salvar a imagem: ' + (e && e.message || e)); }
        })();
    },
    tap() { try { P.Haptics.impact({ style: 'LIGHT' }); } catch (e) { /* sem vibracao */ } },
};

// botao voltar do Android: fecha a camada que estiver aberta (configuracoes, janelas, menu lateral); sem nada aberto, esconde o app
if (P.App && P.App.addListener) P.App.addListener('backButton', () => {
    const shown = el => el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
    const st = document.getElementById('settings-modal');
    if (shown(st)) { if (st.dataset.mview === 'detail' && typeof settingsBack === 'function') settingsBack(); else if (typeof closeSettings === 'function') closeSettings(); return; }
    const ov = [...document.querySelectorAll('.lu-ov, [id$="-modal"], #dialog-overlay')].filter(shown).pop();
    if (ov) { const x = ov.querySelector('.close-btn, .lu-x, [data-close]'); if (x) { x.click(); return; } ov.style.display = 'none'; return; }
    if (document.body.classList.contains('drawer-open')) { document.body.classList.remove('drawer-open'); return; }
    P.App.minimizeApp();
});
})();
