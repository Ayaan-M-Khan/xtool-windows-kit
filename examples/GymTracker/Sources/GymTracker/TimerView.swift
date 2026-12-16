import GymPlan
import SwiftUI

struct Workout: Identifiable, Codable {
    var id = UUID()
    var start: Date
    var duration: TimeInterval
}

@MainActor
final class WorkoutStore: ObservableObject {
    @Published var workouts: [Workout] = [] { didSet { save() } }
    // Saved so a running workout survives the app being closed.
    @Published var activeStart: Date? {
        didSet { UserDefaults.standard.set(activeStart, forKey: "activeStart") }
    }

    private let key = "workouts"

    init() {
        if let data = UserDefaults.standard.data(forKey: key),
           let saved = try? JSONDecoder().decode([Workout].self, from: data) {
            workouts = saved
        }
        activeStart = UserDefaults.standard.object(forKey: "activeStart") as? Date
    }

    /// Starts or stops the timer. Returns the finished workout when stopping.
    @discardableResult
    func toggle() -> Workout? {
        if let start = activeStart {
            let workout = Workout(start: start, duration: Date().timeIntervalSince(start))
            workouts.insert(workout, at: 0)
            activeStart = nil
            return workout
        } else {
            activeStart = Date()
            return nil
        }
    }

    func delete(at offsets: IndexSet) {
        workouts.remove(atOffsets: offsets)
    }

    private func save() {
        if let data = try? JSONEncoder().encode(workouts) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }
}

func formatDuration(_ seconds: TimeInterval) -> String {
    let total = Int(seconds)
    let h = total / 3600, m = (total % 3600) / 60, s = total % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%02d:%02d", m, s)
}

struct TimerView: View {
    @EnvironmentObject private var store: WorkoutStore
    @EnvironmentObject private var health: HealthManager
    @EnvironmentObject private var planner: PlannerStore
    @AppStorage(Goals.exerciseKey) private var exerciseGoal = Goals.exercise

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(spacing: 22) {
                        timerRing
                        startStopButton
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
                }
                .listRowBackground(Color.clear)

                Section {
                    weekSummary
                    let streak = StreakInfo.current(health: health, workouts: store, planner: planner)
                    Label {
                        Text(streak.current == 1 ? "1-day streak" : "\(streak.current)-day streak")
                            .bold()
                        + Text(streak.activeToday || streak.current == 0 ? "" : "  · work out today to keep it")
                            .foregroundStyle(.secondary)
                    } icon: {
                        Image(systemName: "flame.fill").foregroundStyle(.orange)
                    }
                } header: {
                    Text("This week")
                } footer: {
                    if health.connected && health.saveWorkoutsToHealth {
                        Label("Workouts you time here are saved to Apple Health, and this total includes your Apple Watch workouts.", systemImage: "heart.fill")
                    }
                }

                Section("Timed in Stride") {
                    if store.workouts.isEmpty {
                        Text("No workouts yet. Tap Start to begin.")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(store.workouts) { workout in
                        HStack {
                            Image(systemName: "stopwatch.fill")
                                .foregroundStyle(Brand.green)
                            Text(workout.start, format: .dateTime.weekday(.abbreviated).day().month().hour().minute())
                            Spacer()
                            Text(formatDuration(workout.duration))
                                .monospacedDigit()
                                .bold()
                        }
                    }
                    .onDelete(perform: store.delete)
                }
            }
            .navigationTitle("Workout")
        }
    }

    private var timerRing: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let elapsed = store.activeStart.map { context.date.timeIntervalSince($0) } ?? 0
            let progress = elapsed / max(exerciseGoal * 60, 60)
            ZStack {
                Circle()
                    .stroke(Color(.tertiarySystemFill), lineWidth: 18)
                Circle()
                    .trim(from: 0, to: max(0.001, min(progress, 1)))
                    .stroke(Brand.gradient, style: StrokeStyle(lineWidth: 18, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(.linear(duration: 1), value: progress)
                VStack(spacing: 4) {
                    Text(planner.todayPlan.name.uppercased())
                        .font(.caption.bold())
                        .foregroundStyle(Brand.green)
                    Text(formatDuration(elapsed))
                        .font(.system(size: 54, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(store.activeStart == nil ? .secondary : .primary)
                        .contentTransition(.numericText())
                    Text("Goal \(Int(exerciseGoal)) min")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .frame(width: 250, height: 250)
        }
    }

    private var startStopButton: some View {
        let running = store.activeStart != nil
        return Button {
            let finished = withAnimation(.spring) { store.toggle() }
            if let finished {
                Task { await health.saveWorkout(start: finished.start, end: finished.start.addingTimeInterval(finished.duration)) }
            }
        } label: {
            Label(running ? "Stop" : "Start", systemImage: running ? "stop.fill" : "play.fill")
                .font(.title2.bold())
                .foregroundStyle(.white)
                .frame(maxWidth: 260)
                .frame(height: 64)
                .background(Capsule().fill(running ? Color.red : Brand.green))
                .shadow(color: (running ? Color.red : Brand.green).opacity(0.35), radius: 12, y: 6)
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.impact, trigger: running)
    }

    private var weekSummary: some View {
        let fromHealth = health.connected && health.workoutsLoaded && health.saveWorkoutsToHealth
        let mine = store.workouts.filter { $0.start >= HealthManager.startOfWeek }
        let count = fromHealth ? health.weekWorkouts.count : mine.count
        let total = fromHealth ? health.weekWorkouts.reduce(0) { $0 + $1.duration } : mine.reduce(0) { $0 + $1.duration }
        return HStack {
            VStack(alignment: .leading) {
                Text(formatDuration(total))
                    .font(.title.bold())
                    .monospacedDigit()
                Text("\(count) workout\(count == 1 ? "" : "s")")
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Image(systemName: "flame.fill")
                .font(.largeTitle)
                .foregroundStyle(Brand.gradient)
        }
    }
}
