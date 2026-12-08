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
                Text(data.label("Actions rapides", "Quick actions")).font(GymType.ui(14))
                if family == .systemSmall {
                    Label(data.label("Ajouter au journal", "Log food"), systemImage: "plus.circle").font(GymType.ui(15))
                } else {
                    HStack { action("book", "Journal", "Diary", "gymtrack://diary?action=quick-add"); action("barcode.viewfinder", "Scanner", "Scan", "gymtrack://diary?action=barcode"); action("drop", "Eau", "Water", "gymtrack://today?action=log-water"); action("figure.strengthtraining.traditional", "Séance", "Workout", "gymtrack://train") }
                }
            } else {
                Label(value.title, systemImage: kind == "energy" ? "fork.knife" : kind == "water" ? "drop" : "calendar").font(GymType.ui(14))
                Text(value.value).font(GymType.number(29)).minimumScaleFactor(0.6)
                Text(value.detail).font(GymType.ui(12))
                if let ratio = value.progress { ProgressView(value: min(1, max(0, ratio))).tint(data.accent) }
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).foregroundStyle(data.ink)
            .containerBackground(for: .widget) { data.background }
            .widgetURL(URL(string: kind == "energy" || kind == "actions" ? "gymtrack://diary?action=quick-add" : kind == "water" ? "gymtrack://today?action=log-water" : "gymtrack://train"))
    }

    func action(_ icon: String, _ fr: String, _ en: String, _ route: String) -> some View {
        Link(destination: URL(string: route)!) { VStack { Image(systemName: icon); Text(entry.snapshot.label(fr, en)).font(GymType.ui(11)) }.frame(maxWidth: .infinity) }
    }
}

struct GymWidget: Widget {
    let id: String; let name: LocalizedStringKey
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "app.gymtrack." + id, provider: GymProvider()) { GymWidgetView(kind: id, entry: $0) }
            .configurationDisplayName(name).supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main struct GymWidgets: WidgetBundle { var body: some Widget {
    GymWidget(id: "energy", name: "GymTrack · Nutrition")
    GymWidget(id: "water", name: "GymTrack · Hydratation")
    GymWidget(id: "streak", name: "GymTrack · Régularité")
    GymWidget(id: "actions", name: "GymTrack · Actions")
}}
