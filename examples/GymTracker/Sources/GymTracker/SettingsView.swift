import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var planner: PlannerStore
    @EnvironmentObject private var calendar: CalendarSync
    @EnvironmentObject private var health: HealthManager
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    if health.connected {
                        Label("Connected to Apple Health", systemImage: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                        Button {
                            Task { await health.askAgain() }
                        } label: {
                            Label("Ask for Health access again", systemImage: "arrow.clockwise.heart")
                        }
                    } else {
                        Button {
                            Task { await health.connect() }
                        } label: {
                            Label("Connect Apple Health", systemImage: "heart.fill")
                        }
                    }
                    Toggle("Save timer workouts to Health", isOn: $health.saveWorkoutsToHealth)
                        .disabled(!health.connected)
                } header: {
                    Text("Apple Health & Watch")
                } footer: {
                    Text("Your Apple Watch saves workouts, steps and heart rate to Health, and GymTracker reads them from there. If workouts or steps are missing, open the Health app → tap your profile picture → Apps → GymTracker and turn on every category.")
                }

                Section {
                    Toggle("Add due dates to Calendar", isOn: $planner.calendarSyncOn)
                    if planner.calendarSyncOn && calendar.hasAccess {
                        Picker("Calendar", selection: $planner.calendarID) {
                            Text("Default calendar").tag(String?.none)
                            ForEach(calendar.writableCalendars, id: \.calendarIdentifier) { cal in
                                Text("\(cal.title) · \(cal.source.title)").tag(Optional(cal.calendarIdentifier))
                            }
                        }
                    }
                    if planner.calendarSyncOn && !calendar.hasAccess {
                        Text("Calendar access is off. Allow it in Settings → Apps → GymTracker → Calendars.")
                            .foregroundStyle(.red)
                    }
                } header: {
                    Text("Calendar & Google")
                } footer: {
                    Text("To sync with Google Calendar, add your Google account on your iPhone: Settings → Apps → Calendar → Calendar Accounts → Add Account → Google. Then pick your Google calendar above. Turning this off removes the events GymTracker added.")
                }

                Section {
                    Toggle("Daily workout reminder", isOn: $planner.reminderOn)
                    if planner.reminderOn {
                        DatePicker("Remind me at", selection: $planner.reminderTime, displayedComponents: .hourAndMinute)
                    }
                } header: {
                    Text("Workout reminder")
                } footer: {
                    if planner.notificationsAllowed {
                        Text("You get today's plan at this time, unless you've already finished it.")
                    } else {
                        Text("Notifications are off. Turn them on in Settings → Notifications → GymTracker.")
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }.bold()
                }
            }
        }
    }
}
