import GymPlan
import SwiftUI

/// Your workout streak: days in a row with a workout (from Apple Health, which
/// includes Apple Watch workouts, or timed in Stride) or with the day's plan
/// ticked off.
///
/// - Rest days in the plan don't break the streak (and don't add to it) unless
///   you were active on them, in which case they count.
/// - Today only adds once you've done something; until midnight, a streak that
///   ran up to yesterday is still alive.
struct StreakInfo: Equatable {
    var current: Int
    var best: Int
    var activeToday: Bool

    static func compute(activeDays: Set<Date>, today: Date = .now, calendar: Calendar = .current) -> StreakInfo {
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

        // Best streak over the days we know about.
        var best = current
        for day in activeDays {
            // Only start counting at the last day of a run.
            guard let next = calendar.date(byAdding: .day, value: 1, to: day),
                  !activeDays.contains(next) else { continue }
            best = max(best, run(endingAt: day))
        }
        return StreakInfo(current: current, best: best, activeToday: activeToday)
    }
}

extension StreakInfo {
    /// The streak from every source: Health (including Apple Watch), the timer and finished plans.
    @MainActor
    static func current(health: HealthManager, workouts: WorkoutStore, planner: PlannerStore) -> StreakInfo {
        let calendar = Calendar.current
        var days = health.connected ? health.workoutDays : []
        days.formUnion(workouts.workouts.map { calendar.startOfDay(for: $0.start) })
        if let running = workouts.activeStart { days.insert(calendar.startOfDay(for: running)) }
        days.formUnion(planner.planDoneDates.map { calendar.startOfDay(for: $0) })
        return compute(activeDays: days)
    }
}

/// The streak card on Today.
struct StreakCard: View {
    let streak: StreakInfo
    @AppStorage("bestStreak") private var savedBest = 0

    private var best: Int { max(savedBest, streak.best) }

    var body: some View {
        Card {
            HStack(spacing: 14) {
                ZStack {
                    Circle()
                        .fill(streak.current > 0
                              ? AnyShapeStyle(LinearGradient(colors: [.yellow, .orange, .red], startPoint: .top, endPoint: .bottom))
                              : AnyShapeStyle(Color(.tertiarySystemFill)))
                    Image(systemName: "flame.fill")
                        .font(.system(size: 26, weight: .bold))
                        .foregroundStyle(streak.current > 0 ? .white : .secondary)
                        .symbolEffect(.bounce, value: streak.current)
                }
                .frame(width: 56, height: 56)

                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text("\(streak.current)")
                            .font(.system(.largeTitle, design: .rounded).bold())
                            .monospacedDigit()
                            .contentTransition(.numericText())
                        Text("day streak")
                            .font(.headline)
                            .foregroundStyle(.secondary)
                    }
                    Text(message)
                        .font(.subheadline)
                        .foregroundStyle(streak.activeToday || streak.current == 0 ? Color.secondary : Color.orange)
                }
                Spacer(minLength: 0)
                VStack(spacing: 0) {
                    Text("\(best)")
                        .font(.system(.title3, design: .rounded).bold())
                        .monospacedDigit()
                    Text("best")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .animation(.snappy, value: streak)
        .onAppear(perform: saveBest)
        .onChange(of: streak) { _, _ in saveBest() }
    }

    private var message: String {
        switch (streak.current, streak.activeToday) {
        case (0, _): "Work out today to start a streak."
        case (_, true): "Today counts. Keep it going tomorrow!"
        default: "Work out today to keep it going."
        }
    }

    /// Remembers the best streak, so it survives older workouts dropping out of the 120-day window.
    private func saveBest() {
        if streak.best > savedBest { savedBest = streak.best }
    }
}
