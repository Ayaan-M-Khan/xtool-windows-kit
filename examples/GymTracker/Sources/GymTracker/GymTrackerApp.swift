import SwiftUI
import UserNotifications

/// Stride: today's workout plan, to-do lists, calendar and Apple Health in one place.
/// (The Swift target keeps its original GymTracker name; only what you see is renamed.)
@main
struct GymTrackerApp: App {
    init() {
        UNUserNotificationCenter.current().delegate = NotificationDelegate.shared
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
