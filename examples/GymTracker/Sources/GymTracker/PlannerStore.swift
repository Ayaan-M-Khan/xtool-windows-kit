import GymPlan
import SwiftUI
import UserNotifications

/// Shows notifications as banners even while the app is open.
final class NotificationDelegate: NSObject, UNUserNotificationCenterDelegate, Sendable {
    static let shared = NotificationDelegate()

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
}

/// Today's workout plan, the task lists, reminders and calendar sync.
@MainActor
final class PlannerStore: ObservableObject {
    private let defaults = UserDefaults.standard
    let calendar = CalendarSync()

    @Published private(set) var todos: [TodoItem] = [] {
        didSet { saveTodos(); reschedule() }
    }
    @Published private(set) var doneExercises: Set<String> = [] {
        didSet {
            defaults.set(Array(doneExercises), forKey: "doneExercises")
            recordPlanDay()
            reschedule()
        }
    }
    /// Days (yyyy-M-d) on which the whole plan was ticked off. Used for the streak.
    @Published private(set) var planDoneDays: Set<String> = [] {
        didSet { defaults.set(Array(planDoneDays), forKey: "planDoneDays") }
    }
    @Published var reminderOn: Bool {
        didSet { defaults.set(reminderOn, forKey: "reminderOn"); reschedule() }
    }
    @Published var reminderTime: Date {
        didSet {
            let c = Calendar.current.dateComponents([.hour, .minute], from: reminderTime)
            defaults.set((c.hour ?? 18) * 60 + (c.minute ?? 0), forKey: "reminderMinutes")
            reschedule()
        }
    }
    @Published var calendarSyncOn: Bool {
        didSet {
            defaults.set(calendarSyncOn, forKey: "calendarSyncOn")
            Task {
                if calendarSyncOn { await calendar.requestAccess() }
                resyncCalendar()
            }
        }
    }
    @Published var calendarID: String? {
        didSet { defaults.set(calendarID, forKey: "calendarID") }
    }
    @Published private(set) var notificationsAllowed = true

    private var planDay: String
    private var scheduleTask: Task<Void, Never>?

    init() {
        if let data = defaults.data(forKey: "todos"),
           let saved = try? JSONDecoder().decode([TodoItem].self, from: data) {
            todos = saved
        }
        planDay = defaults.string(forKey: "planDay") ?? ""
        planDoneDays = Set(defaults.stringArray(forKey: "planDoneDays") ?? [])
        doneExercises = Set(defaults.stringArray(forKey: "doneExercises") ?? [])
        reminderOn = defaults.object(forKey: "reminderOn") as? Bool ?? true
        let minutes = defaults.object(forKey: "reminderMinutes") as? Int ?? 18 * 60
        reminderTime = Calendar.current.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: .now) ?? .now
        calendarSyncOn = defaults.bool(forKey: "calendarSyncOn")
        calendarID = defaults.string(forKey: "calendarID")
    }

    // MARK: Today's plan

    var todayPlan: DayPlan { DayPlan.forDate(.now) }
    var completedCount: Int { todayPlan.exercises.filter { doneExercises.contains($0.name) }.count }
    var planComplete: Bool { completedCount == todayPlan.exercises.count }

    func isDone(_ exercise: Exercise) -> Bool { doneExercises.contains(exercise.name) }

    /// Start-of-day dates on which the whole plan was finished.
    var planDoneDates: Set<Date> {
        Set(planDoneDays.compactMap(Self.date(fromDayKey:)))
    }

    private func recordPlanDay() {
        // planDay is set before doneExercises is reset, so this is always today's key.
        let today = Self.dayKey(.now)
        if planComplete, !doneExercises.isEmpty {
            if !planDoneDays.contains(today) { planDoneDays.insert(today) }
        } else if planDoneDays.contains(today) {
            planDoneDays.remove(today)
        }
    }

    static func date(fromDayKey key: String) -> Date? {
        let parts = key.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    }

    func toggle(_ exercise: Exercise) {
        if doneExercises.contains(exercise.name) {
            doneExercises.remove(exercise.name)
        } else {
            doneExercises.insert(exercise.name)
        }
    }

    /// Call when the app opens or comes back: starts a fresh plan on a new day
    /// and asks for notification permission (only prompts the first time).
    func refresh() {
        let today = Self.dayKey(.now)
        if today != planDay {
            planDay = today
            defaults.set(today, forKey: "planDay")
            doneExercises = []
        }
        Task {
            let granted = (try? await UNUserNotificationCenter.current()
                .requestAuthorization(options: [.alert, .sound, .badge])) ?? false
            notificationsAllowed = granted
            reschedule()
        }
    }

    // MARK: Tasks

    func upsert(_ item: TodoItem) {
        var item = item
        item.title = item.title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !item.title.isEmpty else { return }
        item.calendarEventID = calendar.upsertEvent(for: item, calendarID: calendarID, enabled: calendarSyncOn)
        if let i = todos.firstIndex(where: { $0.id == item.id }) {
            todos[i] = item
        } else {
            todos.append(item)
        }
    }

    func toggle(_ todo: TodoItem) {
        guard var item = todos.first(where: { $0.id == todo.id }) else { return }
        item.done.toggle()
        item.completedAt = item.done ? .now : nil
        upsert(item)
    }

    func delete(_ id: UUID) {
        if let item = todos.first(where: { $0.id == id }) {
            calendar.removeEvent(item.calendarEventID)
        }
        todos.removeAll { $0.id == id }
    }

    func clearCompleted() {
        for item in todos where item.done { calendar.removeEvent(item.calendarEventID) }
        todos.removeAll { $0.done }
    }

    func tasks(dueOn day: Date) -> [TodoItem] {
        todos.filter { item in item.due.map { Calendar.current.isDate($0, inSameDayAs: day) } ?? false }
            .sorted { ($0.done ? 1 : 0, $0.due ?? .distantFuture) < ($1.done ? 1 : 0, $1.due ?? .distantFuture) }
    }

    var calendarEventIDs: Set<String> { Set(todos.compactMap(\.calendarEventID)) }

    /// Adds, updates or removes every task's calendar event to match the sync setting.
    private func resyncCalendar() {
        var updated = todos
        for i in updated.indices {
            updated[i].calendarEventID = calendar.upsertEvent(
                for: updated[i], calendarID: calendarID, enabled: calendarSyncOn)
        }
        if updated != todos { todos = updated }
    }

    // MARK: Saving and notifications

    private func saveTodos() {
        if let data = try? JSONEncoder().encode(todos) {
            defaults.set(data, forKey: "todos")
        }
    }

    /// Rebuilds every pending notification: a workout reminder for each of the
    /// next 14 days (skipping today once the plan is done) and one per task.
    private func reschedule() {
        scheduleTask?.cancel()
        let requests = buildRequests()
        scheduleTask = Task {
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled else { return }
            let center = UNUserNotificationCenter.current()
            center.removeAllPendingNotificationRequests()
            for request in requests {
                try? await center.add(request)
            }
        }
    }

    private func buildRequests() -> [UNNotificationRequest] {
        let cal = Calendar.current
        let now = Date.now
        var requests: [UNNotificationRequest] = []

        func request(_ id: String, _ title: String, _ body: String, at date: Date) -> UNNotificationRequest {
            let content = UNMutableNotificationContent()
            content.title = title
            content.body = body
            content.sound = .default
            let trigger = UNCalendarNotificationTrigger(
                dateMatching: cal.dateComponents([.year, .month, .day, .hour, .minute], from: date),
                repeats: false)
            return UNNotificationRequest(identifier: id, content: content, trigger: trigger)
        }

        if reminderOn {
            let time = cal.dateComponents([.hour, .minute], from: reminderTime)
            for offset in 0..<14 {
                guard let day = cal.date(byAdding: .day, value: offset, to: cal.startOfDay(for: now)),
                      let fire = cal.date(bySettingHour: time.hour ?? 18, minute: time.minute ?? 0, second: 0, of: day),
                      fire > now else { continue }
                if offset == 0 && planComplete { continue }
                let plan = DayPlan.forDate(day)
                requests.append(request(
                    "workout-\(offset)",
                    plan.isRest ? "Rest day: \(plan.name) 🧘" : "Time for \(plan.name) 💪",
                    plan.exercises.map(\.name).joined(separator: ", "),
                    at: fire))
            }
        }

        for todo in todos {
            guard let at = todo.reminderDate, at > now else { continue }
            requests.append(request("todo-\(todo.id)", "\(todo.category.title) task due", todo.title, at: at))
        }
        return Array(requests.prefix(60)) // iOS keeps at most 64 pending
    }

    private static func dayKey(_ date: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return "\(c.year ?? 0)-\(c.month ?? 0)-\(c.day ?? 0)"
    }
}
