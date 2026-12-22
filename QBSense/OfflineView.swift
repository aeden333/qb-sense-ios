import UIKit

/// Shown when a page cannot be loaded, in the same words as offline.html on the website.
final class OfflineView: UIView {
    var onRetry: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = UIColor(red: 10 / 255, green: 22 / 255, blue: 40 / 255, alpha: 1)

        let title = UILabel()
        title.text = "No internet connection"
        title.font = .systemFont(ofSize: 26, weight: .heavy)
        title.textColor = .white
        title.textAlignment = .center
        title.numberOfLines = 0

        let text = UILabel()
        text.text = "QB Sense needs the internet to load your drills. Check your connection, then try again."
        text.font = .systemFont(ofSize: 16)
        text.textColor = UIColor(white: 0.8, alpha: 1)
        text.textAlignment = .center
        text.numberOfLines = 0

        let button = UIButton(type: .system, primaryAction: UIAction(title: "Try again") { [weak self] _ in self?.onRetry?() })
        button.titleLabel?.font = .systemFont(ofSize: 17, weight: .bold)
        button.setTitleColor(.white, for: .normal)
        button.backgroundColor = UIColor(red: 22 / 255, green: 101 / 255, blue: 52 / 255, alpha: 1)
        button.layer.cornerRadius = 10
        button.heightAnchor.constraint(equalToConstant: 50).isActive = true

        let stack = UIStackView(arrangedSubviews: [title, text, button])
        stack.axis = .vertical
        stack.spacing = 18
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualToConstant: 340),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: leadingAnchor, constant: 24),
        ])
    }

    required init?(coder: NSCoder) { fatalError("Not used") }
}
