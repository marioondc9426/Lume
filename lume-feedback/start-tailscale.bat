@echo off
cd /d "%~dp0"
title Lume Feedback (Tailscale)
echo Servidor de feedback e logs. Acesse pelo IP do Tailscale deste PC, porta 8787: http://IP:8787/logs
python server.py --host 0.0.0.0 --port 8787
