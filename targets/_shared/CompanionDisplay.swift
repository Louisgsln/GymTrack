import CoreText
import SwiftUI

struct GymReading {
    let title: String
    let value: String
    let detail: String
    let progress: Double?
}

struct GymSnapshot {
    let source: [String: Any]
    init(_ raw: String?) {
        source = raw.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] } ?? [:]
    }

    var french: Bool { (source["locale"] as? String ?? Locale.current.language.languageCode?.identifier) == "fr" }
    func label(_ fr: String, _ en: String) -> String { french ? fr : en }
    var dark: Bool { source["dark"] as? Bool ?? false }
    var background: Color { dark ? Color(red: 0.133, green: 0.169, blue: 0.169) : Color(red: 0.961, green: 0.957, blue: 0.941) }
    var ink: Color { dark ? Color(red: 0.945, green: 0.945, blue: 0.914) : Color(red: 0.157, green: 0.200, blue: 0.192) }
    var accent: Color { dark ? Color(red: 0.651, green: 0.792, blue: 0.776) : Color(red: 0.157, green: 0.357, blue: 0.373) }
    func reading(_ kind: String, at date: Date) -> GymReading {
        let watch = source["watch"] as? [String: Any] ?? [:]
        let widgets = source["widgets"] as? [String: Any] ?? [:]
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let day = calendar.dateComponents([.year, .month, .day], from: date)
        let today = String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
        let current = watch["diaryDate"] as? String == today
        func row(_ key: String) -> [String: Any] { watch[key] as? [String: Any] ?? [:] }
        func amount(_ field: String, _ data: [String: Any]) -> Int { (data[field] as? NSNumber)?.intValue ?? 0 }
        let title: String = switch kind {
        case "water": label("Hydratation", "Hydration")
        case "energy": label("Nutrition", "Nutrition")
        case "steps": label("Activité", "Activity")
        case "streak": label("Régularité", "Consistency")
        default: label("Séance", "Workout")
        }
        let empty = GymReading(title: title, value: "—", detail: label("Ouvrir GymTrack", "Open GymTrack"), progress: nil)
        guard current else { return empty }
        switch kind {
        case "water":
            let water = row("hydration"), total = amount("consumedMl", water), goal = amount("goalMl", water)
            return GymReading(title: title, value: "\(total)", detail: goal > 0 ? "ml / \(goal)" : "ml", progress: goal > 0 ? Double(total) / Double(goal) : nil)
        case "energy":
            let food = row("nutrition"), total = amount("consumedCalories", food), goal = amount("targetCalories", food)
            return GymReading(title: title, value: "\(total)", detail: "kcal · P \(amount("consumedProteinG", food)) g", progress: goal > 0 ? Double(total) / Double(goal) : nil)
        case "steps":
            let activity = row("activity")
            return GymReading(title: title, value: "\(amount("steps", activity))", detail: "\(amount("activeMinutes", activity)) min · \(amount("deduplicatedExerciseCalories", activity)) kcal", progress: nil)
        case "streak":
            let streak = widgets["WORKOUT_STREAK"] as? [String: Any] ?? [:]
            return GymReading(title: title, value: "\(amount("currentTrainingStreakDays", streak))", detail: label("jours de séance", "workout days"), progress: nil)
        default:
            let active = row("activeWorkout")
            guard !active.isEmpty else { return GymReading(title: title, value: "—", detail: label("Aucune séance", "No active workout"), progress: nil) }
            let timer = active["restTimer"] as? [String: Any] ?? [:]
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            let until = (timer["endsAt"] as? String).flatMap { formatter.date(from: $0) ?? ISO8601DateFormatter().date(from: $0) }
            let remaining = until.map { max(0, Int(ceil($0.timeIntervalSince(date)))) } ?? 0
            let count = amount("completedSets", active), total = amount("totalSets", active)
            return GymReading(title: remaining > 0 ? label("Repos", "Rest") : title, value: remaining > 0 ? String(format: "%02d:%02d", remaining / 60, remaining % 60) : "\(count) / \(total)", detail: active["title"] as? String ?? "", progress: total > 0 ? Double(count) / Double(total) : nil)
        }
    }
}

enum GymType {
    private static let registered: Void = {
        for name in ["InstrumentSans-SemiBold", "IBMPlexMono-SemiBold"] {
            if let url = Bundle.main.url(forResource: name, withExtension: "ttf") {
                CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            }
        }
    }()

    static func ui(_ size: CGFloat) -> Font { _ = registered; return .custom("InstrumentSans-SemiBold", size: size) }
    static func number(_ size: CGFloat) -> Font { _ = registered; return .custom("IBMPlexMono-SemiBold", size: size) }
}
