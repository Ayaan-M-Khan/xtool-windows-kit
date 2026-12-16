import Foundation

/// Your workout streak: days in a row with a workout (from Apple Health, which
/// includes Apple Watch workouts, or timed in Stride) or with the day's plan
/// ticked off.
///
/// - Rest days in the plan don't break the streak (and don't add to it) unless
///   you were active on them, in which case they count.
/// - Today only adds once you've done something; until midnight, a streak that
///   ran up to yesterday is still alive.
public struct StreakInfo: Equatable, Sendable {
    public var current: Int
    public var best: Int
    public var activeToday: Bool
    /// The start-of-day dates it was worked out from (shared with the widget).
    public var days: Set<Date>

    public init(current: Int, best: Int, activeToday: Bool, days: Set<Date> = []) {
        self.current = current
        self.best = best
        self.activeToday = activeToday
        self.days = days
    }

    public static func compute(activeDays: Set<Date>, today: Date = .now, calendar: Calendar = .current) -> StreakInfo {
        let start = calendar.startOfDay(for: today)
        let activeToday = activeDays.contains(start)

        func run(endingAt end: Date, limit: Int = 400) -> Int {
            var count = 0
            var day = end
            for _ in 0..<limit {
                if activeDays.contains(day) {
                    count += 1
                } else if !DayPlan.forDate(day).isRest {
                    break
                }
                guard let previous = calendar.date(byAdding: .day, value: -1, to: day) else { break }
                day = previous
            }
            return count
        }

        let yesterday = calendar.date(byAdding: .day, value: -1, to: start) ?? start
        let current = activeToday ? run(endingAt: start) : run(endingAt: yesterday)

        // Best streak over the days we know about (only days up to today).
        var best = current
        for day in activeDays where day <= start {
            // Only start counting at the last day of a run.
            guard let next = calendar.date(byAdding: .day, value: 1, to: day),
                  !activeDays.contains(next) else { continue }
            best = max(best, run(endingAt: day))
        }
        return StreakInfo(current: current, best: best, activeToday: activeToday, days: activeDays)
    }
}

/// Passes the streak from the app to the widget through an App Group.
///
/// xtool renames App Groups when it signs with a free Apple ID (it adds your
/// team ID), so the real group name is read from the signed app's provisioning
/// profile instead of being written into the code.
public enum SharedStreak {
    public static let widgetKind = "TodayPlan"
    private static let daysKey = "streakDays"
    private static let bestKey = "bestStreak"

    /// The App Group this app or widget was signed with, if any.
    public static let groupID: String? = {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url),
              let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex),
              let plist = try? PropertyListSerialization.propertyList(
                  from: data.subdata(in: start.lowerBound..<end.upperBound), format: nil) as? [String: Any],
              let entitlements = plist["Entitlements"] as? [String: Any],
              let groups = entitlements["com.apple.security.application-groups"] as? [String]
        else { return nil }
        return groups.first
    }()

    private static var defaults: UserDefaults? { groupID.flatMap(UserDefaults.init(suiteName:)) }

    /// Saves the active days (the last 120) and the best streak. Returns true if anything changed.
    @discardableResult
    public static func save(days: Set<Date>, best: Int) -> Bool {
        guard let defaults else { return false }
        let cutoff = Date.now.addingTimeInterval(-120 * 86_400)
        let stamps = days.filter { $0 >= cutoff }.map(\.timeIntervalSince1970).sorted()
        let oldStamps = defaults.array(forKey: daysKey) as? [Double] ?? []
        let oldBest = defaults.integer(forKey: bestKey)
        guard stamps != oldStamps || best != oldBest else { return false }
        defaults.set(stamps, forKey: daysKey)
        defaults.set(best, forKey: bestKey)
        return true
    }

    /// What the app last saved, or nil if the widget can't reach the app's data.
    public static func load() -> (days: Set<Date>, best: Int)? {
        guard let defaults, let stamps = defaults.array(forKey: daysKey) as? [Double] else { return nil }
        return (Set(stamps.map(Date.init(timeIntervalSince1970:))), defaults.integer(forKey: bestKey))
    }
}
