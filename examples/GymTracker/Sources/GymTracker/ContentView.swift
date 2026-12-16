import GymPlan
import SwiftUI

enum AppTab: Hashable {
    case today, tasks, calendar, workout
}

/// Lets one screen switch tabs (Today's "Start workout" opens the Workout tab).
@MainActor
final class AppNav: ObservableObject {
    @Published var tab: AppTab = .today
}

/// Daily goals for the activity rings, kept in UserDefaults.
enum Goals {
    static let moveKey = "goalMove", exerciseKey = "goalExercise", stepsKey = "goalSteps"
    static let move = 500.0, exercise = 30.0, steps = 8000.0
}

struct ContentView: View {
    @StateObject private var planner = PlannerStore()
    @StateObject private var workouts = WorkoutStore()
    @StateObject private var health = HealthManager()
    @StateObject private var nav = AppNav()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        TabView(selection: $nav.tab) {
            TodayView()
                .tag(AppTab.today)
                .tabItem { Label("Today", systemImage: "sun.max.fill") }
            TasksView()
                .tag(AppTab.tasks)
                .tabItem { Label("Tasks", systemImage: "checklist") }
            CalendarView()
                .tag(AppTab.calendar)
                .tabItem { Label("Calendar", systemImage: "calendar") }
            TimerView()
                .tag(AppTab.workout)
                .tabItem { Label("Workout", systemImage: "stopwatch.fill") }
        }
        .tint(Brand.green)
        .environmentObject(planner)
        .environmentObject(planner.calendar)
        .environmentObject(workouts)
        .environmentObject(health)
        .environmentObject(nav)
        .onAppear { planner.refresh() }
        .task { await health.start() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                planner.refresh()
                Task { await health.refresh() }
            }
        }
    }
}
