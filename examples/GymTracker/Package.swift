// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "GymTracker",
    platforms: [
        .iOS(.v17),
        .macOS(.v14),
    ],
    products: [
        // The app. xtool.yml names it with `product:`.
        .library(
            name: "GymTracker",
            targets: ["GymTracker"]
        ),
        // The Home Screen widget, listed under `extensions:` in xtool.yml.
        .library(
            name: "GymTrackerWidget",
            targets: ["GymTrackerWidget"]
        ),
    ],
    targets: [
        // The weekly workout plan, shared by the app and the widget.
        .target(name: "GymPlan"),
        .target(
            name: "GymTracker",
            dependencies: ["GymPlan"]
        ),
        .target(
            name: "GymTrackerWidget",
            dependencies: ["GymPlan"]
        ),
    ]
)
