import SwiftUI

struct ContentView: View {
    @StateObject private var planner = PlannerStore()
    @StateObject private var workouts = WorkoutStore()
    @StateObject private var health = HealthManager()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        TabView {
            TodayView()
                .tabItem { Label("Today", systemImage: "sun.max.fill") }
            TasksView()
                .tabItem { Label("Tasks", systemImage: "checklist") }
            CalendarView()
                .tabItem { Label("Calendar", systemImage: "calendar") }
            TimerView()
                .tabItem { Label("Timer", systemImage: "stopwatch") }
        }
        .tint(.green)
        .environmentObject(planner)
        .environmentObject(planner.calendar)
        .environmentObject(workouts)
        .environmentObject(health)
        .onAppear { planner.refresh() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                planner.refresh()
                Task { await health.refresh() }
            }
        }
    }
}
