import WebKit

/// The app's own pages: the folder "www" inside the app, under the address qbsense-app://app/. Nothing of the
/// screens comes from the internet, so the app opens and the drills run without a connection.
final class Pages: NSObject, WKURLSchemeHandler {
    static let scheme = "qbsense-app"
    static let start = URL(string: "qbsense-app://app/index.html")!

    private static let types = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
        "json": "application/json", "png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "svg": "image/svg+xml",
        "mp4": "video/mp4", "mp3": "audio/mpeg", "woff2": "font/woff2",
    ]
    private let root = Bundle.main.bundleURL.appendingPathComponent("www", isDirectory: true).standardizedFileURL
    private let reading = DispatchQueue(label: "com.qbsense.app.pages", qos: .userInitiated, attributes: .concurrent)
    private var running = Set<ObjectIdentifier>() // only touched on the main thread; a stopped task must not be answered

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let key = ObjectIdentifier(task)
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        let allowed = file.path.hasPrefix(root.path + "/")
        running.insert(key)
        reading.async { [weak self] in
            let data = allowed ? try? Data(contentsOf: file, options: .mappedIfSafe) : nil
            DispatchQueue.main.async {
                guard let self, self.running.remove(key) != nil else { return }
                let type = Self.types[file.pathExtension.lowercased()] ?? "application/octet-stream"
                let headers = ["Content-Type": type, "Content-Length": String(data?.count ?? 0), "Cache-Control": "no-cache"]
                guard let answer = HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: headers) else {
                    return task.didFailWithError(URLError(.badServerResponse))
                }
                task.didReceive(answer)
                task.didReceive(data ?? Data())
                task.didFinish()
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        running.remove(ObjectIdentifier(task))
    }
}
