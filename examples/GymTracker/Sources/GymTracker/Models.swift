import SwiftUI

enum TaskCategory: String, Codable, CaseIterable, Identifiable {
    case gym, work, personal

    var id: String { rawValue }
    var title: String { rawValue.capitalized }

    var icon: String {
        switch self {
        case .gym: "dumbbell.fill"
        case .work: "briefcase.fill"
        case .personal: "person.fill"
        }
    }

    var color: Color {
        switch self {
        case .gym: .green
        case .work: .blue
        case .personal: .orange
        }
    }
}

struct TodoItem: Identifiable, Equatable {
    var id = UUID()
    var title: String
    var notes = ""
    var category: TaskCategory = .personal
    var done = false
    var due: Date?
    var hasTime = false
    var remind = true
    var calendarEventID: String?
    var completedAt: Date?
}

extension TodoItem: Codable {
    private enum CodingKeys: String, CodingKey {
        case id, title, notes, category, done, due, hasTime, remind, calendarEventID, completedAt
        case remindAt // from the first version of the app
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(UUID.self, forKey: .id) ?? UUID()
        title = try c.decode(String.self, forKey: .title)
        notes = try c.decodeIfPresent(String.self, forKey: .notes) ?? ""
        category = try c.decodeIfPresent(TaskCategory.self, forKey: .category) ?? .personal
        done = try c.decodeIfPresent(Bool.self, forKey: .done) ?? false
        let oldRemindAt = try c.decodeIfPresent(Date.self, forKey: .remindAt)
        due = try c.decodeIfPresent(Date.self, forKey: .due) ?? oldRemindAt
        hasTime = try c.decodeIfPresent(Bool.self, forKey: .hasTime) ?? (oldRemindAt != nil)
        remind = try c.decodeIfPresent(Bool.self, forKey: .remind) ?? true
        calendarEventID = try c.decodeIfPresent(String.self, forKey: .calendarEventID)
        completedAt = try c.decodeIfPresent(Date.self, forKey: .completedAt)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(title, forKey: .title)
        try c.encode(notes, forKey: .notes)
        try c.encode(category, forKey: .category)
        try c.encode(done, forKey: .done)
        try c.encodeIfPresent(due, forKey: .due)
        try c.encode(hasTime, forKey: .hasTime)
        try c.encode(remind, forKey: .remind)
        try c.encodeIfPresent(calendarEventID, forKey: .calendarEventID)
        try c.encodeIfPresent(completedAt, forKey: .completedAt)
    }
}

extension TodoItem {
    var isOverdue: Bool {
        guard !done, let due else { return false }
        return hasTime ? due < .now : due < Calendar.current.startOfDay(for: .now)
    }

    /// True when due today or earlier (and not done).
    var isDueByToday: Bool {
        guard !done, let due else { return false }
        return due < Calendar.current.startOfDay(for: .now).addingTimeInterval(86_400)
    }

    var dueText: String? {
        guard let due else { return nil }
        let cal = Calendar.current
        let day: String
        if cal.isDateInToday(due) { day = "Today" }
        else if cal.isDateInTomorrow(due) { day = "Tomorrow" }
        else if cal.isDateInYesterday(due) { day = "Yesterday" }
        else { day = due.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated)) }
        return hasTime ? "\(day), \(due.formatted(date: .omitted, time: .shortened))" : day
    }

    /// When the reminder notification fires: the due time, or 9 AM on the due day.
    var reminderDate: Date? {
        guard remind, !done, let due else { return nil }
        return hasTime ? due : Calendar.current.date(bySettingHour: 9, minute: 0, second: 0, of: due)
    }
}
