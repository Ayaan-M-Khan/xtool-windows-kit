import GymPlan
import SwiftUI
import WidgetKit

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
    /// Also hands the streak to the widget, and refreshes the widget when it changed.
    private func saveBest() {
        if streak.best > savedBest { savedBest = streak.best }
        if SharedStreak.save(days: streak.days, best: best) {
            WidgetCenter.shared.reloadTimelines(ofKind: SharedStreak.widgetKind)
        }
    }
}
