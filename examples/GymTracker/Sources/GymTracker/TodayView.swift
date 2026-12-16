import GymPlan
import SwiftUI

struct TodayView: View {
    @EnvironmentObject private var planner: PlannerStore
    @EnvironmentObject private var health: HealthManager
    @EnvironmentObject private var workoutStore: WorkoutStore
    @EnvironmentObject private var nav: AppNav
    @AppStorage(Goals.moveKey) private var moveGoal = Goals.move
    @AppStorage(Goals.exerciseKey) private var exerciseGoal = Goals.exercise
    @AppStorage(Goals.stepsKey) private var stepsGoal = Goals.steps
    @State private var showSettings = false
    @State private var editing: TodoItem?
    @State private var showPlan = true

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    Text(Date.now.formatted(.dateTime.weekday(.wide).month(.wide).day()).uppercased())
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.top, -8)
                    activityCard
                    StreakCard(streak: StreakInfo.current(health: health, workouts: workoutStore, planner: planner))
                    planCard
                    weekCard
                    dueCard
                    if health.connected {
                        workoutsCard
                    }
                }
                .padding(.horizontal)
                .padding(.bottom, 24)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle(greeting)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: {
                        Image(systemName: "gearshape.fill")
                    }
                    .accessibilityLabel("Settings")
                }
            }
            .refreshable { await health.refresh() }
            .sheet(isPresented: $showSettings) { SettingsView() }
            .sheet(item: $editing) { TaskEditor(item: $0, isNew: false) }
        }
    }

    private var greeting: String {
        switch Calendar.current.component(.hour, from: .now) {
        case 5..<12: "Good morning"
        case 12..<17: "Good afternoon"
        default: "Good evening"
        }
    }

    // MARK: Activity (Apple Health)

    @ViewBuilder
    private var activityCard: some View {
        if health.connected {
            Card {
                HStack(spacing: 18) {
                    ActivityRings(
                        move: (health.activeCalories ?? 0) / moveGoal,
                        exercise: (health.exerciseMinutes ?? 0) / exerciseGoal,
                        steps: (health.steps ?? 0) / stepsGoal)
                        .frame(width: 128, height: 128)
                    VStack(alignment: .leading, spacing: 8) {
                        ActivityLegendRow(title: "Move", color: Brand.move, value: health.activeCalories, goal: moveGoal, unit: "kcal")
                        ActivityLegendRow(title: "Exercise", color: Brand.exercise, value: health.exerciseMinutes, goal: exerciseGoal, unit: "min")
                        ActivityLegendRow(title: "Steps", color: Brand.steps, value: health.steps, goal: stepsGoal, unit: "")
                    }
                    Spacer(minLength: 0)
                }
                if let bpm = health.heartRate {
                    Label {
                        Text("Latest heart rate **\(Int(bpm)) bpm**")
                    } icon: {
                        Image(systemName: "heart.fill").foregroundStyle(.pink)
                    }
                    .font(.subheadline)
                }
                Divider()
                SyncStatus()
            }
        } else {
            Card {
                HStack(spacing: 14) {
                    Image(systemName: "heart.text.square.fill")
                        .font(.system(size: 40))
                        .foregroundStyle(.pink)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Connect Apple Health")
                            .font(.headline)
                        Text("See your steps, calories, exercise minutes, heart rate and Apple Watch workouts here. They update live.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }
                Button {
                    Task { await health.connect() }
                } label: {
                    Text("Connect").bold().frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .tint(.pink)
                if let error = health.lastError {
                    Text(error).font(.caption).foregroundStyle(.red)
                }
            }
        }
    }

    // MARK: Plan

    private var planCard: some View {
        let plan = planner.todayPlan
        let total = plan.exercises.count
        let done = planner.completedCount
        let complete = done == total
        return VStack(alignment: .leading, spacing: 0) {
            // Header on the brand gradient.
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(plan.isRest ? "TODAY · REST DAY" : "TODAY'S WORKOUT")
                            .font(.caption.bold())
                            .opacity(0.85)
                        Text(plan.name)
                            .font(.title.bold())
                        Text(complete ? "Plan complete! Great work." : plan.focus)
                            .font(.subheadline)
                            .opacity(0.9)
                    }
                    Spacer()
                    ZStack {
                        ProgressRing(progress: Double(done) / Double(max(total, 1)), color: .white, lineWidth: 6)
                        Text("\(done)/\(total)")
                            .font(.caption.bold())
                            .monospacedDigit()
                    }
                    .frame(width: 52, height: 52)
                }
                HStack(spacing: 10) {
                    Button {
                        if workoutStore.activeStart == nil { workoutStore.toggle() }
                        nav.tab = .workout
                    } label: {
                        Label(workoutStore.activeStart == nil ? "Start workout" : "Workout running",
                              systemImage: workoutStore.activeStart == nil ? "play.fill" : "timer")
                            .font(.subheadline.bold())
                            .padding(.horizontal, 14)
                            .padding(.vertical, 9)
                            .background(.white, in: Capsule())
                            .foregroundStyle(Brand.teal)
                    }
                    .buttonStyle(.plain)
                    Button {
                        withAnimation(.snappy) { showPlan.toggle() }
                    } label: {
                        Label(showPlan ? "Hide exercises" : "Show exercises",
                              systemImage: showPlan ? "chevron.up" : "chevron.down")
                            .font(.subheadline.weight(.semibold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 9)
                            .background(.white.opacity(0.18), in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .foregroundStyle(.white)
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Brand.gradient)

            if showPlan {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(plan.exercises) { exercise in
                        ExerciseRow(exercise: exercise, done: planner.isDone(exercise)) {
                            planner.toggle(exercise)
                        }
                    }
                }
                .padding(16)
            }
        }
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    // MARK: This week

    /// With Health connected, the week comes from Health: Apple Watch workouts plus
    /// the timer workouts Stride saved there. Otherwise, from the timer alone.
    private var usesHealthWeek: Bool { health.connected && health.workoutsLoaded }

    private var weekCard: some View {
        let calendar = Calendar.current
        let starts: [Date]
        let total: TimeInterval
        if usesHealthWeek {
            starts = health.weekWorkouts.map(\.start)
            total = health.weekWorkouts.reduce(0) { $0 + $1.duration }
        } else {
            let mine = workoutStore.workouts.filter { $0.start >= HealthManager.startOfWeek }
            starts = mine.map(\.start)
            total = mine.reduce(0) { $0 + $1.duration }
        }
        return Card {
            CardHeader(title: "This week", icon: "flame.fill", color: Brand.green,
                       trailing: usesHealthWeek ? "Health + Watch" : nil)
            HStack(alignment: .firstTextBaseline, spacing: 18) {
                statBlock("\(starts.count)", starts.count == 1 ? "workout" : "workouts")
                statBlock(formatHours(total), "active time")
                Spacer()
            }
            WeekStrip(workoutDays: Set(starts.map { calendar.startOfDay(for: $0) }))
        }
    }

    private func statBlock(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value)
                .font(.system(.title2, design: .rounded).bold())
                .monospacedDigit()
            Text(label)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private func formatHours(_ seconds: TimeInterval) -> String {
        let minutes = Int(seconds / 60)
        return minutes >= 60 ? "\(minutes / 60)h \(minutes % 60)m" : "\(minutes)m"
    }

    // MARK: Tasks due

    private var dueCard: some View {
        let due = planner.todos.filter(\.isDueByToday)
            .sorted { ($0.due ?? .distantFuture) < ($1.due ?? .distantFuture) }
        return Card {
            CardHeader(title: "Due today", icon: "checklist", color: .blue,
                       trailing: due.isEmpty ? nil : "\(due.count) left")
            if due.isEmpty {
                Label("Nothing due today. Nice work!", systemImage: "checkmark.seal.fill")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(due) { item in
                    TaskRow(item: item, toggle: { planner.toggle(item) }, open: { editing = item })
                }
            }
        }
    }

    // MARK: Workouts from Health (including Apple Watch)

    private var workoutsCard: some View {
        Card {
            CardHeader(title: "Recent workouts", icon: "applewatch", color: .pink, trailing: "from Health")
            if !health.workoutsLoaded {
                ProgressView().frame(maxWidth: .infinity)
            } else if health.recentWorkouts.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("No workouts found.")
                        .font(.subheadline.bold())
                    Text("If your Apple Watch has recorded workouts, Stride isn't allowed to read them yet. Open the **Health** app → tap your profile picture → **Apps** → **Stride** → turn on **Workouts** (and the other categories), then pull down here.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    Button("Ask for Health access again") {
                        Task { await health.askAgain() }
                    }
                    .font(.subheadline.bold())
                    .buttonStyle(.borderless)
                }
            }
            ForEach(health.recentWorkouts.prefix(5)) { w in
                HStack(spacing: 12) {
                    Image(systemName: w.icon)
                        .font(.body.bold())
                        .foregroundStyle(.white)
                        .frame(width: 38, height: 38)
                        .background(Brand.gradient, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(w.name).font(.body.weight(.semibold))
                        Text("\(w.start.formatted(.dateTime.weekday(.abbreviated).hour().minute())) · \(w.source)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(formatDuration(w.duration)).bold().monospacedDigit()
                        if let kcal = w.calories {
                            Text("\(Int(kcal)) kcal").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }
}
