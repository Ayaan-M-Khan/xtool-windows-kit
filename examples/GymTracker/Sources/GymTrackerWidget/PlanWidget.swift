import WidgetKit
import SwiftUI
import GymPlan

@main struct GymTrackerWidgets: WidgetBundle {
    var body: some Widget {
        TodayPlanWidget()
    }
}

/// Shows today's workout from the weekly plan on the Home Screen and Lock Screen.
struct TodayPlanWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: SharedStreak.widgetKind, provider: PlanProvider()) { entry in
            PlanWidgetView(entry: entry)
                .containerBackground(for: .widget) { Color(.systemBackground) }
        }
        .configurationDisplayName("Today's Workout")
        .description("Your workout plan for today and your streak.")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge,
            .accessoryRectangular, .accessoryInline,
        ])
    }
}

struct PlanEntry: TimelineEntry {
    let date: Date
    /// nil when the widget can't read the app's data (no App Group, or the app hasn't run yet).
    var streak: StreakInfo? = nil
    var plan: DayPlan { DayPlan.forDate(date) }

    /// Works the streak out for `date` from the days the app last shared.
    static func make(_ date: Date, shared: (days: Set<Date>, best: Int)? = SharedStreak.load()) -> PlanEntry {
        guard let shared else { return PlanEntry(date: date) }
        var streak = StreakInfo.compute(activeDays: shared.days, today: date)
        streak.best = max(streak.best, shared.best)
        return PlanEntry(date: date, streak: streak)
    }
}

struct PlanProvider: TimelineProvider {
    func placeholder(in context: Context) -> PlanEntry {
        PlanEntry(date: .now, streak: StreakInfo(current: 5, best: 12, activeToday: true))
    }

    func getSnapshot(in context: Context, completion: @escaping (PlanEntry) -> Void) {
        completion(context.isPreview && SharedStreak.load() == nil ? placeholder(in: context) : .make(.now))
    }

    /// The plan and the streak only change at midnight or when the app saves new
    /// data (it then asks WidgetKit to reload), so give today's entry plus one for
    /// each of the next few midnights and ask again after the last one.
    func getTimeline(in context: Context, completion: @escaping (Timeline<PlanEntry>) -> Void) {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: .now)
        let shared = SharedStreak.load()
        var entries = [PlanEntry.make(.now, shared: shared)]
        for offset in 1...3 {
            if let day = calendar.date(byAdding: .day, value: offset, to: today) {
                entries.append(.make(day, shared: shared))
            }
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

struct PlanWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: PlanEntry

    private var plan: DayPlan { entry.plan }
    private var weekday: String { entry.date.formatted(.dateTime.weekday(.wide)).uppercased() }
    private var icon: String { plan.isRest ? "figure.cooldown" : "dumbbell.fill" }

    var body: some View {
        switch family {
        case .accessoryInline:
            if let streak = entry.streak, streak.current > 0 {
                Label("\(plan.name) · \(streak.current)-day streak", systemImage: "flame.fill")
            } else {
                Label(plan.name, systemImage: icon)
            }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Label(plan.name, systemImage: icon)
                    .font(.headline)
                    .widgetAccentable()
                Text(plan.focus)
                    .font(.caption)
                if let streak = entry.streak {
                    Label("\(streak.current)-day streak", systemImage: "flame.fill")
                        .font(.caption)
                } else {
                    Text("\(plan.exercises.count) exercises")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .systemSmall:
            small
        default:
            list(limit: family == .systemLarge ? 8 : 3)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(weekday)
                .font(.caption2.bold())
                .foregroundStyle(Brand.green)
            Text(plan.name)
                .font(.headline)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Text(plan.focus)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                Image(systemName: icon)
                    .font(.title3)
                    .foregroundStyle(Brand.green)
                Spacer(minLength: 4)
                if let streak = entry.streak { StreakBadge(streak: streak) }
            }
            Spacer(minLength: 0)
            header
            Text("\(plan.exercises.count) exercises")
                .font(.caption2.bold())
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func list(limit: Int) -> some View {
        let shown = plan.exercises.prefix(limit)
        let more = plan.exercises.count - shown.count
        return VStack(alignment: .leading, spacing: family == .systemLarge ? 10 : 5) {
            HStack(alignment: .top) {
                header
                Spacer()
                if let streak = entry.streak {
                    StreakBadge(streak: streak, showsBest: family == .systemLarge)
                } else {
                    Image(systemName: icon)
                        .font(.title3)
                        .foregroundStyle(Brand.green)
                }
            }
            if family == .systemLarge { Divider() }
            ForEach(shown) { exercise in
                HStack {
                    Circle()
                        .fill(Brand.green)
                        .frame(width: 6, height: 6)
                    Text(exercise.name)
                        .font(.subheadline)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    Text(exercise.detail)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .monospacedDigit()
                        .lineLimit(1)
                }
            }
            if more > 0 {
                Text("+\(more) more")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if family == .systemLarge { Spacer(minLength: 0) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// A flame with the streak, orange when today still needs a workout to keep it.
struct StreakBadge: View {
    let streak: StreakInfo
    var showsBest = false

    var body: some View {
        VStack(alignment: .trailing, spacing: 1) {
            HStack(spacing: 3) {
                Image(systemName: "flame.fill")
                    .foregroundStyle(streak.current > 0
                                     ? AnyShapeStyle(LinearGradient(colors: [.yellow, .orange, .red], startPoint: .top, endPoint: .bottom))
                                     : AnyShapeStyle(.tertiary))
                Text("\(streak.current)")
                    .font(.system(.headline, design: .rounded).bold())
                    .monospacedDigit()
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(.orange.opacity(streak.current > 0 ? 0.15 : 0.06), in: Capsule())
            Text(caption)
                .font(.caption2)
                .foregroundStyle(streak.current > 0 && !streak.activeToday ? Color.orange : Color.secondary)
                .lineLimit(1)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(streak.current)-day streak, best \(streak.best)")
    }

    private var caption: String {
        if showsBest { return "best \(streak.best)" }
        if streak.current > 0 && !streak.activeToday { return "today?" }
        return streak.current == 1 ? "day" : "days"
    }
}