import UIKit
import WebKit

/// The one screen of the app. It shows the app's own pages (Pages.swift) over the whole screen, and turns the phone sideways for
/// a drill. What the pages need from the iPhone goes through Bridge.swift.
final class WebViewController: UIViewController {
    private static let navy = UIColor(red: 10 / 255, green: 22 / 255, blue: 40 / 255, alpha: 1)
    private static let countryKey = "country"

    private var webView: WKWebView!
    private var bottom: NSLayoutConstraint!
    private let pages = Pages()
    private let bridge = Bridge()
    private var sideways = false

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersStatusBarHidden: Bool { sideways }
    override var prefersHomeIndicatorAutoHidden: Bool { sideways }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { sideways ? .all : [] }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { sideways ? .landscape : .portrait }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.navy
        bridge.screen = self

        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.setURLSchemeHandler(pages, forURLScheme: Pages.scheme)
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "qb")

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = Self.navy
        webView.scrollView.backgroundColor = Self.navy
        webView.scrollView.contentInsetAdjustmentBehavior = .never // the pages keep clear of the camera themselves
        webView.scrollView.bounces = false
        webView.allowsLinkPreview = false
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        bottom = webView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor), bottom,
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardMoved), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)

        bridge.store.onNews = { [weak self] in self?.tellPage("qbpurchase") }
        bridge.store.listen()
        openStart()
        #if DEBUG
        Look.start(webView)
        #endif
        Task { [weak self] in
            let country = await Store.country()
            guard let self, !country.isEmpty else { return }
            UserDefaults.standard.set(country, forKey: Self.countryKey)
            let letters = country.filter { $0.isLetter }
            webView.evaluateJavaScript("window.qbDevice && (qbDevice.info.store = '\(letters)'); null", completionHandler: nil)
        }
    }

    /// Opens the first page, with everything the app remembers handed to it before it starts.
    private func openStart() {
        let saved = Memory.read()
        if saved.isEmpty { Memory.writeSecret("") } // the keychain outlives a deleted app
        let info: [String: Any] = [
            "version": "\(Self.bundle("CFBundleShortVersionString")) (\(Self.bundle("CFBundleVersion")))",
            "lang": String((Bundle.main.preferredLocalizations.first ?? "en").prefix(2)),
            "store": UserDefaults.standard.string(forKey: Self.countryKey) ?? "",
            "turns": true,
        ]
        let phone: [String: Any] = ["saved": saved, "secret": Memory.readSecret(), "info": info]
        guard let data = try? JSONSerialization.data(withJSONObject: phone) else { return }
        let scripts = webView.configuration.userContentController
        scripts.removeAllUserScripts()
        scripts.addUserScript(WKUserScript(source: "window.qbPhone = \(String(decoding: data, as: UTF8.self));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView.load(URLRequest(url: Pages.start))
    }

    private static func bundle(_ key: String) -> String { Bundle.main.object(forInfoDictionaryKey: key) as? String ?? "" }

    func tellPage(_ news: String) {
        guard isViewLoaded, webView != nil else { return }
        webView.evaluateJavaScript("window.dispatchEvent(new Event('\(news)')); null", completionHandler: nil)
    }

    func turn(sideways way: Bool) {
        guard way != sideways else { return }
        sideways = way
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
        setNeedsUpdateOfSupportedInterfaceOrientations()
        // The phone is turned to the left. If iOS says no (another window is in front), it follows with the next turn of the phone.
        view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: way ? .landscapeRight : .portrait)) { _ in }
    }

    /// The pages end above the keyboard, so the field that is typed in stays in sight.
    @objc private func keyboardMoved(_ news: Notification) {
        guard let end = news.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
        let covered = max(0, view.bounds.maxY - view.convert(end, from: nil).minY)
        bottom.constant = end.isEmpty ? 0 : -covered
        let time = news.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
        UIView.animate(withDuration: time) { self.view.layoutIfNeeded() }
        webView.scrollView.setContentOffset(.zero, animated: false)
    }

    func openOutside(_ url: URL) {
        guard ["https", "mailto"].contains(url.scheme ?? "") else { return }
        UIApplication.shared.open(url)
    }

    /// The iPhone's share menu. Answers whether something was sent.
    func share(_ what: [String: Any]) async -> Bool {
        var things: [Any] = []
        if let text = what["text"] as? String, !text.isEmpty { things.append(text) }
        if let link = what["url"] as? String, let url = URL(string: link) { things.append(url) }
        if let code = what["image"] as? String, let data = Data(base64Encoded: code), let image = UIImage(data: data) { things.append(image) }
        guard !things.isEmpty, presentedViewController == nil else { return false }
        return await withCheckedContinuation { (done: CheckedContinuation<Bool, Never>) in
            let menu = UIActivityViewController(activityItems: things, applicationActivities: nil)
            var waiting = true // iOS may call this again, for example after a message that was not sent; only the first call counts
            menu.completionWithItemsHandler = { _, sent, _, _ in
                guard waiting else { return }
                waiting = false
                done.resume(returning: sent)
            }
            menu.popoverPresentationController?.sourceView = view // on an iPad the menu hangs on something
            menu.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            present(menu, animated: true)
        }
    }
}

// MARK: - Only the app's own pages are shown

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else { return .cancel }
        if url.scheme == Pages.scheme || url.scheme == "about" || url.scheme == "blob" { return .allow }
        if navigationAction.navigationType == .linkActivated { openOutside(url) }
        return .cancel
    }

    /// iOS closed the page to free memory: open it again instead of leaving an empty screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        turn(sideways: false)
        openStart()
    }
}

// MARK: - The pages' own questions (alert, confirm, prompt). Without this they would silently do nothing.

extension WebViewController: WKUIDelegate {
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            guard presentedViewController == nil else { return done.resume() } // another box is open
            let box = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            box.addAction(UIAlertAction(title: "OK", style: .default) { _ in done.resume() })
            present(box, animated: true)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await withCheckedContinuation { (done: CheckedContinuation<Bool, Never>) in
            guard presentedViewController == nil else { return done.resume(returning: false) }
            let box = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            box.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done.resume(returning: false) })
            box.addAction(UIAlertAction(title: "OK", style: .default) { _ in done.resume(returning: true) })
            present(box, animated: true)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo) async -> String? {
        await withCheckedContinuation { (done: CheckedContinuation<String?, Never>) in
            guard presentedViewController == nil else { return done.resume(returning: nil) }
            let box = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
            box.addTextField { field in field.text = defaultText }
            box.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done.resume(returning: nil) })
            box.addAction(UIAlertAction(title: "OK", style: .default) { [weak box] _ in done.resume(returning: box?.textFields?.first?.text) })
            present(box, animated: true)
        }
    }
}
