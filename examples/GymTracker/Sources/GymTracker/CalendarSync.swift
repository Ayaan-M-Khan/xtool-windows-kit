import EventKit
import SwiftUI

/// Reads and writes the iPhone's Calendar. Any account added in iPhone Settings
/// (Google, iCloud, Outlook) shows up here, so due dates sync to Google Calendar
/// when the chosen calendar is a Google one.
@MainActor
final class CalendarSync: ObservableObject {
    let store = EKEventStore()
    @Published private(set) var hasAccess = EKEventStore.authorizationStatus(for: .event) == .fullAccess

    func requestAccess() async {
        if hasAccess { return }
        hasAccess = (try? await store.requestFullAccessToEvents()) ?? false
    }

    var writableCalendars: [EKCalendar] {
        guard hasAccess else { return [] }
        return store.calendars(for: .event)
            .filter(\.allowsContentModifications)
            .sorted { ($0.source.title, $0.title) < ($1.source.title, $1.title) }
    }

    private func targetCalendar(_ id: String?) -> EKCalendar? {
        if let id, let cal = store.calendar(withIdentifier: id) { return cal }
        return store.defaultCalendarForNewEvents
    }

    /// Creates, updates or removes the calendar event for a task.
    /// Returns the event identifier to store on the task.
    func upsertEvent(for item: TodoItem, calendarID: String?, enabled: Bool) -> String? {
        guard hasAccess else { return item.calendarEventID }
        let existing = item.calendarEventID.flatMap { store.event(withIdentifier: $0) }

        guard enabled, let due = item.due else {
            if let existing { try? store.remove(existing, span: .thisEvent) }
            return nil
        }

        let event = existing ?? EKEvent(eventStore: store)
        if existing == nil {
            guard let cal = targetCalendar(calendarID) else { return nil }
            event.calendar = cal
        }
        event.title = (item.done ? "✓ " : "") + item.title
        event.notes = [item.notes, "\(item.category.title) task from GymTracker"]
            .filter { !$0.isEmpty }.joined(separator: "\n\n")
        if item.hasTime {
            event.isAllDay = false
            event.startDate = due
            event.endDate = due.addingTimeInterval(30 * 60)
        } else {
            let start = Calendar.current.startOfDay(for: due)
            event.isAllDay = true
            event.startDate = start
            event.endDate = start
        }
        do {
            try store.save(event, span: .thisEvent)
            return event.eventIdentifier
        } catch {
            return item.calendarEventID
        }
    }

    func removeEvent(_ id: String?) {
        guard hasAccess, let id, let event = store.event(withIdentifier: id) else { return }
        try? store.remove(event, span: .thisEvent)
    }

    func events(from start: Date, to end: Date) -> [EKEvent] {
        guard hasAccess else { return [] }
        let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
        return store.events(matching: predicate).sorted { $0.startDate < $1.startDate }
    }
}
