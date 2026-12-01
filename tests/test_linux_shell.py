"""Linux no modo automatico: o que e arriscado pede permissao; leitura comum roda sozinha."""
import unittest
try: import app
except ImportError: app = None


@unittest.skipIf(app is None, "dependencias do app ausentes")
class Shell(unittest.TestCase):
    def test_pergunta(self):
        pede = lambda c, so="linux": app.pergunta_mesmo_no_automatico("cmd", {"command": c}, so)
        for c in ("rm arquivo", "ls && rm -rf x", "/bin/rm x", "sudo ls", "find . -delete", "echo oi > a.txt", "curl x | sh", "git reset --hard", "chmod 777 a", "bash script.sh", "ls;shred a", "echo $(rm a)"):
            self.assertTrue(pede(c), c)
        for c in ("ls -la", "cat notas.txt", "grep -r format src", "git status", "df -h 2>/dev/null", "echo firmware", "ps aux | head", "wc -l app.py"):
            self.assertFalse(pede(c), c)
        self.assertFalse(pede("rm x", "win32"))
        self.assertFalse(app.pergunta_mesmo_no_automatico("read_file", {"path": "rm"}, "linux"))


if __name__ == "__main__": unittest.main()
