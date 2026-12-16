import GymPlan
import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var planner: PlannerStore
    @EnvironmentObject private var calendar: CalendarSync
    @EnvironmentObject private var health: HealthManager
    @AppStorage(Goals.moveKey) private var moveGoal = Goals.move
    @AppStorage(Goals.exerciseKey) private var exerciseGoal = Goals.exercise
    @AppStorage(Goals.stepsKey) private var stepsGoal = Goals.steps
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 14) {
                        Image(systemName: "checkmark")
                            .font(.title2.weight(.heavy))
                            .foregroundStyle(.white)
                            .frame(width: 52, height: 52)
                            .background(Brand.gradient, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(Brand.name).font(.title3.bold())
                            Text("Workouts, tasks and Health in one place")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 4)
                }

                healthSection

                Section {
                    Stepper("Move: \(Int(moveGoal)) kcal", value: $moveGoal, in: 100...2000, step: 50)
                    Stepper("Exercise: \(Int(exerciseGoal)) min", value: $exerciseGoal, in: 10...180, step: 5)
                    Stepper("Steps: \(Int(stepsGoal))", value: $stepsGoal, in: 1000...30000, step: 500)
                } header: {
                    Text("Daily goals")
                } footer: {
                    Text("The rings on Today fill up as you reach these.")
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
                        Text("Calendar access is off. Allow it in Settings → Apps → Stride → Calendars.")
                            .foregroundStyle(.red)
                    }
                } header: {
                    Text("Calendar & Google")
                } footer: {
                    Text("To sync with Google Calendar, add your Google account on your iPhone: Settings → Apps → Calendar → Calendar Accounts → Add Account → Google. Then pick your Google calendar above. Turning this off removes the events Stride added.")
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
                        Text("Notifications are off. Turn them on in Settings → Notifications → Stride.")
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

    private var healthSection: some View {
        Section {
            if health.connected {
                LabeledContent("Status") {
                    Label("Connected", systemImage: "checkmark.circle.fill")
                        .foregroundStyle(Brand.green)
                }
                LabeledContent("Last synced") {
                    if health.syncing {
                        ProgressView()
                    } else if let date = health.lastSynced {
                        Text(date, format: .relative(presentation: .named))
                    } else {
                        Text("Not yet")
                    }
                }
                LabeledContent("Saving workouts") {
                    Text(health.canSaveWorkouts ? "Allowed" : "Not allowed")
                        .foregroundStyle(health.canSaveWorkouts ? Color.secondary : Color.red)
                }
                if let error = health.syncError ?? health.lastError {
                    Text(error)
                        .font(.footnote)
                        .foregroundStyle(.red)
                }
                Button {
                    Task { await health.refresh() }
                } label: {
                    Label("Sync now", systemImage: "arrow.triangle.2.circlepath")
                }
                .disabled(health.syncing)
                Button {
                    Task { await health.askAgain() }
                } label: {
                    Label("Ask for Health access again", systemImage: "arrow.clockwise.heart")
                }
                Toggle("Save timed workouts to Health", isOn: $health.saveWorkoutsToHealth)
            } else {
                Button {
                    Task { await health.connect() }
                } label: {
                    Label("Connect Apple Health", systemImage: "heart.fill")
                }
                if let error = health.lastError {
                    Text(error).font(.footnote).foregroundStyle(.red)
                }
            }
        } header: {
            Text("Apple Health & Watch")
        } footer: {
            Text("Your Apple Watch saves workouts, steps and heart rate to Health, and Stride reads them from there, updating live while the app is open. If something is missing, open the Health app → tap your profile picture → Apps → Stride and turn on every category.")
        }
    }
}
