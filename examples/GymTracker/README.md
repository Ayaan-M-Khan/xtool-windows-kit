# GymTracker

A SwiftUI example app for xtool: a workout planner and to-do list that uses Apple Health, the iPhone's Calendar and local notifications. It installs with a free Apple ID.

## What it does

| Tab | What's on it |
| --- | --- |
| **Today** | Apple Health numbers for today (steps, active energy, exercise minutes, latest heart rate), today's workout plan as a checklist with a progress ring, tasks due today, and your recent workouts from Health (including Apple Watch ones) |
| **Tasks** | Gym, Work and Personal lists with filter chips. Each task can have notes, a due date (with or without a time) and a reminder. Grouped into Overdue, Today, Upcoming and No due date; swipe to complete or delete |
| **Calendar** | A month grid with coloured dots for days with tasks, and the selected day's tasks plus your calendar events |
| **Timer** | A big START/STOP workout timer, a weekly total and saved workouts. Finished workouts can be saved to Apple Health |

The workout plan follows a fixed weekly split (Push, Pull, Legs, Cardio & Core, Upper, Lower, Rest) in [`WorkoutPlan.swift`](Sources/GymTracker/WorkoutPlan.swift). A daily reminder sends that day's plan at a time you pick, and skips the day once you've finished it.

## Run it

From the repo folder in Ubuntu:

```bash
cp -r examples/GymTracker ~/
xtool-kit open GymTracker    # or: cd ~/GymTracker && xtool dev
```

## Permissions

The app asks for these the first time they're needed:

- **Notifications:** for the daily workout reminder and task reminders.
- **Apple Health:** tap **Connect** on the Today tab. Apple's sheet starts with every category off, so tap **Turn On All**. If workouts or steps are missing later, open the Health app → your profile picture → **Apps** → **GymTracker** and turn the categories on.
- **Calendar:** turned on in the app's Settings (gear on the Today tab) with **Add due dates to Calendar**.

### Google Calendar

The app doesn't talk to Google directly. It writes to the iPhone's Calendar, which syncs with any account added to the phone. Add your Google account in iPhone **Settings → Apps → Calendar → Calendar Accounts → Add Account → Google**, then pick your Google calendar in GymTracker's Settings.

## How Health and Calendar are set up in an xtool app

`xtool.yml` points at two extra files:

```yaml
infoPath: Info.plist                     # merged into the generated Info.plist
entitlementsPath: GymTracker.entitlements
```

- [`Info.plist`](Info.plist) holds the usage descriptions iOS shows in its permission prompts (`NSHealthShareUsageDescription`, `NSHealthUpdateUsageDescription`, `NSCalendarsFullAccessUsageDescription`, `NSCalendarsWriteOnlyAccessUsageDescription`).
- [`GymTracker.entitlements`](GymTracker.entitlements) turns on HealthKit. xtool applies it when signing, also on a free Apple ID.

There's no Apple Watch app: xtool builds iOS apps only. Workouts your Watch records are saved to Apple Health, and GymTracker reads them from there.

## Preview

[`.preview/screen.html`](.preview/screen.html) is the lookalike for the iPhone Preview panel. All four tabs, the task editor and Settings are clickable. Health numbers and workouts there are samples, and calendar events and notifications only appear in the real app.
