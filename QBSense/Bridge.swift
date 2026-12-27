import PDFKit
import UIKit
import WebKit

/// Answers what the pages ask of the iPhone. The questions and answers are listed in www/device.js. Only the app's own page is
/// listened to, and the internet is only reached at the addresses below.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var screen: WebViewController?
    let store = Store()

    private static let hosts: Set<String> = ["qbsense.com", "identitytoolkit.googleapis.com", "securetoken.googleapis.com", "firestore.googleapis.com"]
    private let session: URLSession = {
        let quiet = URLSessionConfiguration.ephemeral
        quiet.timeoutIntervalForRequest = 60 // reading a playbook page takes a while
        return URLSession(configuration: quiet)
    }()

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == Pages.scheme,
              let question = message.body as? [String: Any], let name = question["name"] as? String else { return (nil, "Not allowed.") }
        do {
            return (try await answer(name, question["data"] ?? NSNull()), nil)
        } catch {
            return (nil, error.localizedDescription)
        }
    }

    private func answer(_ name: String, _ data: Any) async throws -> Any? {
        let q = data as? [String: Any] ?? [:]
        switch name {
        case "net": return try await net(q)
        case "save": Memory.write(data as? String ?? "")
        case "secret": Memory.writeSecret(q["set"] as? String ?? "")
        case "products": return await store.products(data as? [String] ?? [])
        case "buy": return try await store.buy(q["id"] as? String ?? "", account: q["token"] as? String ?? "")
        case "purchases": return await store.purchases(restore: q["restore"] as? Bool ?? false)
        case "finish": await store.finish(data as? String ?? "")
        case "manage": if let scene = screen?.view.window?.windowScene { await store.manage(in: scene) }
        case "age": if let screen { return await Age.ask(from: screen) }
        case "remind":
            let days = (q["days"] as? [NSNumber] ?? []).map(\.intValue)
            let ok = await Reminders.set(on: q["on"] as? Bool ?? false, days: days, time: q["time"] as? String ?? "",
                                         title: q["title"] as? String ?? "QB Sense", text: q["text"] as? String ?? "")
            return ["ok": ok]
        case "page":
            guard let text = q["data"] as? String, let file = Data(base64Encoded: text) else { throw Trouble("This file cannot be read.") }
            let number = (q["page"] as? NSNumber)?.intValue ?? 1
            return await Task.detached(priority: .userInitiated) { Self.picture(of: file, page: number) }.value.asAnswer
        case "share": return ["done": await screen?.share(q) ?? false]
        case "open": if let text = data as? String, let url = URL(string: text) { screen?.openOutside(url) }
        case "turn": screen?.turn(sideways: data as? String == "side"); return true
        case "buzz": buzz(data)
        default: throw Trouble("Unknown question.")
        }
        return nil
    }

    // MARK: The internet

    private func net(_ q: [String: Any]) async throws -> [String: Any] {
        guard let text = q["url"] as? String, let url = URL(string: text), url.scheme == "https", let host = url.host, Self.hosts.contains(host),
              host != "qbsense.com" || url.path.hasPrefix("/api/") else { throw Trouble("This address is not allowed.") }
        var request = URLRequest(url: url)
        request.httpMethod = q["method"] as? String == "POST" ? "POST" : "GET"
        for (field, value) in q["headers"] as? [String: String] ?? [:] where ["Content-Type", "Authorization"].contains(field) {
            request.setValue(value, forHTTPHeaderField: field)
        }
        if let body = q["body"] as? String { request.httpBody = Data(body.utf8) }
        let (data, response) = try await session.data(for: request)
        return ["status": (response as? HTTPURLResponse)?.statusCode ?? 0, "text": String(decoding: data, as: UTF8.self)]
    }

    // MARK: A page of the coach's PDF as a picture

    private struct Picture: Sendable {
        var pages = 0, image = ""
        var asAnswer: [String: Any] { ["pages": pages, "image": image] }
    }

    nonisolated private static func picture(of file: Data, page number: Int) -> Picture {
        guard let document = PDFDocument(data: file), !document.isLocked else { return Picture() }
        var told = Picture(pages: document.pageCount)
        guard number >= 1, number <= document.pageCount, let page = document.page(at: number - 1) else { return told }
        let size = page.bounds(for: .cropBox).size, larger = max(size.width, size.height)
        guard larger > 0 else { return told }
        let scale = 1800 / larger
        let picture = page.thumbnail(of: CGSize(width: size.width * scale, height: size.height * scale), for: .cropBox)
        told.image = picture.jpegData(compressionQuality: 0.85)?.base64EncodedString() ?? ""
        return told
    }

    // MARK: A tap on the hand for throws, catches and hits

    private func buzz(_ data: Any) {
        let pattern = (data as? [NSNumber])?.map(\.doubleValue) ?? (data as? NSNumber).map { [$0.doubleValue] } ?? []
        guard let longest = pattern.max() else { return }
        if pattern.count > 1 { // an interception
            UINotificationFeedbackGenerator().notificationOccurred(.error)
        } else {
            let style: UIImpactFeedbackGenerator.FeedbackStyle = longest >= 50 ? .heavy : longest >= 30 ? .medium : .light
            UIImpactFeedbackGenerator(style: style).impactOccurred()
        }
    }
}
