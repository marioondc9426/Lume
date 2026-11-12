# Lume Web

O Lume rodando 100% no navegador, sem instalar nada e sem servidor: é o mesmo `index.html` do app, com o backend (`ios/lume-backend.js`) dentro da própria página. As conversas, as chaves e os temas ficam só no navegador de quem usa (IndexedDB); as chamadas vão direto do navegador para o Pollinations e os outros provedores. Dá para instalar como app (PWA) pelo próprio navegador.

- **O que tem:** chat com modelos da nuvem (Pollinations, OpenRouter, Groq, Vercel, LLM7...), voz (falar e ouvir), imagens (gerar, editar, aumentar, tirar o fundo) e os temas.
- **O que não tem (precisa de um PC):** aba Code com ferramentas, rodar código, túnel, e modelos locais pelo Ollama (o navegador bloqueia `http` de um site `https`).
- **Chave:** cada pessoa cola a sua chave do Pollinations em Configurações > Chaves de API. Nada passa por servidor nosso.

## Gerar

```
python ios/build_www.py --web          # monta web/ (site estatico)
python -m http.server 8000 --directory web   # abrir http://localhost:8000
```

No GitHub, o workflow `Site (GitHub Pages)` publica em `https://marioondc9426.github.io/Lume/` (ligue uma vez em Settings > Pages > Source = GitHub Actions).
