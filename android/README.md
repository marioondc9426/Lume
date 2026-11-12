# Lume no Android

É o mesmo `index.html` dentro de um `WebView`, igual ao iPhone. As chamadas `/api/...` não vão para um servidor: o `ios/lume-backend.js` (o mesmo do iPhone) responde dentro da própria página. Conversas, chaves e temas ficam no aparelho.

- Modelos da nuvem (Pollinations, OpenRouter, Groq, Vercel, LLM7...) e, se quiser, o Ollama do PC (Configurações > "Ollama no PC", `http://IP-DO-PC:11434`, com `OLLAMA_HOST=0.0.0.0`).
- Não existe no Android (como no iPhone): aba Code com ferramentas, rodar código, Cloudflare Workers AI, túnel/compartilhar, atualizador, leitura de PDF/Word.
- O app não se atualiza sozinho: para pegar uma versão nova, instale o `.apk` novo.

## Gerar o .apk

- **GitHub:** Actions > "Android (APK)" > Run workflow. O arquivo sai em Releases > `latest-android` > `Lume.apk`.
- **Local** (precisa de JDK 17, Android SDK 34 e Gradle 8.10): `python ios/build_www.py --android && python android/make_icons.py && cd android && gradle assembleRelease`. O `.apk` fica em `android/app/build/outputs/apk/release/`.

O `.apk` é assinado com a chave de depuração do Android, então instala direto (`adb install -r app-release.apk` ou abrindo o arquivo no celular).

`ios/backend-data.js` é gerado do `app.py` (`python ios/gen_data.py`): rode de novo quando mudar a lista de modelos.
