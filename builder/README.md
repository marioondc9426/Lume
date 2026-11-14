# Montador de app (chaves e contas prontas)

```
python builder/build_gui.py                              # janela (pywebview) com campos, contas, destinos e log
python builder/build_app.py --init                       # cria builder/preset.json
python builder/build_app.py --apk --name MeuLume         # builds/MeuLume.apk (compila aqui: JDK17 + SDK em ~/lume-android)
python builder/build_app.py --web                        # builds/Lume-site/ (site estatico)
python builder/build_app.py --ipa                        # .ipa sem assinatura via GitHub Actions (precisa gh logado e do push do build-custom.yml)
```

`preset.json`: `keys` (qualquer chave de API do Lume + `ollama_url`), `accounts` (`name`, `ollama_key`, e opcionalmente `history`/`state` de uma exportação de contas), `account` (conta aberta de início), `forceAccount`, `overwrite` (troca chaves que já existem) e `id` (mude para reaplicar no aparelho).

Segurança: as chaves ficam dentro do app e qualquer um que tenha o arquivo consegue extraí-las. O `.ipa` volta do GitHub cifrado e o preset só passa por secrets que são apagados no fim. `preset.json` e `builds/` estão no `.gitignore`.

## Erros do app indo para o seu Tailscale

1. No PC: `lume-feedback\start-tailscale.bat` (servidor na porta 8787, com senha; ela aparece no terminal e fica em `feedback_password.txt`). Se o Windows bloquear, libere a porta 8787 para a rede do Tailscale no firewall.
2. No `preset.json` (ou no campo da janela): `"feedback_url": "tailscale"` e `"log_share": true`. Na hora de montar, vira `http://100.x.y.z:8787` com o IP do Tailscale deste PC.
3. Quem vai receber o app precisa estar na mesma tailnet (ou use o endereço de um Tailscale Funnel).
4. Veja os erros em `http://IP-DO-TAILSCALE:8787/logs` (login com a senha, ao vivo).
