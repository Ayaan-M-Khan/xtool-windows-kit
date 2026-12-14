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

    func toggle() {
        if let start = activeStart {
            workouts.insert(Workout(start: start, duration: Date().timeIntervalSince(start)), at: 0)
            activeStart = nil
        } else {
            activeStart = Date()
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

struct ContentView: View {
    @StateObject private var store = WorkoutStore()

    var body: some View {
        NavigationStack {
            VStack(spacing: 24) {
                timerDisplay
                startStopButton
                workoutList
            }
            .padding(.top)
            .navigationTitle("Gym Tracker")
        }
    }

    private var timerDisplay: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let elapsed = store.activeStart.map { context.date.timeIntervalSince($0) } ?? 0
            Text(formatDuration(elapsed))
                .font(.system(size: 56, weight: .bold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(store.activeStart == nil ? .secondary : .primary)
        }
    }

    private var startStopButton: some View {
        let running = store.activeStart != nil
        return Button {
            withAnimation(.spring) { store.toggle() }
        } label: {
            Text(running ? "STOP" : "START")
                .font(.system(size: 48, weight: .heavy, design: .rounded))
                .foregroundStyle(.white)
                .frame(width: 260, height: 260)
                .background(Circle().fill(running ? Color.red : Color.green))
                .shadow(radius: 8)
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.impact, trigger: running)
    }

    private var thisWeek: [Workout] {
        store.workouts.filter { Calendar.current.isDate($0.start, equalTo: .now, toGranularity: .weekOfYear) }
    }

    private var workoutList: some View {
        List {
            Section("This week") {
                HStack {
                    VStack(alignment: .leading) {
                        Text(formatDuration(thisWeek.reduce(0) { $0 + $1.duration }))
                            .font(.title.bold())
                            .monospacedDigit()
                        Text("\(thisWeek.count) workout\(thisWeek.count == 1 ? "" : "s")")
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    Image(systemName: "flame.fill")
                        .font(.largeTitle)
                        .foregroundStyle(.green)
                }
            }
            Section("Workouts") {
                if store.workouts.isEmpty {
                    Text("No workouts yet. Tap START to begin.")
                        .foregroundStyle(.secondary)
                }
                ForEach(store.workouts) { workout in
                    HStack {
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
    }
}
