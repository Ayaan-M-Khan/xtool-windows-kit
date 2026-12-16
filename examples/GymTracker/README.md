# Stride (GymTracker example)

A SwiftUI example app for xtool: a workout planner and to-do list that uses Apple Health, the iPhone's Calendar and local notifications. It installs with a free Apple ID and shows up on the phone as **Stride**, with its own icon.

The project and its Swift targets keep the name GymTracker; only the name on the phone is Stride (`CFBundleDisplayName` in [`Info.plist`](Info.plist)).

## What it does

| Tab | What's on it |
| --- | --- |
| **Today** | Activity rings for Move, Exercise and Steps against goals you set, your latest heart rate, and when Health last synced. Below them: your workout streak, today's workout plan with a **Start workout** button, this week's workouts (Apple Watch ones included) as a strip of the week's days, tasks due today, and recent workouts from Health |
| **Tasks** | Gym, Work and Personal lists with filter chips. Each task can have notes, a due date (with or without a time) and a reminder. Grouped into Overdue, Today, Upcoming and No due date; swipe to complete or delete |
| **Calendar** | A month grid with coloured dots for days with tasks, and the selected day's tasks plus your calendar events |
| **Workout** | A timer ring that fills toward your exercise goal, a green Start / red Stop button, the week's total and streak, and your timed workouts. Finished workouts are saved to Apple Health |

The workout plan follows a fixed weekly split (Push, Pull, Legs, Cardio & Core, Upper, Lower, Rest) in [`WorkoutPlan.swift`](Sources/GymPlan/WorkoutPlan.swift). A daily reminder sends that day's plan at a time you pick, and skips the day once you've finished it.

The **streak** ([`Streak.swift`](Sources/GymTracker/Streak.swift)) counts days in a row on which you logged a workout in Apple Health (Apple Watch included, last 120 days), timed one in Stride, or ticked off the whole plan. Rest days in the plan don't break it, and today only adds once you've done something. Your best streak is remembered too.

While the app is open, it listens for new Health data (`HKObserverQuery`), so a workout your Apple Watch saves appears without reopening the app. Settings shows the Health connection, when it last synced, any error, and a **Sync now** button.

## Run it

From the repo folder in Ubuntu:

```bash
cp -r examples/GymTracker ~/
xtool-kit open GymTracker    # or: cd ~/GymTracker && xtool dev
```

## Permissions

The app asks for these the first time they're needed:

- **Notifications:** for the daily workout reminder and task reminders.
- **Apple Health:** tap **Connect** on the Today tab. Apple's sheet starts with every category off, so tap **Turn On All**. If workouts or steps are missing later, open the Health app → your profile picture → **Apps** → **Stride** and turn the categories on.
- **Calendar:** turned on in the app's Settings (gear on the Today tab) with **Add due dates to Calendar**.

### Google Calendar

The app doesn't talk to Google directly. It writes to the iPhone's Calendar, which syncs with any account added to the phone. Add your Google account in iPhone **Settings → Apps → Calendar → Calendar Accounts → Add Account → Google**, then pick your Google calendar in Stride's Settings.

## How Health, Calendar and the icon are set up in an xtool app

`xtool.yml` points at three extra files:

```yaml
infoPath: Info.plist                     # merged into the generated Info.plist
entitlementsPath: GymTracker.entitlements
iconPath: AppIcon.png                    # 1024×1024 PNG, full bleed: iOS rounds the corners
```

- [`Info.plist`](Info.plist) holds the name on the Home Screen and the usage descriptions iOS shows in its permission prompts (`NSHealthShareUsageDescription`, `NSHealthUpdateUsageDescription`, `NSCalendarsFullAccessUsageDescription`, `NSCalendarsWriteOnlyAccessUsageDescription`).
- [`GymTracker.entitlements`](GymTracker.entitlements) turns on HealthKit. xtool applies it when signing, also on a free Apple ID.
- [`AppIcon.png`](AppIcon.png) is the app icon.

There's no Apple Watch app: xtool builds iOS apps only. Workouts your Watch records are saved to Apple Health, and Stride reads them from there.

## The widget

[`Sources/GymTrackerWidget`](Sources/GymTrackerWidget/PlanWidget.swift) is a Home Screen and Lock Screen widget showing today's workout plan and your streak (small, medium, large, and two Lock Screen sizes). The plan, the streak rules and Stride's colours live in a shared module, [`Sources/GymPlan`](Sources/GymPlan), that both the app and the widget import.

The app shares the days you were active with the widget through an **App Group**, which works with a free Apple ID, and asks the widget to refresh when they change. The widget works the streak out again for each day, so it stays right after midnight without opening the app. If it can't reach the app's data, it shows just the plan. Open Stride once after installing so the widget gets your streak.

xtool renames the App Group when it signs (`group.com.example.GymTracker` becomes `group.XTL-<your team ID>.com.example.GymTracker`), so [`SharedStreak`](Sources/GymPlan/Streak.swift) reads the real name from the signed app's provisioning profile instead of hard-coding it.

The widget is **off by default**, because xtool 1.24 (what the kit installs) can't build app extensions ([xtool issue #379](https://github.com/xtool-org/xtool/issues/379)). It works with xtool 2.0, currently in beta:

1. Download `xtool-x86_64.AppImage` from [xtool 2.0.0-beta.2](https://github.com/xtool-org/xtool/releases/tag/2.0.0-beta.2) into its own folder, for example `~/.local/opt/xtool-2.0.0-beta.2/xtool`, and make it executable. Keep 1.24 as your normal `xtool`.
2. In `xtool.yml`, change `entitlementsPath` to `GymTracker-AppGroup.entitlements` (the app's entitlements plus the App Group), and uncomment the four `extensions:` lines.
3. Build and install with the beta: `~/.local/opt/xtool-2.0.0-beta.2/xtool dev`. To make VS Code's **Run on iPhone** use it too, change `xtool dev` to that path in the project's `.vscode/tasks.json`.

If the first install stops with `An Application Group with Identifier '…' is not available`, run `xtool dev` again. The app and the widget both try to create the new group at the same time and one of them loses; the second run finds it.

The first run of the beta builds its own Darwin SDK and removes 1.24's. Reinstall 1.24's afterwards with `xtool sdk install <path to Xcode.xip>`; the two then live side by side.

On the phone, add it from the Home Screen: long-press → **Edit** → **Add Widget** → **Stride**.

## Preview

[`.preview/screen.html`](.preview/screen.html) is the lookalike for the iPhone Preview panel. All four tabs, the task editor and Settings are clickable, including **Start workout** and the daily goal steppers. Health numbers and workouts there are samples, and calendar events and notifications only appear in the real app.
