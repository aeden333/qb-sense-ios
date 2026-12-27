#if DEBUG
import WebKit

/// Only in test builds, never in the app people get: GitHub's Mac has no finger. It starts the app with
/// -look "step ;; step" (JavaScript, one step every 4 seconds) and reads the answers in Documents/look.txt.
@MainActor
enum Look {
    private static var told = ""

    static func start(_ webView: WKWebView) {
        guard let text = UserDefaults.standard.string(forKey: "look") else { return }
        let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("look.txt")
        for (number, step) in text.components(separatedBy: ";;").enumerated() {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(number + 1) * 4) {
                webView.evaluateJavaScript(step) { answer, problem in
                    told += "\(number + 1): \(answer ?? "ok") \(problem.map { "PROBLEM \($0)" } ?? "")\n"
                    try? told.write(to: file, atomically: true, encoding: .utf8)
                }
            }
        }
    }
}
#endif
