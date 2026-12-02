"""Encaixe de janelas do Windows (arrastar para as bordas, Win+setas) na janela sem moldura do Lume.
O Windows so encaixa janelas com borda redimensionavel; aqui ela e ligada e a area dela e zerada (WM_NCCALCSIZE),
e o arrasto da barra de cima passa a ser o do proprio Windows."""
import ctypes
import sys

cobrir = [False]   # True: maximizada cobre a tela inteira (inclusive a dock/barra); False (padrao): so a area livre do Windows, a dock continua aparecendo
_procs = {}   # hwnd -> (nossa funcao, a antiga): precisam continuar vivas enquanto a janela existir
GWL_STYLE, GWLP_WNDPROC = -16, -4
WS_THICKFRAME, WS_MINIMIZEBOX, WS_MAXIMIZEBOX = 0x00040000, 0x00020000, 0x00010000
WM_NCCALCSIZE, WM_NCDESTROY, WM_NCLBUTTONDOWN, HTCAPTION, WM_GETMINMAXINFO = 0x0083, 0x0082, 0x00A1, 2, 0x0024


def _user32():
    from ctypes import wintypes
    u = ctypes.WinDLL("user32", use_last_error=True)
    LRESULT = ctypes.c_ssize_t
    u.GetWindowLongPtrW.restype = LRESULT; u.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
    u.SetWindowLongPtrW.restype = LRESULT; u.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_void_p]
    u.CallWindowProcW.restype = LRESULT; u.CallWindowProcW.argtypes = [ctypes.c_void_p, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    u.SetWindowPos.argtypes = [wintypes.HWND, ctypes.c_void_p] + [ctypes.c_int] * 4 + [wintypes.UINT]
    u.IsZoomed.argtypes = [wintypes.HWND]; u.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    u.MonitorFromWindow.restype = ctypes.c_void_p; u.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
    u.GetMonitorInfoW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]; u.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    return u, LRESULT, wintypes


def enabled(hwnd):
    return hwnd in _procs


def enable(hwnd):
    """Liga o encaixe nesta janela. True se ligou."""
    if sys.platform != "win32" or not hwnd or hwnd in _procs: return bool(hwnd and hwnd in _procs)
    u, LRESULT, wintypes = _user32()
    WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)

    class MI(ctypes.Structure):
        _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", wintypes.RECT), ("rcWork", wintypes.RECT), ("dwFlags", wintypes.DWORD)]

    old = u.GetWindowLongPtrW(hwnd, GWLP_WNDPROC)
    if not old: return False

    def proc(h, msg, wp, lp):
        try:
            if msg == WM_GETMINMAXINFO and lp:   # janela sem moldura maximiza sobre a TELA TODA: a dock/barra se esconde achando que e um jogo em tela cheia. Aqui o tamanho maximo vira a area livre (ou a tela menos 2 px)
                mi = MI(); mi.cbSize = ctypes.sizeof(mi)
                if u.GetMonitorInfoW(u.MonitorFromWindow(h, 2), ctypes.byref(mi)):
                    a = mi.rcMonitor if cobrir[0] else mi.rcWork
                    v = (ctypes.c_long * 10).from_address(lp)   # ptReserved, ptMaxSize, ptMaxPosition, ptMinTrackSize, ptMaxTrackSize
                    v[2], v[3] = a.right - a.left, a.bottom - a.top - (2 if cobrir[0] else 0)
                    v[4], v[5] = a.left - mi.rcMonitor.left, a.top - mi.rcMonitor.top
                    return 0
            if msg == WM_NCCALCSIZE and wp:   # a janela inteira e area do app (sem moldura)
                if u.IsZoomed(h):   # maximizada: o Windows passaria da tela; usa a tela toda ou a area de trabalho, como escolhido
                    mi = MI(); mi.cbSize = ctypes.sizeof(mi)
                    if u.GetMonitorInfoW(u.MonitorFromWindow(h, 2), ctypes.byref(mi)):
                        rect = wintypes.RECT.from_address(lp)
                        a = mi.rcMonitor if cobrir[0] else mi.rcWork
                        rect.left, rect.top, rect.right, rect.bottom = a.left, a.top, a.right, a.bottom - (2 if cobrir[0] else 0)   # 2 px livres embaixo: e por onde a dock/barra com auto-ocultar aparece
                return 0
            if msg == WM_NCDESTROY:
                u.SetWindowLongPtrW(h, GWLP_WNDPROC, old); _procs.pop(h, None)
        except Exception:
            pass
        return u.CallWindowProcW(old, h, msg, wp, lp)

    fn = WNDPROC(proc); _procs[hwnd] = (fn, old)
    if not u.SetWindowLongPtrW(hwnd, GWLP_WNDPROC, ctypes.cast(fn, ctypes.c_void_p)):
        _procs.pop(hwnd, None); return False
    style = u.GetWindowLongPtrW(hwnd, GWL_STYLE) | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX
    u.SetWindowLongPtrW(hwnd, GWL_STYLE, ctypes.c_void_p(style))
    u.SetWindowPos(hwnd, None, 0, 0, 0, 0, 0x0037)   # sem mover nem redimensionar; recalcula a moldura
    return True


def start_drag(hwnd):
    """Chame na thread da janela: entrega o arrasto ao Windows (e ele quem encaixa)."""
    u, _l, _w = _user32()
    u.ReleaseCapture(); u.PostMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION, 0)


def toggle_maximize(hwnd):
    u, _l, _w = _user32()
    zoomed = bool(u.IsZoomed(hwnd))
    u.ShowWindow(hwnd, 9 if zoomed else 3)
    return not zoomed


def is_maximized(hwnd):
    return bool(_user32()[0].IsZoomed(hwnd))
