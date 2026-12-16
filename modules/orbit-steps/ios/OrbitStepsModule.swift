import ExpoModulesCore
import Foundation
import HealthKit

public final class OrbitStepsModule: Module {
    private static let store = HKHealthStore()

    public func definition() -> ModuleDefinition {
        Name("OrbitSteps")

        AsyncFunction("getAvailability") { () -> String in
            HKHealthStore.isHealthDataAvailable() ? "available" : "unavailable"
        }

        AsyncFunction("requestAccess") { () async throws -> Bool in
            guard HKHealthStore.isHealthDataAvailable() else { return false }
            do {
                try await Self.store.requestAuthorization(
                    toShare: [],
                    read: [HKQuantityType(.stepCount)]
                )
                // HealthKit confirms completion but keeps the read decision private.
                return true
            } catch {
                throw Exception(name: "StepsAuthorization", description: "Health authorization failed.")
            }
        }

        AsyncFunction("readSteps") { (startDate: String, endDate: String) async throws -> [[String: Any]] in
            guard HKHealthStore.isHealthDataAvailable() else {
                throw Exception(name: "StepsUnavailable", description: "Health is unavailable.")
            }
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = .current
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.calendar = calendar
            formatter.timeZone = calendar.timeZone
            formatter.dateFormat = "yyyy-MM-dd"
            formatter.isLenient = false

            guard let first = formatter.date(from: startDate),
                  let last = formatter.date(from: endDate),
                  formatter.string(from: first) == startDate,
                  formatter.string(from: last) == endDate,
                  let distance = calendar.dateComponents([.day], from: first, to: last).day,
                  (0..<30).contains(distance),
                  let end = calendar.dateInterval(of: .day, for: last)?.end else {
                throw Exception(name: "StepsDateRange", description: "Expected one to thirty local days.")
            }

            // HealthKit merges overlapping sources (e.g. Garmin and iPhone).
            // Use calendar-day intervals so DST changes preserve local midnight.
            let period = HKQuery.predicateForSamples(withStart: first, end: end)
            let query = HKStatisticsCollectionQueryDescriptor(
                predicate: .quantitySample(type: HKQuantityType(.stepCount), predicate: period),
                options: .cumulativeSum,
                anchorDate: first,
                intervalComponents: DateComponents(day: 1)
            )
            let statistics: HKStatisticsCollection
            do {
                statistics = try await query.result(for: Self.store)
            } catch let error as HKError where error.code == .errorNoData {
                return []
            } catch {
                throw Exception(name: "StepsRead", description: "Health step totals are unavailable.")
            }

            var result: [[String: Any]] = []
            for offset in 0...distance {
                // A missing sum can mean no samples or no permission. Never
                // replace a saved total with zero unless HealthKit reports zero.
                guard let day = calendar.date(byAdding: .day, value: offset, to: first),
                      let sum = statistics.statistics(for: day)?.sumQuantity(),
                      let steps = Int(exactly: sum.doubleValue(for: .count()).rounded()),
                      steps >= 0 else { continue }
                result.append(["diaryDate": formatter.string(from: day), "steps": steps])
            }
            return result
        }
    }
}
