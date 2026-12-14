import ExpoModulesCore
import WatchConnectivity
import WidgetKit

private let group = "group.app.gymtrack.mobile"
private let storageKey = "gymtrack.snapshot"

private final class WatchDelivery: NSObject, WCSessionDelegate {
    static let shared = WatchDelivery()
    private var pendingClear = false

    func send() {
        pendingClear = false
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        if session.activationState != .activated { session.activate(); return }
        guard session.isPaired, session.isWatchAppInstalled,
              let value = UserDefaults(suiteName: group)?.string(forKey: storageKey) else { return }
        try? session.updateApplicationContext([storageKey: value])
    }

    func clear() {
        pendingClear = true
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        if session.activationState != .activated { session.activate(); return }
        pendingClear = false
        guard session.isPaired, session.isWatchAppInstalled else { return }
        try? session.updateApplicationContext([storageKey: ""])
    }

    func session(_: WCSession, activationDidCompleteWith state: WCSessionActivationState, error _: Error?) {
        guard state == .activated else { return }
        if pendingClear {
            clear()
        } else {
            send()
        }
    }

    func sessionDidBecomeInactive(_: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    func sessionWatchStateDidChange(_: WCSession) {
        if pendingClear {
            clear()
        } else {
            send()
        }
    }
}

public final class GymTrackCompanionsModule: Module {
    public func definition() -> ModuleDefinition {
        Name("GymTrackCompanions")
        AsyncFunction("publish") { (payload: String) in
            guard let defaults = UserDefaults(suiteName: group) else { return }
            defaults.set(payload, forKey: storageKey)
            WidgetCenter.shared.reloadAllTimelines()
            WatchDelivery.shared.send()
        }
        AsyncFunction("clearSnapshot") {
            guard let defaults = UserDefaults(suiteName: group) else { return }
            defaults.removeObject(forKey: storageKey)
            defaults.synchronize()
            WidgetCenter.shared.reloadAllTimelines()
            WatchDelivery.shared.clear()
        }
    }
}
