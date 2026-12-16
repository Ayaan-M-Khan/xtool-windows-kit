import GymPlan
import SwiftUI

/// A rounded card on the grouped background.
struct Card<Content: View>: View {
    var padding: CGFloat = 16
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) { content }
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}

struct CardHeader: View {
    let title: String
    let icon: String
    var color: Color = Brand.green
    var trailing: String? = nil

    var body: some View {
        HStack {
            Label(title, systemImage: icon)
                .font(.headline)
                .foregroundStyle(color)
            Spacer()
            if let trailing {
                Text(trailing)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
    }
}

struct StatTile: View {
    let icon: String
    let color: Color
    let value: String
    let unit: String
    let label: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(color)
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(value)
                    .font(.system(.title2, design: .rounded).bold())
                    .monospacedDigit()
                Text(unit)
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
            }
            Text(label)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

struct ProgressRing: View {
    let progress: Double
    var color: Color = Brand.green
    var lineWidth: CGFloat = 7

    var body: some View {
        ZStack {
            Circle().stroke(color.opacity(0.2), lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: max(0.001, min(progress, 1)))
                .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.snappy, value: progress)
        }
    }
}

struct CheckButton: View {
    let done: Bool
    var color: Color = Brand.green
    let action: () -> Void

    var body: some View {
        Button {
            withAnimation(.snappy) { action() }
        } label: {
            Image(systemName: done ? "checkmark.circle.fill" : "circle")
                .font(.title2)
                .foregroundStyle(done ? color : Color.secondary.opacity(0.6))
                .contentTransition(.symbolEffect(.replace))
        }
        .buttonStyle(.borderless)
        .sensoryFeedback(.selection, trigger: done)
    }
}

/// An exercise in today's plan.
struct ExerciseRow: View {
    let exercise: Exercise
    let done: Bool
    let toggle: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            CheckButton(done: done, action: toggle)
            VStack(alignment: .leading, spacing: 2) {
                Text(exercise.name)
                    .strikethrough(done)
                    .foregroundStyle(done ? .secondary : .primary)
                Text(exercise.detail)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            Spacer()
        }
        .contentShape(Rectangle())
        .onTapGesture { withAnimation(.snappy) { toggle() } }
    }
}

/// A task with its list, due date and reminder.
struct TaskRow: View {
    let item: TodoItem
    let toggle: () -> Void
    let open: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            CheckButton(done: item.done, color: item.category.color, action: toggle)
            VStack(alignment: .leading, spacing: 4) {
                Text(item.title)
                    .strikethrough(item.done)
                    .foregroundStyle(item.done ? .secondary : .primary)
                HStack(spacing: 8) {
                    Label(item.category.title, systemImage: item.category.icon)
                        .font(.caption.bold())
                        .foregroundStyle(item.category.color)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(item.category.color.opacity(0.13), in: Capsule())
                    if let due = item.dueText {
                        Label(due, systemImage: "calendar")
                            .font(.caption)
                            .foregroundStyle(item.isOverdue ? .red : .secondary)
                    }
                    if item.remind && item.due != nil && !item.done {
                        Image(systemName: "bell.fill")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
                .labelStyle(.titleAndIcon)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
        .onTapGesture(perform: open)
    }
}

/// A row of filter chips: All, Gym, Work, Personal.
struct CategoryChips: View {
    @Binding var selection: TaskCategory?
    let counts: [TaskCategory: Int]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip(nil, "All", "tray.full.fill", .primary, counts.values.reduce(0, +))
                ForEach(TaskCategory.allCases) { cat in
                    chip(cat, cat.title, cat.icon, cat.color, counts[cat] ?? 0)
                }
            }
        }
    }

    private func chip(_ value: TaskCategory?, _ title: String, _ icon: String, _ color: Color, _ count: Int) -> some View {
        let on = selection == value
        return Button {
            withAnimation(.snappy) { selection = value }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: icon)
                Text(title)
                Text("\(count)")
                    .font(.caption.bold())
                    .opacity(on ? 0.85 : 0.6)
            }
            .font(.subheadline.weight(.semibold))
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .foregroundStyle(on ? (value == nil ? Color(.systemBackground) : .white) : color)
            .background(on ? AnyShapeStyle(value?.color ?? .primary) : AnyShapeStyle(Color(.secondarySystemGroupedBackground)), in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Activity

/// Three nested rings: move (calories), exercise (minutes) and steps, each against its goal.
struct ActivityRings: View {
    let move: Double
    let exercise: Double
    let steps: Double
    var lineWidth: CGFloat = 13

    var body: some View {
        ZStack {
            ring(move, Brand.move, inset: 0)
            ring(exercise, Brand.exercise, inset: lineWidth + 3)
            ring(steps, Brand.steps, inset: (lineWidth + 3) * 2)
        }
    }

    private func ring(_ progress: Double, _ color: Color, inset: CGFloat) -> some View {
        ZStack {
            Circle().stroke(color.opacity(0.18), lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: max(0.001, min(progress, 1)))
                .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.smooth(duration: 0.8), value: progress)
        }
        .padding(inset + lineWidth / 2)
    }
}

/// One line of the activity legend: "Move  320 / 500 kcal".
struct ActivityLegendRow: View {
    let title: String
    let color: Color
    let value: Double?
    let goal: Double
    let unit: String

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text(value.map { $0.formatted(.number.precision(.fractionLength(0))) } ?? "–")
                    .font(.system(.title3, design: .rounded).bold())
                    .foregroundStyle(color)
                    .monospacedDigit()
                Text("/\(goal.formatted(.number.precision(.fractionLength(0)))) \(unit)")
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
                    .monospacedDigit()
            }
        }
    }
}

/// "Synced 2 min ago" with a refresh button, or the reason it failed.
struct SyncStatus: View {
    @EnvironmentObject private var health: HealthManager

    var body: some View {
        HStack(spacing: 6) {
            if health.syncing {
                ProgressView().controlSize(.mini)
                Text("Syncing with Health…")
            } else if let error = health.syncError ?? health.lastError {
                Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.orange)
                Text(error).lineLimit(2)
            } else if let date = health.lastSynced {
                Image(systemName: "checkmark.icloud.fill").foregroundStyle(Brand.green)
                Text("Synced with Health \(date, format: .relative(presentation: .named))")
            } else {
                Image(systemName: "heart.fill").foregroundStyle(.pink)
                Text("Apple Health")
            }
            Spacer(minLength: 4)
            Button {
                Task { await health.refresh() }
            } label: {
                Image(systemName: "arrow.clockwise")
            }
            .buttonStyle(.borderless)
            .disabled(health.syncing)
        }
        .font(.caption)
        .foregroundStyle(.secondary)
    }
}

/// Monday-to-Sunday dots, filled on days with a workout.
struct WeekStrip: View {
    let workoutDays: Set<Date>

    var body: some View {
        let calendar = Calendar.current
        let start = calendar.dateInterval(of: .weekOfYear, for: .now)?.start ?? .now
        HStack(spacing: 0) {
            ForEach(0..<7, id: \.self) { offset in
                let day = calendar.date(byAdding: .day, value: offset, to: start) ?? start
                let done = workoutDays.contains(calendar.startOfDay(for: day))
                let isToday = calendar.isDateInToday(day)
                VStack(spacing: 6) {
                    Text(day.formatted(.dateTime.weekday(.narrow)))
                        .font(.caption2.bold())
                        .foregroundStyle(isToday ? Brand.green : .secondary)
                    ZStack {
                        Circle()
                            .fill(done ? AnyShapeStyle(Brand.gradient) : AnyShapeStyle(Color(.tertiarySystemFill)))
                        if done {
                            Image(systemName: "checkmark")
                                .font(.caption.bold())
                                .foregroundStyle(.white)
                        }
                    }
                    .frame(width: 30, height: 30)
                    .overlay {
                        if isToday { Circle().stroke(Brand.green, lineWidth: 2).padding(-3) }
                    }
                }
                .frame(maxWidth: .infinity)
            }
        }
    }
}
