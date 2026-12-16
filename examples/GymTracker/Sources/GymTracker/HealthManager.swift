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

/// Apple Health: today's activity (including what your Apple Watch records),
/// this week's workouts, and saving timer workouts back to Health.
///
/// While the app is open it listens for new Health data, so a workout your
/// Watch saves shows up without reopening the app.
@MainActor
final class HealthManager: ObservableObject {
    private let store = HKHealthStore()
    private let defaults = UserDefaults.standard

    let isAvailable = HKHealthStore.isHealthDataAvailable()

    @Published private(set) var connected: Bool
    @Published var saveWorkoutsToHealth: Bool {
        didSet { defaults.set(saveWorkoutsToHealth, forKey: "saveWorkoutsToHealth") }
    }

    // Today
    @Published private(set) var steps: Double?
    @Published private(set) var activeCalories: Double?
    @Published private(set) var exerciseMinutes: Double?
    @Published private(set) var heartRate: Double?

    // Workouts
    @Published private(set) var recentWorkouts: [HealthWorkout] = []
    @Published private(set) var weekWorkouts: [HealthWorkout] = []
    /// Start-of-day dates with a workout in the last 120 days (for the streak).
    @Published private(set) var workoutDays: Set<Date> = []
    @Published private(set) var workoutsLoaded = false

    // Sync state
    @Published private(set) var syncing = false
    @Published private(set) var lastSynced: Date?
    @Published private(set) var syncError: String?
    @Published private(set) var lastError: String?

    private var observers: [HKObserverQuery] = []
    private var pendingRefresh: Task<Void, Never>?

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

    private var shareTypes: Set<HKSampleType> { [HKObjectType.workoutType()] }

    /// Whether Health lets Stride save workouts (Health never says whether reading is allowed).
    var canSaveWorkouts: Bool {
        store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized
    }

    // MARK: Connecting

    /// Called at launch: if Health access was already granted (even if this app's
    /// saved flag was lost), connect and start listening without asking again.
    func start() async {
        guard isAvailable else { return }
        if let status = try? await store.statusForAuthorizationRequest(toShare: shareTypes, read: readTypes),
           status == .unnecessary {
            markConnected()
        }
        guard connected else { return }
        startObserving()
        await refresh()
    }

    func connect() async {
        guard isAvailable else { lastError = "Health isn't available on this device."; return }
        do {
            try await store.requestAuthorization(toShare: shareTypes, read: readTypes)
            markConnected()
            lastError = nil
            startObserving()
            await refresh()
        } catch {
            lastError = error.localizedDescription
        }
    }

    /// Asks again: Apple's permission sheet appears for any category not decided yet.
    /// Categories already turned off must be turned on in the Health app.
    func askAgain() async {
        await connect()
    }

    private func markConnected() {
        connected = true
        defaults.set(true, forKey: "healthConnected")
    }

    // MARK: Live updates

    /// Health calls these whenever new steps, energy, exercise, heart rate or workouts arrive.
    private func startObserving() {
        guard observers.isEmpty else { return }
        for type in readTypes.compactMap({ $0 as? HKSampleType }) {
            let query = HKObserverQuery(sampleType: type, predicate: nil) { [weak self] _, completion, _ in
                completion()
                Task { @MainActor [weak self] in self?.scheduleRefresh() }
            }
            store.execute(query)
            observers.append(query)
        }
    }

    /// Several kinds of data often arrive together (a Watch workout brings energy,
    /// heart rate and the workout), so wait a moment and refresh once.
    private func scheduleRefresh() {
        pendingRefresh?.cancel()
        pendingRefresh = Task { [weak self] in
            try? await Task.sleep(for: .seconds(1.5))
            guard !Task.isCancelled else { return }
            await self?.refresh()
        }
    }

    // MARK: Reading

    func refresh() async {
        guard connected, isAvailable, !syncing else { return }
        syncing = true
        defer { syncing = false }
        var errors: [String] = []
        func note(_ error: Error?) {
            if let error, !Self.isNoData(error) { errors.append(error.localizedDescription) }
        }

        let (s, e1) = await todaySum(.stepCount, unit: .count())
        let (cal, e2) = await todaySum(.activeEnergyBurned, unit: .kilocalorie())
        let (ex, e3) = await todaySum(.appleExerciseTime, unit: .minute())
        let (hr, e4) = await latest(.heartRate, unit: HKUnit.count().unitDivided(by: .minute()))
        [e1, e2, e3, e4].forEach(note)
        steps = s
        activeCalories = cal
        exerciseMinutes = ex
        heartRate = hr

        do {
            recentWorkouts = try await workouts(since: nil, limit: 10)
            let since = Calendar.current.date(byAdding: .day, value: -120, to: Calendar.current.startOfDay(for: .now)) ?? .now
            let history = try await workouts(since: since, limit: nil)
            weekWorkouts = history.filter { $0.start >= Self.startOfWeek }
            workoutDays = Set(history.map { Calendar.current.startOfDay(for: $0.start) })
        } catch {
            note(error)
        }
        workoutsLoaded = true

        syncError = errors.first.map { "Couldn't read some Health data: \($0)" }
        lastSynced = .now
    }

    static var startOfWeek: Date {
        Calendar.current.dateInterval(of: .weekOfYear, for: .now)?.start ?? Calendar.current.startOfDay(for: .now)
    }

    /// "No data" isn't a failure: it just means nothing was recorded yet today.
    private static func isNoData(_ error: Error) -> Bool {
        (error as? HKError)?.code == .errorNoData
    }

    private func todaySum(_ id: HKQuantityTypeIdentifier, unit: HKUnit) async -> (Double?, Error?) {
        let predicate = HKQuery.predicateForSamples(withStart: Calendar.current.startOfDay(for: .now), end: nil)
        let descriptor = HKStatisticsQueryDescriptor(
            predicate: .quantitySample(type: HKQuantityType(id), predicate: predicate),
            options: .cumulativeSum)
        do {
            return (try await descriptor.result(for: store)?.sumQuantity()?.doubleValue(for: unit), nil)
        } catch {
            return (nil, error)
        }
    }

    private func latest(_ id: HKQuantityTypeIdentifier, unit: HKUnit) async -> (Double?, Error?) {
        let descriptor = HKSampleQueryDescriptor(
            predicates: [.quantitySample(type: HKQuantityType(id))],
            sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)],
            limit: 1)
        do {
            return (try await descriptor.result(for: store).first?.quantity.doubleValue(for: unit), nil)
        } catch {
            return (nil, error)
        }
    }

    private func workouts(since start: Date?, limit: Int?) async throws -> [HealthWorkout] {
        let predicate = start.map { HKQuery.predicateForSamples(withStart: $0, end: nil) }
        let descriptor = HKSampleQueryDescriptor(
            predicates: [.workout(predicate)],
            sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)],
            limit: limit)
        return try await descriptor.result(for: store).map { w in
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

    // MARK: Saving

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
            lastError = nil
            await refresh()
        } catch {
            lastError = "Couldn't save the workout to Health: \(error.localizedDescription)"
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
