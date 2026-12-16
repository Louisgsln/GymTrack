import CoreText
import SwiftUI

private enum CimePalette {
    static let nuit = rgb(0x061A2A)
    static let givre = rgb(0xE8FBFF)
    static let glacier = rgb(0x70E8FF)
    static let azur = rgb(0x007FC9)
    static let lightAccent = rgb(0x00689E)
    static let darkSurface = rgb(0x0D293C)
    static let darkTrack = rgb(0x153749)
    static let lightTrack = rgb(0xDCF4FB)
    static let darkMuted = rgb(0xA3BDCB)
    static let lightMuted = rgb(0x496577)

    private static func rgb(_ hex: UInt32) -> Color {
        Color(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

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
    var dark: Bool { source["dark"] as? Bool ?? true }
    var background: Color { dark ? CimePalette.nuit : CimePalette.givre }
    var surface: Color { dark ? CimePalette.darkSurface : .white }
    var ink: Color { dark ? CimePalette.givre : CimePalette.nuit }
    var muted: Color { dark ? CimePalette.darkMuted : CimePalette.lightMuted }
    var accent: Color { dark ? CimePalette.glacier : CimePalette.lightAccent }
    var accentInk: Color { dark ? CimePalette.nuit : .white }
    var progressTint: Color { dark ? CimePalette.glacier : CimePalette.azur }
    var track: Color { dark ? CimePalette.darkTrack : CimePalette.lightTrack }

    func reading(_ kind: String, at date: Date) -> GymReading {
        let watch = source["watch"] as? [String: Any] ?? [:]
        let widgets = source["widgets"] as? [String: Any] ?? [:]
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        func isoDay(_ value: Date) -> String {
            let comps = calendar.dateComponents([.year, .month, .day], from: value)
            return String(format: "%04d-%02d-%02d", comps.year ?? 0, comps.month ?? 0, comps.day ?? 0)
        }
        let today = isoDay(date)
        let yesterday = calendar.date(byAdding: .day, value: -1, to: date).map(isoDay)
        let snapshotDate = watch["diaryDate"] as? String
        let isToday = snapshotDate == today
        let isYesterday = snapshotDate != nil && snapshotDate == yesterday
        let yesterdayTag = label("Hier", "Yesterday")
        func row(_ key: String) -> [String: Any] { watch[key] as? [String: Any] ?? [:] }
        func amount(_ field: String, _ data: [String: Any]) -> Int { (data[field] as? NSNumber)?.intValue ?? 0 }
        let title: String = switch kind {
        case "water": label("Hydratation", "Hydration")
        case "energy": label("Nutrition", "Nutrition")
        case "steps": label("Activité", "Activity")
        case "streak": label("Régularité", "Consistency")
        default: label("Séance", "Workout")
        }
        let empty = GymReading(title: title, value: "—", detail: label("Ouvrir Cime", "Open Cime"), progress: nil)

        // Preserve workout streak across midnight rollover without blanking to "— Ouvrir Cime".
        if kind == "streak" {
            let streak = widgets["WORKOUT_STREAK"] as? [String: Any] ?? [:]
            guard !streak.isEmpty else { return empty }
            let days = amount("currentTrainingStreakDays", streak)
            let weeks = amount("currentTrainingStreakWeeks", streak)
            if weeks > 0 && days == 0 {
                let suffix = label("sem. actives", "active wks")
                return GymReading(
                    title: title,
                    value: "\(weeks)",
                    detail: isYesterday ? "\(yesterdayTag) · \(suffix)" : suffix,
                    progress: nil
                )
            }
            let suffix = label("jours de séance", "workout days")
            return GymReading(
                title: title,
                value: "\(days)",
                detail: isYesterday ? "\(yesterdayTag) · \(suffix)" : suffix,
                progress: nil
            )
        }

        // Keep an active late-night workout visible even after midnight.
        if kind == "train" {
            let active = row("activeWorkout")
            if !active.isEmpty {
                let timer = active["restTimer"] as? [String: Any] ?? [:]
                let formatter = ISO8601DateFormatter()
                formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                let until = (timer["endsAt"] as? String).flatMap { formatter.date(from: $0) ?? ISO8601DateFormatter().date(from: $0) }
                let remaining = until.map { max(0, Int(ceil($0.timeIntervalSince(date)))) } ?? 0
                let count = amount("completedSets", active), total = amount("totalSets", active)
                return GymReading(
                    title: remaining > 0 ? label("Repos", "Rest") : title,
                    value: remaining > 0 ? String(format: "%02d:%02d", remaining / 60, remaining % 60) : "\(count) / \(total)",
                    detail: active["title"] as? String ?? "",
                    progress: total > 0 ? Double(count) / Double(total) : nil
                )
            }
            if isToday {
                return GymReading(title: title, value: "—", detail: label("Aucune séance", "No active workout"), progress: nil)
            }
            if isYesterday {
                return GymReading(title: title, value: "—", detail: "\(yesterdayTag) · \(label("Prêt à reprendre", "Ready to train"))", progress: nil)
            }
            return empty
        }

        // For daily metrics, show Today or a clear "Hier / Yesterday" state after midnight.
        guard isToday || isYesterday else { return empty }
        let prefix = isYesterday ? "\(yesterdayTag) · " : ""
        switch kind {
        case "water":
            let water = row("hydration"), total = amount("consumedMl", water), goal = amount("goalMl", water)
            return GymReading(
                title: title,
                value: "\(total)",
                detail: "\(prefix)\(goal > 0 ? "ml / \(goal)" : "ml")",
                progress: goal > 0 ? Double(total) / Double(goal) : nil
            )
        case "energy":
            let food = row("nutrition"), total = amount("consumedCalories", food), goal = amount("targetCalories", food)
            return GymReading(
                title: title,
                value: "\(total)",
                detail: "\(prefix)kcal · P \(amount("consumedProteinG", food)) g",
                progress: goal > 0 ? Double(total) / Double(goal) : nil
            )
        case "steps":
            let activity = row("activity")
            return GymReading(
                title: title,
                value: "\(amount("steps", activity))",
                detail: "\(prefix)\(amount("activeMinutes", activity)) min · \(amount("deduplicatedExerciseCalories", activity)) kcal",
                progress: nil
            )
        default:
            return empty
        }
    }
}

enum GymType {
    private static let headingName = register("Manrope-Bold")
    private static let bodyName = register("DMSans-Regular")

    private static func register(_ name: String) -> String? {
        guard let url = Bundle.main.url(forResource: "Cime-" + name, withExtension: "ttf") else { return nil }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        return name
    }

    static func heading(_ size: CGFloat) -> Font {
        guard let headingName else { return .system(size: size, weight: .bold) }
        return .custom(headingName, size: size)
    }

    static func body(_ size: CGFloat) -> Font {
        guard let bodyName else { return .system(size: size) }
        return .custom(bodyName, size: size)
    }
}
