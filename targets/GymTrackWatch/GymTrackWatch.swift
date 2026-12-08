import SwiftUI
import WatchConnectivity

final class WatchStore: NSObject, ObservableObject, WCSessionDelegate {
    static let key = "gymtrack.snapshot"
    @Published var snapshot = GymSnapshot(UserDefaults.standard.string(forKey: WatchStore.key))
    override init() {
        super.init()
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
    }

    func session(_ session: WCSession, activationDidCompleteWith _: WCSessionActivationState, error _: Error?) {
        accept(session.receivedApplicationContext)
    }

    func session(_: WCSession, didReceiveApplicationContext context: [String: Any]) { accept(context) }
    private func accept(_ context: [String: Any]) {
        guard let data = context[Self.key] as? String else { return }
        DispatchQueue.main.async { UserDefaults.standard.set(data, forKey: Self.key); self.snapshot = GymSnapshot(data) }
    }
}

@main struct GymTrackWatch: App {
    @StateObject private var store = WatchStore()
    var body: some Scene { WindowGroup {
        TabView {
            ForEach(["train", "energy", "water", "steps"], id: \.self) { kind in
                TimelineView(.periodic(from: .now, by: kind == "train" ? 1 : 60)) { context in
                    let data = store.snapshot, entry = data.reading(kind, at: context.date)
                    ZStack {
                        data.background.ignoresSafeArea()
                        Circle().stroke(data.ink.opacity(0.13), lineWidth: 3)
                        if let ratio = entry.progress { Circle().trim(from: 0, to: min(1, max(0, ratio))).stroke(data.accent, style: StrokeStyle(lineWidth: 4, lineCap: .round)).rotationEffect(.degrees(-90)) }
                        VStack(spacing: 4) {
                            Text(entry.title).font(GymType.ui(13))
                            Text(entry.value).font(GymType.number(29)).minimumScaleFactor(0.6)
                            Text(entry.detail).font(GymType.ui(11)).lineLimit(2)
                        }.foregroundStyle(data.ink).multilineTextAlignment(.center).padding(12)
                    }.padding(7).background(store.snapshot.background)
                }
            }
        }.tabViewStyle(.page)
    }}
}
