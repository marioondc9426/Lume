import UIKit
import WebKit

/// Mostra a interface do Lume. O "servidor" e o lume-backend.js, que responde as chamadas /api/ dentro da propria pagina.
/// A pagina (www) vem dentro do app, mas o app procura uma versao mais nova no GitHub (branch ios-live) ao abrir:
/// se achar, baixa para a pasta do app e avisa; se nao conseguir, avisa tambem.
class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var web: WKWebView!
    private let nativeVersion = 2   // sobe quando o app nativo muda de um jeito que a pagina nova exige (manifest "min_native")
    private let githubBase = "https://raw.githubusercontent.com/marioondc9426/Lume/ios-live/"
    /// de onde baixar a atualizacao, na ordem: o servidor do dono (se o endereco foi guardado pela pagina, ex.: http://100.x.y.z:8000/ios-live/) e por ultimo o GitHub
    private var liveBases: [String] {
        var b: [String] = []
        if let u = UserDefaults.standard.string(forKey: "lumeUpdateBase"), u.hasPrefix("http") { b.append(u.hasSuffix("/") ? u : u + "/") }
        b.append(githubBase)
        return b
    }
    private var checked = false
    private var checking = false
    private var lastCheck = Date.distantPast
    private var timer: Timer?

    private final class Box { var ok = false; var why = "" }

    // ---------- onde esta a pagina ----------
    private var supportDir: URL { FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0] }
    private var liveDir: URL { supportDir.appendingPathComponent("www-live", isDirectory: true) }
    private var bundleDir: URL? { Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "www")?.deletingLastPathComponent() }

    private func builtOf(_ dir: URL) -> Int {
        guard let d = try? Data(contentsOf: dir.appendingPathComponent("version.json")),
              let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return 0 }
        if let n = j["built"] as? Int { return n }
        if let x = j["built"] as? Double { return Int(x) }
        return 0
    }

    /// a pasta baixada vale se for mais nova que a que veio no app
    private func startDir() -> URL? {
        let live = liveDir
        if FileManager.default.fileExists(atPath: live.appendingPathComponent("index.html").path),
           builtOf(live) > (bundleDir.map { builtOf($0) } ?? 0) { return live }
        return bundleDir
    }

    override func loadView() {
        let cfg = WKWebViewConfiguration()
        cfg.mediaTypesRequiringUserActionForPlayback = []   // o som da tela de carregamento do Mac
        // a pagina e um arquivo local e precisa falar com as APIs dos provedores (e com o Ollama do PC): libera isso so para este app
        cfg.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        cfg.setValue(true, forKey: "allowUniversalAccessFromFileURLs")
        cfg.allowsInlineMediaPlayback = true
        cfg.userContentController.add(self, name: "lume")
        cfg.userContentController.addUserScript(WKUserScript(source: "window.__LUME_NATIVE = \(nativeVersion);", injectionTime: .atDocumentStart, forMainFrameOnly: true))   // a pagina sabe que recursos nativos existem
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 0.106, green: 0.106, blue: 0.122, alpha: 1)
        web.scrollView.backgroundColor = web.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.scrollView.alwaysBounceVertical = false
        web.scrollView.alwaysBounceHorizontal = false
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        loadStart()
        // procura de novo toda vez que o app volta para a frente e a cada 5 min com ele aberto (antes so procurava 1 vez por abertura)
        NotificationCenter.default.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in self?.checkIfDue(minGap: 30) }
        timer = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { [weak self] _ in self?.checkIfDue(minGap: 240) }
    }

    private func checkIfDue(minGap: TimeInterval) {
        guard checked, !checking, Date().timeIntervalSince(lastCheck) >= minGap else { return }
        checkForUpdate()
    }

    private func loadStart() {
        if let dir = startDir() {
            web.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
        } else {
            web.loadHTMLString("<body style='background:#1b1b1f;color:#eee;font-family:-apple-system;padding:24px'><h3>Lume</h3><p>A pasta www nao veio dentro do app.</p></body>", baseURL: nil)
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    // ---------- atualizacao ----------
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "lume" else { return }
        if let s = message.body as? String, s == "reload" { loadStart(); return }
        if let d = message.body as? [String: Any], let u = d["updateBase"] as? String { UserDefaults.standard.set(u.trimmingCharacters(in: .whitespaces), forKey: "lumeUpdateBase"); return }
        if let d = message.body as? [String: Any], let share = d["share"] as? [String: Any], let name = share["name"] as? String, let text = share["text"] as? String { shareFile(name: name, text: text) }
    }

    /// folha de compartilhar do iOS (Salvar em Arquivos, AirDrop...) para exportar contas
    private func shareFile(name: String, text: String) {
        let safe = name.replacingOccurrences(of: "/", with: "_")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(safe)
        do { try text.write(to: url, atomically: true, encoding: .utf8) } catch {
            notify("lumeUpdateFailed", "Não consegui preparar o arquivo para salvar.")
            return
        }
        let vc = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        vc.popoverPresentationController?.sourceView = view
        vc.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(vc, animated: true)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if !checked {
            checked = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { self.checkForUpdate() }
        }
    }

    private func jsString(_ s: String) -> String {
        if let d = try? JSONSerialization.data(withJSONObject: [s]), let t = String(data: d, encoding: .utf8) { return String(t.dropFirst().dropLast()) }
        return "\"\""
    }

    private func notify(_ fn: String, _ text: String) {
        let js = "window.\(fn) && window.\(fn)(\(jsString(text)))"
        DispatchQueue.main.async { self.web.evaluateJavaScript(js, completionHandler: nil) }
    }

    private func checkForUpdate() {
        checking = true; lastCheck = Date()
        checkForUpdate(bases: liveBases, first: !checkedOnce)
    }
    private var checkedOnce = false

    /// tenta cada origem em ordem (servidor do dono, depois GitHub); so avisa erro se todas falharem na primeira procura
    private func checkForUpdate(bases: [String], first: Bool) {
        guard let base = bases.first else {
            checking = false
            if first { notify("lumeUpdateFailed", "Não consegui procurar atualização (sem internet ou o servidor não respondeu). O Lume continua na versão que já está no aparelho.") }
            return
        }
        let rest = Array(bases.dropFirst())
        let curBuilt = startDir().map { builtOf($0) } ?? 0
        guard let url = URL(string: base + "manifest.json?t=\(Int(Date().timeIntervalSince1970))") else { checkForUpdate(bases: rest, first: first); return }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 8
        URLSession.shared.dataTask(with: req) { data, resp, err in
            guard err == nil, let http = resp as? HTTPURLResponse, http.statusCode == 200, let data = data,
                  let m = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                self.checkForUpdate(bases: rest, first: first)
                return
            }
            self.checkedOnce = true; self.checking = false
            if let minNative = m["min_native"] as? Int, minNative > self.nativeVersion {
                self.notify("lumeUpdateFailed", "Há uma versão nova do Lume, mas ela precisa de um .ipa novo. Instale o .ipa mais recente.")
                return
            }
            let built = (m["built"] as? Int) ?? Int((m["built"] as? Double) ?? 0)
            if built <= curBuilt { return }   // ja esta na ultima
            guard let files = m["files"] as? [[String: Any]] else { return }
            self.download(files: files, version: (m["version"] as? String) ?? "", base: base)
        }.resume()
    }

    private func download(files: [[String: Any]], version: String, base: String) {
        let fm = FileManager.default
        let tmp = supportDir.appendingPathComponent("www-live-tmp", isDirectory: true)
        try? fm.removeItem(at: tmp)
        do { try fm.createDirectory(at: tmp, withIntermediateDirectories: true) } catch {
            notify("lumeUpdateFailed", "Não consegui atualizar o Lume: sem espaço para guardar os arquivos novos.")
            return
        }
        var items: [(String, Int)] = []
        for f in files {
            guard let p = f["p"] as? String, !p.hasPrefix("/"), !p.contains(".."), let s = f["s"] as? Int else {
                notify("lumeUpdateFailed", "Não consegui atualizar o Lume: a lista de arquivos novos veio estranha.")
                return
            }
            items.append((p, s))
        }
        guard items.contains(where: { $0.0 == "index.html" }) else {
            notify("lumeUpdateFailed", "Não consegui atualizar o Lume: a atualização veio incompleta.")
            return
        }
        DispatchQueue.global(qos: .utility).async {
            for (p, size) in items {
                guard let enc = p.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed), let url = URL(string: base + enc) else {
                    try? fm.removeItem(at: tmp)
                    self.notify("lumeUpdateFailed", "Não consegui atualizar o Lume: endereço inválido de \(p).")
                    return
                }
                let box = Box()
                let sem = DispatchSemaphore(value: 0)
                var r = URLRequest(url: url)
                r.timeoutInterval = 30
                r.cachePolicy = .reloadIgnoringLocalCacheData
                URLSession.shared.dataTask(with: r) { d, resp, e in
                    defer { sem.signal() }
                    guard e == nil, let h = resp as? HTTPURLResponse, h.statusCode == 200, let d = d else { box.why = "falha ao baixar \(p)"; return }
                    if d.count != size { box.why = "o arquivo \(p) veio incompleto"; return }
                    let dest = tmp.appendingPathComponent(p)
                    do {
                        try fm.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
                        try d.write(to: dest)
                        box.ok = true
                    } catch { box.why = "não consegui gravar \(p)" }
                }.resume()
                sem.wait()
                if !box.ok {
                    try? fm.removeItem(at: tmp)
                    self.notify("lumeUpdateFailed", "Não consegui atualizar o Lume (\(box.why)). O Lume continua na versão que já está no aparelho.")
                    return
                }
            }
            let live = self.liveDir
            try? fm.removeItem(at: live)
            do { try fm.moveItem(at: tmp, to: live) } catch {
                self.notify("lumeUpdateFailed", "Não consegui atualizar o Lume: não deu para instalar os arquivos novos.")
                return
            }
            self.notify("lumeUpdateReady", version)
        }
    }

    // ---------- links, janelas e alertas ----------
    // links externos (http/https) abrem no Safari; a pagina do app continua onde esta
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.navigationType == .linkActivated, let url = navigationAction.request.url, url.scheme == "http" || url.scheme == "https" {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "http" || url.scheme == "https" { UIApplication.shared.open(url) }
        return nil
    }

    // alert / confirm / prompt do JavaScript
    // microfone (botao de falar do chat): o iOS ja pergunta ao usuario na primeira vez (NSMicrophoneUsageDescription); aqui so liberamos para a propria pagina do app
    @available(iOS 15.0, *)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(.grant)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText }
        a.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
        present(a, animated: true)
    }
}
