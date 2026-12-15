import SwiftUI

struct TasksView: View {
    @EnvironmentObject private var planner: PlannerStore
    @State private var filter: TaskCategory?
    @State private var editing: TodoItem?
    @State private var creating: TodoItem?
    @State private var showCompleted = false

    private var filtered: [TodoItem] {
        planner.todos.filter { filter == nil || $0.category == filter }
    }

    private var groups: [(String, [TodoItem])] {
        let cal = Calendar.current
        let open = filtered.filter { !$0.done }
        let byDue: (TodoItem, TodoItem) -> Bool = { ($0.due ?? .distantFuture) < ($1.due ?? .distantFuture) }
        let overdue = open.filter(\.isOverdue).sorted(by: byDue)
        let today = open.filter { !$0.isOverdue && ($0.due.map(cal.isDateInToday) ?? false) }.sorted(by: byDue)
        let upcoming = open.filter { item in
            guard let due = item.due else { return false }
            return !item.isOverdue && !cal.isDateInToday(due)
        }.sorted(by: byDue)
        let someday = open.filter { $0.due == nil }
        return [("Overdue", overdue), ("Today", today), ("Upcoming", upcoming), ("No due date", someday)]
            .filter { !$0.1.isEmpty }
    }

    private var completed: [TodoItem] {
        filtered.filter(\.done).sorted { ($0.completedAt ?? .distantPast) > ($1.completedAt ?? .distantPast) }
    }

    private var counts: [TaskCategory: Int] {
        Dictionary(grouping: planner.todos.filter { !$0.done }, by: \.category).mapValues(\.count)
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    CategoryChips(selection: $filter, counts: counts)
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))

                if groups.isEmpty && completed.isEmpty {
                    Section {
                        ContentUnavailableView {
                            Label("No tasks yet", systemImage: "checklist")
                        } description: {
                            Text("Tap + to add a task to Gym, Work or Personal.")
                        }
                    }
                    .listRowBackground(Color.clear)
                }

                ForEach(groups, id: \.0) { title, items in
                    Section {
                        ForEach(items) { row($0) }
                    } header: {
                        Text(title).foregroundStyle(title == "Overdue" ? .red : .secondary)
                    }
                }

                if !completed.isEmpty {
                    Section {
                        DisclosureGroup("Completed (\(completed.count))", isExpanded: $showCompleted) {
                            ForEach(completed) { row($0) }
                            Button("Clear completed", role: .destructive) {
                                withAnimation { planner.clearCompleted() }
                            }
                        }
                    }
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("Tasks")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        creating = TodoItem(title: "", category: filter ?? .personal)
                    } label: {
                        Image(systemName: "plus.circle.fill").font(.title3)
                    }
                }
            }
            .sheet(item: $editing) { TaskEditor(item: $0, isNew: false) }
            .sheet(item: $creating) { TaskEditor(item: $0, isNew: true) }
        }
    }

    private func row(_ item: TodoItem) -> some View {
        TaskRow(item: item, toggle: { planner.toggle(item) }, open: { editing = item })
            .swipeActions(edge: .trailing) {
                Button(role: .destructive) {
                    withAnimation { planner.delete(item.id) }
                } label: {
                    Label("Delete", systemImage: "trash")
                }
            }
            .swipeActions(edge: .leading) {
                Button {
                    planner.toggle(item)
                } label: {
                    Label(item.done ? "Undo" : "Done", systemImage: item.done ? "arrow.uturn.backward" : "checkmark")
                }
                .tint(item.category.color)
            }
    }
}

struct TaskEditor: View {
    @EnvironmentObject private var planner: PlannerStore
    @Environment(\.dismiss) private var dismiss
    @State private var item: TodoItem
    @State private var hasDue: Bool
    @State private var dueDate: Date
    let isNew: Bool

    init(item: TodoItem, isNew: Bool) {
        _item = State(initialValue: item)
        _hasDue = State(initialValue: item.due != nil)
        let defaultDue = Calendar.current.date(bySettingHour: 9, minute: 0, second: 0, of: .now) ?? .now
        _dueDate = State(initialValue: item.due ?? defaultDue)
        self.isNew = isNew
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("What do you need to do?", text: $item.title)
                        .font(.title3)
                    TextField("Notes", text: $item.notes, axis: .vertical)
                        .lineLimit(1...4)
                }

                Section("List") {
                    Picker("List", selection: $item.category) {
                        ForEach(TaskCategory.allCases) { cat in
                            Label(cat.title, systemImage: cat.icon).tag(cat)
                        }
                    }
                    .pickerStyle(.segmented)
                }

                Section {
                    Toggle(isOn: $hasDue.animation()) {
                        Label("Due date", systemImage: "calendar")
                    }
                    if hasDue {
                        DatePicker("Due", selection: $dueDate,
                                   displayedComponents: item.hasTime ? [.date, .hourAndMinute] : [.date])
                            .datePickerStyle(.graphical)
                            .tint(item.category.color)
                        Toggle(isOn: $item.hasTime.animation()) {
                            Label("Time", systemImage: "clock")
                        }
                        Toggle(isOn: $item.remind) {
                            Label("Remind me", systemImage: "bell")
                        }
                    }
                } footer: {
                    if hasDue {
                        Text(footerText)
                    }
                }

                if !isNew {
                    Section {
                        Button("Delete task", role: .destructive) {
                            planner.delete(item.id)
                            dismiss()
                        }
                    }
                }
            }
            .navigationTitle(isNew ? "New task" : "Edit task")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isNew ? "Add" : "Save") {
                        item.due = hasDue ? dueDate : nil
                        planner.upsert(item)
                        dismiss()
                    }
                    .bold()
                    .disabled(item.title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }

    private var footerText: String {
        var parts: [String] = []
        if item.remind {
            parts.append(item.hasTime ? "You'll get a notification at the due time." : "You'll get a notification at 9:00 AM on the due day.")
        }
        if planner.calendarSyncOn {
            parts.append("It's also added to your calendar.")
        }
        return parts.joined(separator: " ")
    }
}
