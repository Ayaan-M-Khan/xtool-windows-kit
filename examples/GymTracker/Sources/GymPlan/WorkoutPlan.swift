import Foundation

public struct Exercise: Identifiable, Hashable, Sendable {
    public let name: String
    public let detail: String
    public var id: String { name }
}

public struct DayPlan: Sendable {
    public let name: String
    public let focus: String
    public let isRest: Bool
    public let exercises: [Exercise]

    /// The plan for the weekday of `date` (a fixed weekly split).
    public static func forDate(_ date: Date) -> DayPlan {
        week[Calendar.current.component(.weekday, from: date) - 1]
    }

    private static func plan(_ name: String, _ focus: String, rest: Bool = false, _ items: [(String, String)]) -> DayPlan {
        DayPlan(name: name, focus: focus, isRest: rest, exercises: items.map { Exercise(name: $0.0, detail: $0.1) })
    }

    // Index 0 = Sunday, matching Calendar's weekday numbering (1 = Sunday).
    public static let week: [DayPlan] = [
        plan("Rest & Mobility", "Recover and loosen up", rest: true, [
            ("Easy walk", "20 min"),
            ("Full-body stretch", "10 min"),
            ("Foam rolling", "10 min"),
        ]),
        plan("Push Day", "Chest, shoulders and triceps", [
            ("Bench press", "4 × 8"),
            ("Overhead press", "3 × 10"),
            ("Incline dumbbell press", "3 × 10"),
            ("Triceps dips", "3 × 12"),
            ("Lateral raises", "3 × 15"),
        ]),
        plan("Pull Day", "Back and biceps", [
            ("Deadlift", "3 × 5"),
            ("Pull-ups", "4 × 8"),
            ("Barbell rows", "3 × 10"),
            ("Face pulls", "3 × 15"),
            ("Biceps curls", "3 × 12"),
        ]),
        plan("Leg Day", "Quads, hamstrings and calves", [
            ("Squats", "4 × 8"),
            ("Romanian deadlifts", "3 × 10"),
            ("Walking lunges", "3 × 12 each leg"),
            ("Leg press", "3 × 12"),
            ("Calf raises", "4 × 15"),
        ]),
        plan("Cardio & Core", "Conditioning and abs", [
            ("Run, bike or row", "30 min"),
            ("Plank", "3 × 60 s"),
            ("Hanging leg raises", "3 × 12"),
            ("Russian twists", "3 × 20"),
        ]),
        plan("Upper Body", "Strength and volume", [
            ("Push-ups", "3 × as many as you can"),
            ("Dumbbell rows", "3 × 10 each arm"),
            ("Arnold press", "3 × 10"),
            ("Chin-ups", "3 × 8"),
            ("Hammer curls", "3 × 12"),
        ]),
        plan("Lower Body", "Glutes and legs", [
            ("Front squats", "4 × 8"),
            ("Hip thrusts", "3 × 10"),
            ("Bulgarian split squats", "3 × 10 each leg"),
            ("Leg curls", "3 × 12"),
            ("Calf raises", "4 × 15"),
        ]),
    ]
}
