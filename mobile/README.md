# Lume no Android (Capacitor)

É o mesmo `index.html` do PC e do iPhone dentro de um WebView, agora com o [Capacitor](https://capacitorjs.com): uma ponte pronta para recursos nativos do Android. As chamadas `/api/...` não vão para um servidor: o `ios/lume-backend.js` (o mesmo do iPhone) responde dentro da própria página. Conversas, chaves e temas ficam no aparelho.

- **Nativo hoje:** botão voltar (fecha configurações/janelas/menu, depois esconde o app), salvar/compartilhar arquivo (Drive, Arquivos), toque (haptics), teclado, barra de status, microfone e envio de arquivos. O código da ponte está em `ios/android-native.js`.
- **Modelos:** nuvem (Pollinations, OpenRouter, Groq, Vercel, LLM7...) e o Ollama do PC (Configurações > "Ollama no PC", `http://IP-DO-PC:11434`, com `OLLAMA_HOST=0.0.0.0`).
- **Não existe (como no iPhone):** aba Code com ferramentas, rodar código, túnel, atualizador, leitura de PDF/Word.
- O app não se atualiza sozinho: para pegar uma versão nova, instale o `.apk` novo.

## Gerar o .apk

- **GitHub:** Actions > "Android (APK)" > Run workflow. O arquivo sai em Releases > `latest-android` > `Lume.apk`.
- **Local** (JDK 17, Android SDK 34, Gradle 8.10, Node 20+):

```
python ios/build_www.py --android          # monta mobile/www
cd mobile && npm install                    # so na primeira vez
npx cap sync android && python patch_android.py
cd android && gradle assembleRelease        # sai em app/build/outputs/apk/release/app-release.apk
```

`patch_android.py` ajusta o que o Capacitor gera (permissão de microfone, assinatura de depuração para instalar direto, ícone do Lume, tela de abertura escura). Pode rodar de novo à vontade.

`ios/backend-data.js` é gerado do `app.py` (`python ios/gen_data.py`): rode de novo quando mudar a lista de modelos.
