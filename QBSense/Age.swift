import UIKit
#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

/// The age range from the Apple Account, where a law asks apps to look at it. Apple says where that is; everywhere else, and on
/// older iPhones, the answer is "none" and the page asks for the age itself (www/real.js). The date of birth is never seen.
enum Age {
    @MainActor
    static func ask(from screen: UIViewController) async -> [String: Any] {
        #if canImport(DeclaredAgeRange)
        if #available(iOS 26.2, *) {
            let service = AgeRangeService.shared
            guard (try? await service.isEligibleForAgeFeatures) == true else { return ["state": "none"] }
            do {
                let answer = try await service.requestAgeRange(ageGates: 13, 16, 18, in: screen)
                if case .sharing(let range) = answer {
                    var told: [String: Any] = ["state": "shared"]
                    if let lower = range.lowerBound { told["lower"] = lower }
                    if let upper = range.upperBound { told["upper"] = upper }
                    return told
                }
                return ["state": "declined"]
            } catch {
                return ["state": "none"]
            }
        }
        #endif
        return ["state": "none"]
    }
}
