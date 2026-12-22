import UIKit
import WebKit

/// Shows the QB Sense pages. The website notices the app by the name "QBSenseApp" (app-mode.js there) and then
/// leaves out what does not belong in the app. This side does what a page cannot: opens the checkout and other
/// sites in Safari, taps the hand on throws and hits, and shows a screen of its own without internet.
final class WebViewController: UIViewController {
    private static let home = URL(string: "https://qbsense.com/index.html")!
    private static let hosts: Set<String> = ["qbsense.com", "www.qbsense.com"]
    private static let navy = UIColor(red: 10 / 255, green: 22 / 255, blue: 40 / 255, alpha: 1)

    private var webView: WKWebView!
    private let offline = OfflineView()
    private var failedURL: URL?

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.navy

        let configuration = WKWebViewConfiguration()
        configuration.applicationNameForUserAgent = "QBSenseApp/1.0"
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.userContentController.add(self, name: "qbHaptic")

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = Self.navy
        webView.scrollView.backgroundColor = Self.navy
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        offline.isHidden = true
        offline.onRetry = { [weak self] in self?.retry() }

        // Inside the safe area, so nothing sits under the clock, the camera or the home bar.
        for part in [webView!, offline] {
            part.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(part)
            NSLayoutConstraint.activate([
                part.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
                part.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
                part.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
                part.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            ])
        }
        webView.load(URLRequest(url: Self.home))
    }

    /// The player came back, perhaps from paying in Safari: the page then looks for a new package (plan-gate.js).
    func appBecameActive() {
        guard isViewLoaded, webView != nil else { return }
        webView.evaluateJavaScript("window.dispatchEvent(new Event('qbappactive'))", completionHandler: nil)
    }

    private func retry() {
        offline.isHidden = true
        webView.load(URLRequest(url: failedURL ?? webView.url ?? Self.home))
    }

    private func staysInApp(_ url: URL) -> Bool {
        if url.scheme == "about" || url.scheme == "blob" { return true }
        guard url.scheme == "https", let host = url.host, Self.hosts.contains(host) else { return false }
        if url.path == "/parents.html" { return false } // for the parent's own phone and payment
        return !(url.query ?? "").contains("set-password") // needs Google sign-in, which only works in Safari
    }

    private func openOutside(_ url: URL) {
        guard let scheme = url.scheme, ["https", "http", "mailto"].contains(scheme) else { return }
        UIApplication.shared.open(url)
    }

    private func showOffline(for error: Error) {
        let problem = error as NSError
        // Not failures: a page replaced by the next one, and an address handed to Safari.
        if problem.domain == NSURLErrorDomain && problem.code == NSURLErrorCancelled { return }
        if problem.domain == "WebKitErrorDomain" && problem.code == 102 { return }
        failedURL = problem.userInfo[NSURLErrorFailingURLErrorKey] as? URL
        offline.isHidden = false
    }
}

// MARK: - Which pages open where

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else { return .cancel }
        if let frame = navigationAction.targetFrame, !frame.isMainFrame { return .allow } // a view inside a page
        if !staysInApp(url) {
            openOutside(url)
            return .cancel
        }
        if navigationAction.targetFrame == nil { // a link that asks for a new window
            webView.load(navigationAction.request)
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        failedURL = nil
        offline.isHidden = true
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showOffline(for: error)
    }

    /// iOS closed the page to free memory: open it again instead of leaving an empty screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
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

// MARK: - A tap on the hand for throws, catches and hits (navigator.vibrate in app-mode.js)

extension WebViewController: WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "qbHaptic", Self.hosts.contains(message.frameInfo.securityOrigin.host),
              let pattern = message.body as? [Double], let longest = pattern.max() else { return }
        if pattern.count > 1 { // an interception
            UINotificationFeedbackGenerator().notificationOccurred(.error)
        } else {
            let style: UIImpactFeedbackGenerator.FeedbackStyle = longest >= 50 ? .heavy : longest >= 30 ? .medium : .light
            UIImpactFeedbackGenerator(style: style).impactOccurred()
        }
    }
}
