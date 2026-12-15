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
    var color: Color = .green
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
    var color: Color = .green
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
    var color: Color = .green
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
