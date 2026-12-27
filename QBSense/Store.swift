import StoreKit
import UIKit

/// The two packages, bought through Apple. A purchase carries a number that belongs to the player's QB Sense account
/// (appAccountToken); the server asks Apple about it and opens the package there (api/apple.js on the website). A purchase is
/// "finished" only after that, so Apple reminds the app of it if anything went wrong in between.
@MainActor
final class Store {
    /// Called when a purchase arrives outside the buy button: a parent said yes, a renewal, another device.
    var onNews: (() -> Void)?
    private var shelf: [String: Product] = [:]
    private var listening: Task<Void, Never>?

    func listen() {
        listening = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified = result { self?.onNews?() }
            }
        }
    }

    func products(_ ids: [String]) async -> [[String: Any]] {
        guard let found = try? await Product.products(for: ids) else { return [] }
        var list: [[String: Any]] = []
        for product in found {
            shelf[product.id] = product
            list.append(["id": product.id, "price": product.displayPrice, "trial": await freeDays(product)])
        }
        return list
    }

    /// Free days this buyer still gets: Apple gives them once.
    private func freeDays(_ product: Product) async -> Int {
        guard let plan = product.subscription, let offer = plan.introductoryOffer, offer.paymentMode == .freeTrial,
              await plan.isEligibleForIntroOffer else { return 0 }
        let days: Int
        switch offer.period.unit {
        case .day: days = 1
        case .week: days = 7
        case .month: days = 30
        case .year: days = 365
        @unknown default: days = 0
        }
        return days * offer.period.value * offer.periodCount
    }

    func buy(_ id: String, account: String) async throws -> [String: Any] {
        if shelf[id] == nil { _ = await products([id]) }
        guard let product = shelf[id], let number = UUID(uuidString: account) else { throw Trouble("This package is not for sale right now.") }
        switch try await product.purchase(options: [.appAccountToken(number)]) {
        case .success(.verified(let bought)): return ["result": "bought", "id": String(bought.id)]
        case .success(.unverified): throw Trouble("Apple could not confirm this purchase.")
        case .pending: return ["result": "pending"]
        case .userCancelled: return ["result": "cancelled"]
        @unknown default: return ["result": "cancelled"]
        }
    }

    /// What this Apple Account pays for now. restore: ask the App Store again (Apple may ask for the password).
    func purchases(restore: Bool) async -> [[String: Any]] {
        if restore { try? await AppStore.sync() }
        var list: [[String: Any]] = []
        for await result in Transaction.currentEntitlements {
            if case .verified(let one) = result, one.productType == .autoRenewable { list.append(["id": String(one.id)]) }
        }
        return list
    }

    func finish(_ id: String) async {
        for await result in Transaction.unfinished {
            if case .verified(let one) = result, String(one.id) == id { await one.finish() }
        }
    }

    func manage(in scene: UIWindowScene) async {
        try? await AppStore.showManageSubscriptions(in: scene)
    }

    /// The country of the App Store: the button to the website's own payment page is for the United States only.
    static func country() async -> String {
        await Storefront.current?.countryCode ?? ""
    }
}

/// A sentence for the page that asked.
struct Trouble: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}
