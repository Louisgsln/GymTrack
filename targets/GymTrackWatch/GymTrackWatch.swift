import SwiftUI
import WatchConnectivity

final class WatchStore: NSObject, ObservableObject, WCSessionDelegate {
    static let key = "gymtrack.snapshot"
    @Published var snapshot = GymSnapshot(UserDefaults.standard.string(forKey: WatchStore.key))
    @Published var lastActionFeedback: String?

    override init() {
        super.init()
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
    }

    func session(_ session: WCSession, activationDidCompleteWith _: WCSessionActivationState, error _: Error?) {
        accept(session.receivedApplicationContext)
    }

    func session(_: WCSession, didReceiveApplicationContext context: [String: Any]) { accept(context) }

    func dispatchQuickAction(_ deepLink: String, feedback: String) {
        let payload: [String: Any] = [
            "quickAction": deepLink,
            "timestamp": Date().timeIntervalSince1970
        ]
        if WCSession.isSupported() {
            let session = WCSession.default
            if session.isReachable {
                session.sendMessage(payload, replyHandler: nil, errorHandler: nil)
            } else if session.activationState == .activated {
                session.transferUserInfo(payload)
            }
        }
        DispatchQueue.main.async {
            self.lastActionFeedback = feedback
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
                if self.lastActionFeedback == feedback {
                    self.lastActionFeedback = nil
                }
            }
        }
    }

    private func accept(_ context: [String: Any]) {
        guard let data = context[Self.key] as? String else { return }
        DispatchQueue.main.async { UserDefaults.standard.set(data, forKey: Self.key); self.snapshot = GymSnapshot(data) }
    }
}

@main struct GymTrackWatch: App {
    @StateObject private var store = WatchStore()
    @Environment(\.openURL) private var openURL

    private func trigger(_ deepLink: String, feedback: String) {
        store.dispatchQuickAction(deepLink, feedback: feedback)
        if let url = URL(string: deepLink) {
            openURL(url)
        }
    }

    var body: some Scene { WindowGroup {
        TabView {
            ForEach(["train", "energy", "water", "steps"], id: \.self) { kind in
                TimelineView(.periodic(from: .now, by: kind == "train" ? 1 : 60)) { context in
                    let data = store.snapshot, entry = data.reading(kind, at: context.date)
                    ZStack {
                        data.background.ignoresSafeArea()
                        Circle().stroke(data.track, lineWidth: 3)
                        if let ratio = entry.progress {
                            Circle()
                                .trim(from: 0, to: min(1, max(0, ratio)))
                                .stroke(data.progressTint, style: StrokeStyle(lineWidth: 4, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                        }
                        VStack(spacing: 4) {
                            Text(entry.title).font(GymType.heading(12)).foregroundStyle(data.accent)
                            Text(entry.value).font(GymType.heading(27)).monospacedDigit()
                                .lineLimit(1).minimumScaleFactor(0.6).foregroundStyle(data.ink)
                            Text(entry.detail).font(GymType.body(11)).lineLimit(2).foregroundStyle(data.muted)

                            if kind == "water" {
                                Button {
                                    trigger("gymtrack://water/add?ml=250", feedback: "+250 ml")
                                } label: {
                                    Text("+250 ml")
                                        .font(GymType.heading(11))
                                        .foregroundStyle(data.accentInk)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 4)
                                        .background(data.accent, in: Capsule())
                                }
                                .buttonStyle(.plain)
                            } else if kind == "train" {
                                HStack(spacing: 6) {
                                    Button {
                                        trigger("gymtrack://train?action=rest", feedback: data.label("Repos", "Rest"))
                                    } label: {
                                        Text(data.label("Repos", "Rest"))
                                            .font(GymType.heading(10))
                                            .foregroundStyle(data.ink)
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 4)
                                            .background(data.surface, in: Capsule())
                                    }
                                    .buttonStyle(.plain)

                                    Button {
                                        trigger("gymtrack://train", feedback: data.label("Séance", "Workout"))
                                    } label: {
                                        Text(data.label("Séance", "Train"))
                                            .font(GymType.heading(10))
                                            .foregroundStyle(data.accentInk)
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 4)
                                            .background(data.accent, in: Capsule())
                                    }
                                    .buttonStyle(.plain)
                                }
                            }

                            if let feedback = store.lastActionFeedback {
                                Text(feedback)
                                    .font(GymType.body(10))
                                    .foregroundStyle(data.accent)
                            }
                        }.multilineTextAlignment(.center).padding(12)
                    }.padding(7).background(store.snapshot.background)
                }
            }
        }.tabViewStyle(.page)
    }}
}
