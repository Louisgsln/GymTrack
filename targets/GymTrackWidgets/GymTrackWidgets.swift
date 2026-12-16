import SwiftUI
import WidgetKit

struct GymEntry: TimelineEntry { let date: Date; let snapshot: GymSnapshot }
struct GymProvider: TimelineProvider {
    func placeholder(in _: Context) -> GymEntry { GymEntry(date: .now, snapshot: GymSnapshot(nil)) }
    func getSnapshot(in _: Context, completion: @escaping (GymEntry) -> Void) { completion(entry()) }
    func getTimeline(in _: Context, completion: @escaping (Timeline<GymEntry>) -> Void) {
        let now = Date(), midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86400))
        completion(Timeline(entries: [entry()], policy: .after(min(midnight, now.addingTimeInterval(900)))))
    }

    private func entry() -> GymEntry { GymEntry(date: .now, snapshot: GymSnapshot(UserDefaults(suiteName: "group.app.gymtrack.mobile")?.string(forKey: "gymtrack.snapshot"))) }
}

struct GymWidgetView: View {
    @Environment(\.widgetFamily) var family
    let kind: String; let entry: GymEntry
    var body: some View {
        let data = entry.snapshot, value = data.reading(kind, at: entry.date)
        VStack(alignment: .leading, spacing: 6) {
            if kind == "actions" {
                Text(data.label("Actions rapides", "Quick actions")).font(GymType.heading(14))
                if family == .systemSmall {
                    Label(data.label("Ajouter au journal", "Log food"), systemImage: "plus.circle")
                        .font(GymType.heading(15)).foregroundStyle(data.accent)
                } else {
                    HStack {
                        action("book", "Journal", "Diary", "gymtrack://diary?action=quick-add")
                        action("barcode.viewfinder", "Scanner", "Scan", "gymtrack://diary?action=barcode")
                        action("drop", "Eau", "Water", "gymtrack://today?action=log-water")
                        action("figure.strengthtraining.traditional", "Séance", "Workout", "gymtrack://train")
                    }
                }
            } else {
                Label(value.title, systemImage: kind == "energy" ? "fork.knife" : kind == "water" ? "drop" : "calendar")
                    .font(GymType.heading(14)).foregroundStyle(data.accent)
                Text(value.value).font(GymType.heading(29)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                Text(value.detail).font(GymType.body(12)).foregroundStyle(data.muted)
                if let ratio = value.progress { ProgressView(value: min(1, max(0, ratio))).tint(data.progressTint) }
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).foregroundStyle(data.ink)
            .containerBackground(for: .widget) { data.background }
            .widgetURL(URL(string: kind == "energy" || kind == "actions" ? "gymtrack://diary?action=quick-add" : kind == "water" ? "gymtrack://today?action=log-water" : "gymtrack://train"))
    }

    func action(_ icon: String, _ fr: String, _ en: String, _ route: String) -> some View {
        Link(destination: URL(string: route)!) {
            VStack(spacing: 6) {
                Image(systemName: icon).foregroundStyle(entry.snapshot.accent)
                Text(entry.snapshot.label(fr, en)).font(GymType.heading(11)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 10)
            .background(entry.snapshot.surface, in: RoundedRectangle(cornerRadius: 12))
        }
    }
}

private protocol GymWidget: Widget {
    static var kind: String { get }
    static var title: String { get }
    static var descriptionText: String { get }
}

extension GymWidget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "app.gymtrack." + Self.kind, provider: GymProvider()) { entry in
            GymWidgetView(kind: Self.kind, entry: entry)
        }
        .configurationDisplayName(Self.title)
        .description(Self.descriptionText)
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

private struct EnergyWidget: GymWidget {
    static let kind = "energy"
    static let title = String(localized: "widget.calories.title", defaultValue: "Cime · Calories")
    static let descriptionText = String(localized: "widget.calories.description", defaultValue: "Track your daily calories and remaining energy budget.")
}

private struct WaterWidget: GymWidget {
    static let kind = "water"
    static let title = String(localized: "widget.water.title", defaultValue: "Cime · Hydration")
    static let descriptionText = String(localized: "widget.water.description", defaultValue: "Monitor your daily water intake at a glance.")
}

private struct StreakWidget: GymWidget {
    static let kind = "streak"
    static let title = String(localized: "widget.streak.title", defaultValue: "Cime · Consistency")
    static let descriptionText = String(localized: "widget.streak.description", defaultValue: "Keep up your workout streak and weekly training rhythm.")
}

private struct QuickActionsWidget: GymWidget {
    static let kind = "actions"
    static let title = String(localized: "widget.actions.title", defaultValue: "Cime · Quick Actions")
    static let descriptionText = String(localized: "widget.actions.description", defaultValue: "Log food, scan barcodes, add water, or start a workout in one tap.")
}

@main
struct GymWidgets: WidgetBundle {
    var body: some Widget {
        EnergyWidget()
        WaterWidget()
        StreakWidget()
        QuickActionsWidget()
    }
}
