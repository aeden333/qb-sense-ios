import Foundation
import Security

/// What the app remembers on this iPhone. Everything but the log-in is one text the pages write and read (www/real.js);
/// the log-in is kept in the keychain.
enum Memory {
    private static let writing = DispatchQueue(label: "com.qbsense.app.memory")
    private static var file: URL {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent("player.json")
    }

    static func read() -> String {
        writing.sync { (try? String(contentsOf: file, encoding: .utf8)) ?? "" }
    }

    static func write(_ text: String) {
        writing.async { try? Data(text.utf8).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
    }

    // MARK: The log-in

    private static let place: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.qbsense.app", kSecAttrAccount as String: "login",
    ]

    static func readSecret() -> String {
        var question = place, answer: CFTypeRef?
        question[kSecReturnData as String] = true
        guard SecItemCopyMatching(question as CFDictionary, &answer) == errSecSuccess, let data = answer as? Data else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    /// An empty text forgets the log-in.
    static func writeSecret(_ text: String) {
        SecItemDelete(place as CFDictionary)
        guard !text.isEmpty else { return }
        var item = place
        item[kSecValueData as String] = Data(text.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(item as CFDictionary, nil)
    }
}
