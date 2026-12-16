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
        StaticConfiguration(kind: "TodayPlan", provider: PlanProvider()) { entry in
            PlanWidgetView(entry: entry)
                .containerBackground(for: .widget) { Color(.systemBackground) }
        }
        .configurationDisplayName("Today's Workout")
        .description("Your workout plan for today.")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge,
            .accessoryRectangular, .accessoryInline,
        ])
    }
}

struct PlanEntry: TimelineEntry {
    let date: Date
    var plan: DayPlan { DayPlan.forDate(date) }
}

struct PlanProvider: TimelineProvider {
    func placeholder(in context: Context) -> PlanEntry { PlanEntry(date: .now) }

    func getSnapshot(in context: Context, completion: @escaping (PlanEntry) -> Void) {
        completion(PlanEntry(date: .now))
    }

    /// The plan only changes at midnight, so give today's entry plus one for
    /// each of the next few midnights and ask again after the last one.
    func getTimeline(in context: Context, completion: @escaping (Timeline<PlanEntry>) -> Void) {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: .now)
        var entries = [PlanEntry(date: .now)]
        for offset in 1...3 {
            if let day = calendar.date(byAdding: .day, value: offset, to: today) {
                entries.append(PlanEntry(date: day))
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
            Label(plan.name, systemImage: icon)
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Label(plan.name, systemImage: icon)
                    .font(.headline)
                    .widgetAccentable()
                Text(plan.focus)
                    .font(.caption)
                Text("\(plan.exercises.count) exercises")
                    .font(.caption)
                    .foregroundStyle(.secondary)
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
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(Brand.green)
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
                Image(systemName: icon)
                    .font(.title3)
                    .foregroundStyle(Brand.green)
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
