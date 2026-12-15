import SwiftUI

struct TodayView: View {
    @EnvironmentObject private var planner: PlannerStore
    @EnvironmentObject private var health: HealthManager
    @State private var showSettings = false
    @State private var editing: TodoItem?
    @State private var showPlan = true

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    healthSection
                    planCard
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
                    Button { showSettings = true } label: { Image(systemName: "gearshape.fill") }
                }
            }
            .refreshable { await health.refresh() }
            .task { await health.refresh() }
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

    // MARK: Health

    @ViewBuilder
    private var healthSection: some View {
        if health.connected {
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                StatTile(icon: "figure.walk", color: .green, value: format(health.steps), unit: "", label: "Steps today")
                StatTile(icon: "flame.fill", color: .red, value: format(health.activeCalories), unit: "kcal", label: "Active energy")
                StatTile(icon: "figure.run", color: .mint, value: format(health.exerciseMinutes), unit: "min", label: "Exercise")
                StatTile(icon: "heart.fill", color: .pink, value: format(health.heartRate), unit: "bpm", label: "Latest heart rate")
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
                        Text("See your steps, calories, exercise minutes, heart rate and Apple Watch workouts here.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }
                Button {
                    Task { await health.connect() }
                } label: {
                    Text("Connect").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(.pink)
                if let error = health.lastError {
                    Text(error).font(.caption).foregroundStyle(.red)
                }
            }
        }
    }

    private func format(_ value: Double?) -> String {
        guard let value else { return "–" }
        return value.formatted(.number.precision(.fractionLength(0)))
    }

    // MARK: Plan

    private var planCard: some View {
        let plan = planner.todayPlan
        let total = plan.exercises.count
        let done = planner.completedCount
        return Card {
            HStack(spacing: 14) {
                ZStack {
                    ProgressRing(progress: Double(done) / Double(max(total, 1)))
                    Text("\(done)/\(total)")
                        .font(.caption.bold())
                        .monospacedDigit()
                }
                .frame(width: 54, height: 54)
                VStack(alignment: .leading, spacing: 2) {
                    Text(Date.now.formatted(.dateTime.weekday(.wide)).uppercased())
                        .font(.caption.bold())
                        .foregroundStyle(.green)
                    Text(plan.name)
                        .font(.title2.bold())
                    Text(done == total ? "Plan complete! 🎉" : plan.focus)
                        .font(.subheadline)
                        .foregroundStyle(done == total ? .green : .secondary)
                }
                Spacer()
                Button {
                    withAnimation(.snappy) { showPlan.toggle() }
                } label: {
                    Image(systemName: "chevron.down")
                        .rotationEffect(.degrees(showPlan ? 0 : -90))
                        .foregroundStyle(.secondary)
                }
                .buttonStyle(.borderless)
            }
            if showPlan {
                Divider()
                ForEach(plan.exercises) { exercise in
                    ExerciseRow(exercise: exercise, done: planner.isDone(exercise)) {
                        planner.toggle(exercise)
                    }
                }
            }
        }
    }

    // MARK: Tasks due

    private var dueCard: some View {
        let due = planner.todos.filter(\.isDueByToday)
            .sorted { ($0.due ?? .distantFuture) < ($1.due ?? .distantFuture) }
        return Card {
            CardHeader(title: "Due today", icon: "checklist", color: .blue,
                       trailing: due.isEmpty ? nil : "\(due.count) left")
            if due.isEmpty {
                Text("Nothing due today. Nice work! 🎉")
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
            if let error = health.lastError {
                Text(error)
                    .font(.caption)
                    .foregroundStyle(.red)
            }
            if let error = health.workoutError {
                Text(error)
                    .font(.subheadline)
                    .foregroundStyle(.red)
            } else if !health.workoutsLoaded {
                ProgressView().frame(maxWidth: .infinity)
            } else if health.recentWorkouts.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("No workouts found.")
                        .font(.subheadline.bold())
                    Text("If your Apple Watch has recorded workouts, GymTracker probably isn't allowed to read them. Open the **Health** app → tap your profile picture → **Apps** → **GymTracker** → turn on **Workouts** (and the other categories), then pull down here to refresh.")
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
                        .font(.title3)
                        .foregroundStyle(.pink)
                        .frame(width: 32)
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
