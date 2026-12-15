import EventKit
import SwiftUI

struct CalendarView: View {
    @EnvironmentObject private var planner: PlannerStore
    @EnvironmentObject private var calendar: CalendarSync
    @State private var month = Calendar.current.dateInterval(of: .month, for: .now)?.start ?? .now
    @State private var selected = Calendar.current.startOfDay(for: .now)
    @State private var monthEvents: [EKEvent] = []
    @State private var editing: TodoItem?
    @State private var creating: TodoItem?

    private let cal = Calendar.current

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    Card(padding: 14) {
                        monthHeader
                        weekdayHeader
                        grid
                    }
                    agenda
                }
                .padding(.horizontal)
                .padding(.bottom, 24)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Calendar")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Today") {
                        withAnimation(.snappy) {
                            month = cal.dateInterval(of: .month, for: .now)?.start ?? .now
                            selected = cal.startOfDay(for: .now)
                        }
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        let due = cal.date(bySettingHour: 9, minute: 0, second: 0, of: selected) ?? selected
                        creating = TodoItem(title: "", due: due)
                    } label: {
                        Image(systemName: "plus.circle.fill").font(.title3)
                    }
                }
            }
            .task(id: month) { loadEvents() }
            .onChange(of: calendar.hasAccess) { loadEvents() }
            .onReceive(NotificationCenter.default.publisher(for: .EKEventStoreChanged)) { _ in loadEvents() }
            .sheet(item: $editing) { TaskEditor(item: $0, isNew: false) }
            .sheet(item: $creating) { TaskEditor(item: $0, isNew: true) }
        }
    }

    private func loadEvents() {
        guard let interval = cal.dateInterval(of: .month, for: month) else { return }
        let ours = planner.calendarEventIDs
        monthEvents = calendar.events(from: interval.start, to: interval.end)
            .filter { !ours.contains($0.eventIdentifier ?? "") }
    }

    // MARK: Month grid

    private var monthHeader: some View {
        HStack {
            Text(month.formatted(.dateTime.month(.wide).year()))
                .font(.title3.bold())
            Spacer()
            Button { shiftMonth(-1) } label: { Image(systemName: "chevron.left") }
                .padding(.trailing, 14)
            Button { shiftMonth(1) } label: { Image(systemName: "chevron.right") }
        }
        .buttonStyle(.borderless)
        .font(.headline)
    }

    private func shiftMonth(_ by: Int) {
        withAnimation(.snappy) {
            month = cal.date(byAdding: .month, value: by, to: month) ?? month
        }
    }

    private var weekdayHeader: some View {
        let symbols = cal.veryShortStandaloneWeekdaySymbols
        let first = cal.firstWeekday - 1
        let ordered = Array(symbols[first...] + symbols[..<first])
        return HStack(spacing: 0) {
            ForEach(Array(ordered.enumerated()), id: \.offset) { _, s in
                Text(s)
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
            }
        }
    }

    private var days: [Date?] {
        guard let range = cal.range(of: .day, in: .month, for: month) else { return [] }
        let leading = (cal.component(.weekday, from: month) - cal.firstWeekday + 7) % 7
        let dates = range.compactMap { cal.date(byAdding: .day, value: $0 - 1, to: month) }
        return Array(repeating: nil, count: leading) + dates
    }

    private var grid: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 7), spacing: 6) {
            ForEach(Array(days.enumerated()), id: \.offset) { _, day in
                if let day {
                    dayCell(day)
                } else {
                    Color.clear.frame(height: 46)
                }
            }
        }
    }

    private func dayCell(_ day: Date) -> some View {
        let isSelected = cal.isDate(day, inSameDayAs: selected)
        let isToday = cal.isDateInToday(day)
        let tasks = planner.tasks(dueOn: day).filter { !$0.done }
        let hasEvents = monthEvents.contains { cal.isDate($0.startDate, inSameDayAs: day) }
        let dotColors = Array(Set(tasks.map(\.category))).sorted { $0.rawValue < $1.rawValue }.map(\.color)
            + (hasEvents ? [Color.gray] : [])

        return Button {
            withAnimation(.snappy) { selected = day }
        } label: {
            VStack(spacing: 3) {
                Text("\(cal.component(.day, from: day))")
                    .font(.callout.weight(isToday || isSelected ? .bold : .regular))
                    .foregroundStyle(isSelected ? .white : isToday ? .green : .primary)
                    .frame(width: 34, height: 34)
                    .background(isSelected ? Color.green : .clear, in: Circle())
                HStack(spacing: 3) {
                    ForEach(Array(dotColors.prefix(4).enumerated()), id: \.offset) { _, color in
                        Circle().fill(color).frame(width: 5, height: 5)
                    }
                }
                .frame(height: 5)
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.plain)
    }

    // MARK: Selected day

    private var agenda: some View {
        let tasks = planner.tasks(dueOn: selected)
        let events = monthEvents.filter { cal.isDate($0.startDate, inSameDayAs: selected) }
        return Card {
            CardHeader(title: selected.formatted(.dateTime.weekday(.wide).day().month(.wide)),
                       icon: "calendar", color: .green)
            if tasks.isEmpty && events.isEmpty {
                Text("Nothing planned. Tap + to add a task for this day.")
                    .foregroundStyle(.secondary)
            }
            ForEach(tasks) { item in
                TaskRow(item: item, toggle: { planner.toggle(item) }, open: { editing = item })
            }
            if !events.isEmpty {
                if !tasks.isEmpty { Divider() }
                ForEach(events, id: \.self) { event in
                    HStack(spacing: 12) {
                        RoundedRectangle(cornerRadius: 2)
                            .fill(Color(cgColor: event.calendar.cgColor))
                            .frame(width: 4, height: 34)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(event.title ?? "Event")
                            Text(event.isAllDay ? "All day · \(event.calendar.title)"
                                 : "\(event.startDate.formatted(date: .omitted, time: .shortened)) · \(event.calendar.title)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                    }
                }
            }
            if !calendar.hasAccess {
                Divider()
                Button {
                    Task { await calendar.requestAccess() }
                } label: {
                    Label("Show my calendar events (incl. Google)", systemImage: "calendar.badge.plus")
                }
                .buttonStyle(.borderless)
            }
        }
    }
}
