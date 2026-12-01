"""Maquinas virtuais no Lume: VMware Workstation (as que ja existem) e QEMU (as que voce cria aqui).
Iniciar abre um terminal (PowerShell 7 se houver) que espera a VM responder e roda o comando para entrar.
Tudo e comandado so pelo proprio PC; a lista fica em vms.json."""
import base64
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
import uuid

WIN = sys.platform == "win32"
SEM_JANELA = 0x08000000 if WIN else 0
NOME_RE = re.compile(r"^[\w][\w .\-]{0,39}$")
USER_RE = re.compile(r"^[A-Za-z0-9_][\w.\-\\]{0,63}$")


class VMs:
    def __init__(self, base):
        self.base = base
        self.file = os.path.join(base, "vms.json")
        self.disks = os.path.join(base, "vms")

    # ---------- arquivo ----------
    def _load(self):
        try:
            with open(self.file, encoding="utf-8") as f: d = json.load(f)
        except (OSError, ValueError): d = {}
        d = d if isinstance(d, dict) else {}
        d.setdefault("qemu", {}); d.setdefault("vmware", {})
        return d

    def _save(self, d):
        tmp = self.file + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f: json.dump(d, f, indent=1, ensure_ascii=False)
        os.replace(tmp, self.file)

    # ---------- ferramentas ----------
    @staticmethod
    def tool(name):
        found = shutil.which(name)
        if found or not WIN: return found
        dirs = {"vmrun": ["VMware\\VMware Workstation", "VMware\\VMware VIX"], "qemu-system-x86_64": ["qemu"], "qemu-img": ["qemu"]}.get(name, [])
        for root in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)")):
            for sub in dirs:
                p = os.path.join(root or "", sub, name + ".exe")
                if os.path.isfile(p): return p
        return None

    def _vmrun(self, *args, timeout=60):
        exe = self.tool("vmrun")
        if not exe: raise ValueError("Nao achei o vmrun do VMware Workstation.")
        r = subprocess.run([exe, "-T", "ws", *args], capture_output=True, text=True, errors="replace", timeout=timeout, creationflags=SEM_JANELA)
        if r.returncode: raise ValueError("VMware: " + (r.stdout or r.stderr or "falhou").strip()[:200])
        return r.stdout

    def _find_vmx(self):
        roots = [os.path.join(os.path.expanduser("~"), "Documents", "Virtual Machines"), os.path.join(os.path.expanduser("~"), "vmware")]
        out = []
        for root in roots:
            for folder, dirs, files in os.walk(root):
                if folder[len(root):].count(os.sep) >= 2: dirs[:] = []
                out += [os.path.join(folder, f) for f in files if f.lower().endswith(".vmx")]
        return out[:100]

    @staticmethod
    def _monitor(port, command, name):
        """Fala com o monitor do QEMU; None se nao ha ninguem la ou se e outra VM."""
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=1) as s:
                s.settimeout(2)

                def ate_prompt():
                    buf = b""
                    while b"(qemu)" not in buf:
                        piece = s.recv(4096)
                        if not piece: break
                        buf += piece
                    return buf.decode("utf-8", "replace")

                ate_prompt(); s.sendall(b"info name\n")
                if name not in ate_prompt(): return None
                s.sendall(command.encode() + b"\n")
                if command == "quit":   # espera o QEMU fechar a conexao: fechar antes podia perder o comando
                    try:
                        while s.recv(4096): pass
                    except OSError: pass
                    return ""
                return ate_prompt()
        except OSError:
            return None

    # ---------- lista ----------
    def list(self):
        d = self._load(); out = []; error = ""
        if self.tool("vmrun"):
            try: running = {os.path.normcase(x.strip()) for x in self._vmrun("list", timeout=20).splitlines()[1:]}
            except (ValueError, OSError, subprocess.SubprocessError) as e: running, error = set(), str(e)
            for path in sorted(set(self._find_vmx()) | {p for p in d["vmware"] if os.path.isfile(p)}):
                cfg = d["vmware"].get(path, {})
                out.append({"id": "vmware:" + path, "kind": "vmware", "name": os.path.splitext(os.path.basename(path))[0], "state": "rodando" if os.path.normcase(path) in running else "desligada", "user": cfg.get("user", ""), "command": cfg.get("command", "")})
        for vid, v in d["qemu"].items():
            st = self._monitor(v["monitor"], "info status", vid)
            out.append({"id": "qemu:" + vid, "kind": "qemu", "name": v["name"], "state": "desligada" if st is None else "pausada" if "paused" in st else "rodando", "user": v.get("user", ""), "command": v.get("command", ""), "memory": v["memory"], "cpus": v["cpus"], "ssh": v["ssh"]})
        return {"vms": out, "vmware": bool(self.tool("vmrun")), "qemu": bool(self.tool("qemu-system-x86_64") and self.tool("qemu-img")), "error": error}

    def _get(self, vid):
        kind, _, key = str(vid or "").partition(":"); d = self._load()
        if kind == "qemu" and key in d["qemu"]: return d, kind, key, d["qemu"][key]
        if kind == "vmware" and key.lower().endswith(".vmx") and os.path.isfile(key) and (key in d["vmware"] or key in self._find_vmx()): return d, kind, key, d["vmware"].get(key, {})
        raise ValueError("VM nao encontrada.")

    # ---------- criar / ajustar ----------
    @staticmethod
    def _free_port():
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0)); return s.getsockname()[1]

    def create(self, data):
        name = str(data.get("name") or "").strip()
        if not NOME_RE.match(name): raise ValueError("Nome invalido (letras, numeros, espaco, ponto, hifen ou _).")
        try: memory, cpus, disk = int(data.get("memory") or 2048), int(data.get("cpus") or 2), int(data.get("disk") or 20)
        except (TypeError, ValueError): raise ValueError("Memoria, processadores e disco precisam ser numeros.")
        if not (256 <= memory <= 131072 and 1 <= cpus <= 64 and 1 <= disk <= 2000): raise ValueError("Valores fora do limite (memoria 256 a 131072 MB, 1 a 64 processadores, disco 1 a 2000 GB).")
        iso = str(data.get("iso") or "").strip().strip('"')
        if iso and (not os.path.isfile(iso) or not iso.lower().endswith(".iso")): raise ValueError("Nao achei esse arquivo .iso.")
        img = self.tool("qemu-img")
        if not img or not self.tool("qemu-system-x86_64"): raise ValueError("O QEMU nao esta instalado.")
        d = self._load()
        if any(v["name"].lower() == name.lower() for v in d["qemu"].values()): raise ValueError("Ja existe uma VM com esse nome.")
        vid = "lume-" + uuid.uuid4().hex[:8]; os.makedirs(self.disks, exist_ok=True); path = os.path.join(self.disks, vid + ".qcow2")
        r = subprocess.run([img, "create", "-f", "qcow2", path, f"{disk}G"], capture_output=True, text=True, errors="replace", timeout=60, creationflags=SEM_JANELA)
        if r.returncode: raise ValueError("Nao consegui criar o disco: " + r.stderr.strip()[:200])
        d["qemu"][vid] = {"name": name, "memory": memory, "cpus": cpus, "disk": path, "iso": iso, "ssh": self._free_port(), "monitor": self._free_port(), "user": "", "command": ""}
        self._save(d); self.configure("qemu:" + vid, data)
        return {"ok": True, "id": "qemu:" + vid}

    def configure(self, vid, data):
        d, kind, key, v = self._get(vid)
        user = str(data.get("user") or "").strip()
        if user and not USER_RE.match(user): raise ValueError("Usuario invalido.")
        v = dict(v, user=user, command=str(data.get("command") or "").strip()[:1000])
        if kind == "qemu" and data.get("eject"): v["iso"] = ""
        d[kind][key] = v; self._save(d); return {"ok": True}

    def remove(self, vid):
        """Tira uma VM do QEMU da lista. O disco fica no lugar (apagar e com voce)."""
        d, kind, key, v = self._get(vid)
        if kind != "qemu": raise ValueError("As VMs do VMware sao apagadas pelo proprio VMware.")
        if self._monitor(v["monitor"], "info status", key) is not None: raise ValueError("Desligue a VM antes.")
        del d["qemu"][key]; self._save(d); return {"ok": True, "disk": v["disk"]}

    # ---------- ligar, pausar, desligar ----------
    def action(self, vid, action):
        d, kind, key, v = self._get(vid)
        if action not in ("start", "pause", "resume", "shutdown", "kill", "enter"): raise ValueError("Acao desconhecida.")
        if action == "enter": return self.enter(kind, key, v)
        if kind == "vmware":
            args = {"start": ("start", key), "pause": ("pause", key), "resume": ("unpause", key), "shutdown": ("stop", key, "soft"), "kill": ("stop", key, "hard")}[action]
            self._vmrun(*args, timeout=120)
        else:
            if action == "start": self._start_qemu(key, v)
            else:
                command = {"pause": "stop", "resume": "cont", "shutdown": "system_powerdown", "kill": "quit"}[action]
                if self._monitor(v["monitor"], command, key) is None: raise ValueError("A VM nao esta rodando.")
        return self.enter(kind, key, v) if action == "start" else {"ok": True}

    def qemu_args(self, vid, v):
        args = [self.tool("qemu-system-x86_64"), "-name", vid, "-m", str(v["memory"]), "-smp", str(v["cpus"]),
                "-accel", "whpx" if WIN else "kvm", "-accel", "tcg",
                "-drive", "file=" + v["disk"].replace(",", ",,") + ",format=qcow2",
                "-netdev", f"user,id=rede,hostfwd=tcp:127.0.0.1:{v['ssh']}-:22", "-device", "e1000,netdev=rede",
                "-monitor", f"tcp:127.0.0.1:{v['monitor']},server,nowait"]
        if v.get("iso"): args += ["-cdrom", v["iso"], "-boot", "order=cd,once=d"]
        if not WIN and not os.environ.get("DISPLAY") and not os.environ.get("WAYLAND_DISPLAY"): args += ["-display", "none"]   # servidor sem tela: nenhuma janela
        return args

    def _start_qemu(self, vid, v):
        if self._monitor(v["monitor"], "info status", vid) is not None: return
        log = os.path.join(self.disks, vid + ".log")
        with open(log, "wb") as f:
            p = subprocess.Popen(self.qemu_args(vid, v), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=f, creationflags=SEM_JANELA, start_new_session=not WIN)
        for _ in range(30):
            time.sleep(0.2)
            if p.poll() is not None:
                with open(log, "rb") as f: msg = f.read()[-300:].decode("utf-8", "replace")
                raise ValueError("O QEMU fechou ao iniciar: " + msg.strip())
            if self._monitor(v["monitor"], "info status", vid) is not None: return

    # ---------- terminal ----------
    def enter_script(self, kind, key, v):
        """O que o terminal roda (PowerShell): o comando seu, ou ssh esperando a VM ficar pronta."""
        quote = lambda s: "'" + str(s).replace("'", "''") + "'"
        if v.get("command"): return v["command"]
        user = v.get("user")
        if not user: return "Write-Host 'Para entrar sozinho, coloque o usuario (ou um comando) nas opcoes desta VM no Lume.'"
        loop = "while ($true) {{ {pre}ssh {port}{target}; if ($LASTEXITCODE -ne 255) {{ break }}; Write-Host 'Esperando a VM responder... (Ctrl+C para desistir)'; Start-Sleep 5 }}"
        if kind == "qemu":
            return loop.format(pre="", port=f"-o ConnectTimeout=5 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile={quote(os.path.join(self.disks, key + '.hosts'))} -p {int(v['ssh'])} ", target=quote(user + "@127.0.0.1"))
        ip = f"$ip = (& {quote(self.tool('vmrun'))} -T ws getGuestIPAddress {quote(key)} -wait).Trim(); "
        return loop.format(pre=ip, port="-o ConnectTimeout=5 ", target=f'({quote(user + "@")} + $ip)')

    def terminal_command(self, script):
        shell = shutil.which("pwsh") or shutil.which("powershell")
        if WIN:
            base = [shell or "powershell.exe", "-NoExit", "-EncodedCommand", base64.b64encode(script.encode("utf-16-le")).decode()]
            wt = shutil.which("wt")
            return ([wt, "new-tab"] + base, 0) if wt else (base, 0x00000010)   # 0x10: console novo
        term = next((t for t in ("konsole", "x-terminal-emulator", "gnome-terminal", "xterm") if shutil.which(t)), None)
        if not term or not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")): return None, 0
        inner = [shell, "-NoExit", "-Command", script] if shell else ["sh", "-c", script + "; exec sh"]
        return [term, "--" if term == "gnome-terminal" else "-e"] + inner, 0

    def enter(self, kind, key, v):
        script = self.enter_script(kind, key, v)
        if not WIN and not v.get("command") and v.get("user") and not shutil.which("pwsh"):
            script = f"ssh -p {int(v['ssh'])} {v['user']}@127.0.0.1" if kind == "qemu" else f"ssh {v['user']}@$(vmrun -T ws getGuestIPAddress '{key}' -wait)"
        args, flags = self.terminal_command(script)
        if not args: return {"ok": True, "terminal": False, "script": script}
        subprocess.Popen(args, creationflags=flags)
        return {"ok": True, "terminal": True}
