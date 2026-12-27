import UserNotifications

/// Training reminders. The iPhone shows them by itself at the chosen times: nothing is sent from a server.
enum Reminders {
    /// days: 0 is Monday, 6 is Sunday. Answers whether the iPhone may show them.
    static func set(on: Bool, days: [Int], time: String, title: String, text: String) async -> Bool {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: (0..<7).map { "training-\($0)" })
        let clock = time.split(separator: ":").compactMap { Int($0) }
        guard on, clock.count == 2 else { return true }
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return false }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = text
        content.sound = .default
        for day in Set(days) where (0..<7).contains(day) {
            var when = DateComponents()
            when.weekday = (day + 1) % 7 + 1 // iOS counts from Sunday, which is 1
            when.hour = clock[0]
            when.minute = clock[1]
            let request = UNNotificationRequest(identifier: "training-\(day)", content: content, trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: true))
            try? await center.add(request)
        }
        return true
    }
}
