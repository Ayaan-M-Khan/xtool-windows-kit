import HealthKit
import SwiftUI

struct HealthWorkout: Identifiable {
    let id: UUID
    let name: String
    let icon: String
    let start: Date
    let duration: TimeInterval
    let calories: Double?
    let source: String
}

/// Apple Health: today's activity (including what your Apple Watch records)
/// and saving timer workouts back to Health.
@MainActor
final class HealthManager: ObservableObject {
    private let store = HKHealthStore()
    private let defaults = UserDefaults.standard

    let isAvailable = HKHealthStore.isHealthDataAvailable()

    @Published private(set) var connected: Bool
    @Published var saveWorkoutsToHealth: Bool {
        didSet { defaults.set(saveWorkoutsToHealth, forKey: "saveWorkoutsToHealth") }
    }
    @Published private(set) var steps: Double?
    @Published private(set) var activeCalories: Double?
    @Published private(set) var exerciseMinutes: Double?
    @Published private(set) var heartRate: Double?
    @Published private(set) var recentWorkouts: [HealthWorkout] = []
    @Published private(set) var workoutsLoaded = false
    @Published private(set) var workoutError: String?
    @Published private(set) var lastError: String?

    init() {
        connected = defaults.bool(forKey: "healthConnected")
        saveWorkoutsToHealth = defaults.object(forKey: "saveWorkoutsToHealth") as? Bool ?? true
    }

    private var readTypes: Set<HKObjectType> {
        [
            HKQuantityType(.stepCount),
            HKQuantityType(.activeEnergyBurned),
            HKQuantityType(.appleExerciseTime),
            HKQuantityType(.heartRate),
            HKObjectType.workoutType(),
        ]
    }

    /// Asks again: Apple's permission sheet appears for any category not decided yet.
    /// Categories already turned off must be turned on in the Health app.
    func askAgain() async {
        connected = false
        await connect()
    }

    func connect() async {
        guard isAvailable else { lastError = "Health isn't available on this device."; return }
        do {
            try await store.requestAuthorization(toShare: [HKObjectType.workoutType()], read: readTypes)
            connected = true
            defaults.set(true, forKey: "healthConnected")
            lastError = nil
            await refresh()
        } catch {
            lastError = error.localizedDescription
        }
    }

    func refresh() async {
        guard connected, isAvailable else { return }
        steps = await todaySum(.stepCount, unit: .count())
        activeCalories = await todaySum(.activeEnergyBurned, unit: .kilocalorie())
        exerciseMinutes = await todaySum(.appleExerciseTime, unit: .minute())
        heartRate = await latest(.heartRate, unit: HKUnit.count().unitDivided(by: .minute()))
        recentWorkouts = await workouts(limit: 10)
        workoutsLoaded = true
    }

    private func todaySum(_ id: HKQuantityTypeIdentifier, unit: HKUnit) async -> Double? {
        let predicate = HKQuery.predicateForSamples(withStart: Calendar.current.startOfDay(for: .now), end: nil)
        let descriptor = HKStatisticsQueryDescriptor(
            predicate: .quantitySample(type: HKQuantityType(id), predicate: predicate),
            options: .cumulativeSum)
        return try? await descriptor.result(for: store)?.sumQuantity()?.doubleValue(for: unit)
    }

    private func latest(_ id: HKQuantityTypeIdentifier, unit: HKUnit) async -> Double? {
        let descriptor = HKSampleQueryDescriptor(
            predicates: [.quantitySample(type: HKQuantityType(id))],
            sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)],
            limit: 1)
        return try? await descriptor.result(for: store).first?.quantity.doubleValue(for: unit)
    }

    private func workouts(limit: Int) async -> [HealthWorkout] {
        let descriptor = HKSampleQueryDescriptor(
            predicates: [.workout()],
            sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)],
            limit: limit)
        let results: [HKWorkout]
        do {
            results = try await descriptor.result(for: store)
            workoutError = nil
        } catch {
            workoutError = "Couldn't read workouts from Health: \(error.localizedDescription)"
            return []
        }
        return results.map { w in
            let (name, icon) = Self.describe(w.workoutActivityType)
            return HealthWorkout(
                id: w.uuid,
                name: name,
                icon: icon,
                start: w.startDate,
                duration: w.duration,
                calories: w.statistics(for: HKQuantityType(.activeEnergyBurned))?
                    .sumQuantity()?.doubleValue(for: .kilocalorie()),
                source: w.sourceRevision.source.name)
        }
    }

    /// Saves a timer workout to Health as strength training.
    func saveWorkout(start: Date, end: Date) async {
        guard connected, saveWorkoutsToHealth, end > start else { return }
        let config = HKWorkoutConfiguration()
        config.activityType = .traditionalStrengthTraining
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
        do {
            try await builder.beginCollection(at: start)
            try await builder.endCollection(at: end)
            _ = try await builder.finishWorkout()
            await refresh()
        } catch {
            lastError = "Couldn't save workout to Health: \(error.localizedDescription)"
        }
    }

    private static func describe(_ type: HKWorkoutActivityType) -> (String, String) {
        switch type {
        case .traditionalStrengthTraining, .functionalStrengthTraining: ("Strength", "dumbbell.fill")
        case .running: ("Run", "figure.run")
        case .walking: ("Walk", "figure.walk")
        case .hiking: ("Hike", "figure.hiking")
        case .cycling: ("Cycling", "figure.outdoor.cycle")
        case .swimming: ("Swim", "figure.pool.swim")
        case .highIntensityIntervalTraining: ("HIIT", "flame.fill")
        case .yoga: ("Yoga", "figure.yoga")
        case .coreTraining: ("Core", "figure.core.training")
        case .rowing: ("Rowing", "figure.rower")
        case .elliptical: ("Elliptical", "figure.elliptical")
        case .soccer: ("Football", "figure.soccer")
        case .basketball: ("Basketball", "figure.basketball")
        default: ("Workout", "figure.mixed.cardio")
        }
    }
}
